<#
  Cabinet impérial — service local d'alertes vers le GSM (ntfy)

  - N'écoute que sur 127.0.0.1 (ce PC). Rien n'est accessible depuis le réseau.
  - Reçoit du Cabinet la liste des rappels à venir (avec le jeton), puis envoie chaque rappel à ntfy à l'heure dite.
  - Le canal ntfy (« sujet ») et le jeton sont créés au premier lancement, au hasard, dans
    %LOCALAPPDATA%\CabinetImperial\config.json — jamais dans le site.
  - Fonctionne tant que le PC est allumé et la session ouverte.

  Lancement manuel :  powershell -ExecutionPolicy Bypass -File cabinet-alertes.ps1
  Afficher le sujet et le jeton :  ... -File cabinet-alertes.ps1 -Infos
  Envoyer un message test au GSM :  ... -File cabinet-alertes.ps1 -Test
  (ou plus simple : double-clic sur Alertes-GSM.bat)
#>
param(
  [string]$Dossier = (Join-Path $env:LOCALAPPDATA 'CabinetImperial'),
  [string]$NtfyServeur = '',      # par défaut celui de config.json (https://ntfy.sh)
  [int]$Intervalle = 30,          # secondes entre deux vérifications des rappels
  [switch]$Infos,
  [switch]$Test                   # envoie un message test directement à ntfy, sans démarrer le service
)
$ErrorActionPreference = 'Stop'
$VERSION = '1.1'
$PORT = 8765
$RETARD_MAX_H = 6                 # un rappel manqué de plus de 6 h (PC éteint) n'est plus envoyé

New-Item -ItemType Directory -Force -Path $Dossier | Out-Null
$fConfig = Join-Path $Dossier 'config.json'
$fAlertes = Join-Path $Dossier 'alertes.json'
$fEnvoyes = Join-Path $Dossier 'envoyes.json'
$fJournal = Join-Path $Dossier 'journal.log'

function Hasard([int]$n) {
  $o = New-Object byte[] $n
  [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($o)
  -join ($o | ForEach-Object { 'abcdefghijkmnpqrstuvwxyz23456789'[$_ % 32] })
}
function Lire($f, $defaut) { if (Test-Path $f) { try { return Get-Content $f -Raw -Encoding UTF8 | ConvertFrom-Json } catch { } }; return $defaut }
function Ecrire($f, $o) { [IO.File]::WriteAllText($f, ($o | ConvertTo-Json -Depth 5), (New-Object Text.UTF8Encoding $false)) }
function Journal($t) {
  if ((Test-Path $fJournal) -and (Get-Item $fJournal).Length -gt 1MB) { Remove-Item $fJournal }
  Add-Content -Path $fJournal -Encoding UTF8 -Value ("{0:yyyy-MM-dd HH:mm:ss}  {1}" -f (Get-Date), $t)
}

if (-not (Test-Path $fConfig)) {
  Ecrire $fConfig ([ordered]@{ ntfyServeur = 'https://ntfy.sh'; sujet = 'cabinet-' + (Hasard 20); jeton = (Hasard 24) })
}
$cfg = Lire $fConfig $null
if (-not $cfg -or -not $cfg.sujet -or -not $cfg.jeton) { throw "config.json illisible : $fConfig" }
$serveur = if ($NtfyServeur) { $NtfyServeur } else { $cfg.ntfyServeur }

if ($Infos) {
  "Sujet ntfy à suivre dans l'application ntfy du GSM : $($cfg.sujet)"
  "Serveur ntfy : $serveur"
  "Jeton à coller dans le Cabinet (onglet Alertes) : $($cfg.jeton)"
  "Dossier : $Dossier"
  return
}

$etat = @{ erreur = ''; dernierEnvoi = '' }
$alertes = @(Lire $fAlertes @())
$envoyes = Lire $fEnvoyes (New-Object psobject)

function Envoyer([string]$texte) {
  # publication JSON de ntfy : titre et texte accentués passent en UTF-8 sans passer par les en-têtes HTTP
  $json = @{ topic = $cfg.sujet; title = 'Cabinet impérial'; message = $texte; tags = @('bell') } | ConvertTo-Json -Compress
  Invoke-RestMethod -Method Post -Uri $serveur.TrimEnd('/') -Body ([Text.Encoding]::UTF8.GetBytes($json)) -ContentType 'application/json; charset=utf-8' -TimeoutSec 20 | Out-Null
}
if ($Test) {
  try { Envoyer 'Test du Cabinet impérial : les alertes arrivent bien sur ce GSM.'; Journal 'test envoyé (Alertes-GSM.bat)'; "Message test envoyé au sujet « $($cfg.sujet) ». Regardez votre GSM." }
  catch { Journal "test en échec — $($_.Exception.Message)"; "ÉCHEC de l'envoi : $($_.Exception.Message)"; "Vérifiez la connexion Internet."; exit 1 }
  return
}
function Verifier {
  $maint = Get-Date
  foreach ($a in $alertes) {
    if ($envoyes.PSObject.Properties[$a.id]) { continue }
    try { $q = [datetime]::ParseExact($a.quand, "yyyy-MM-dd'T'HH:mm", $null) } catch { continue }
    if ($q -gt $maint) { continue }
    if (($maint - $q).TotalHours -gt $RETARD_MAX_H) { $envoyes | Add-Member -NotePropertyName $a.id -NotePropertyValue ('manqué ' + $maint.ToString('s')); continue }
    try {
      Envoyer $a.texte
      $envoyes | Add-Member -NotePropertyName $a.id -NotePropertyValue $maint.ToString('s')
      $etat.dernierEnvoi = $maint.ToString('s'); $etat.erreur = ''
      Journal "envoyé : $($a.id)"
    } catch { $etat.erreur = $_.Exception.Message; Journal "échec : $($a.id) — $($etat.erreur)"; break } # réessai au prochain tour
  }
  # oubli des envois de plus de 8 jours
  foreach ($p in @($envoyes.PSObject.Properties)) {
    $d = [datetime]::MinValue
    if ([datetime]::TryParse(($p.Value -replace '^manqué ', ''), [ref]$d) -and ($maint - $d).TotalDays -gt 8) { $envoyes.PSObject.Properties.Remove($p.Name) }
  }
  Ecrire $fEnvoyes $envoyes
}
function Repondre($ctx, [int]$code, $obj) {
  $r = $ctx.Response
  $r.StatusCode = $code
  $r.Headers['Access-Control-Allow-Origin'] = '*'
  $r.Headers['Access-Control-Allow-Private-Network'] = 'true'
  $r.Headers['Access-Control-Allow-Headers'] = 'Content-Type'
  $r.ContentType = 'application/json; charset=utf-8'
  $o = [Text.Encoding]::UTF8.GetBytes(($obj | ConvertTo-Json -Depth 4 -Compress))
  $r.ContentLength64 = $o.Length
  $r.OutputStream.Write($o, 0, $o.Length); $r.Close()
}
function Etat {
  $prochain = $alertes | Where-Object { -not $envoyes.PSObject.Properties[$_.id] } | Sort-Object quand | Select-Object -First 1
  @{ ok = $true; version = $VERSION; alertes = @($alertes | Where-Object { -not $envoyes.PSObject.Properties[$_.id] }).Count
     prochain = if ($prochain) { $prochain.quand } else { '' }; dernierEnvoi = $etat.dernierEnvoi; erreur = $etat.erreur }
}
function Traiter($ctx) {
  $q = $ctx.Request
  if ($q.HttpMethod -eq 'OPTIONS') { return Repondre $ctx 204 @{} }
  if ($q.HttpMethod -eq 'GET' -and $q.Url.AbsolutePath -eq '/etat') { return Repondre $ctx 200 (Etat) }
  if ($q.HttpMethod -ne 'POST') { return Repondre $ctx 404 @{ erreur = 'inconnu' } }
  if ($q.ContentLength64 -gt 300KB) { return Repondre $ctx 413 @{ erreur = 'trop volumineux' } }
  $lecteur = New-Object IO.StreamReader($q.InputStream, [Text.Encoding]::UTF8)
  try { $corps = $lecteur.ReadToEnd() | ConvertFrom-Json } catch { return Repondre $ctx 400 @{ erreur = 'JSON illisible' } }
  if ($corps.jeton -ne $cfg.jeton) { Journal 'refus : jeton incorrect'; return Repondre $ctx 403 @{ erreur = 'jeton incorrect' } }
  switch ($q.Url.AbsolutePath) {
    '/alertes' {
      $script:alertes = @($corps.alertes | Where-Object { $_.id -and $_.quand -and $_.texte } | ForEach-Object {
        [pscustomobject]@{ id = [string]$_.id; quand = [string]$_.quand; texte = ([string]$_.texte).Substring(0, [Math]::Min(200, ([string]$_.texte).Length)) } })
      Ecrire $fAlertes $script:alertes
      Journal "liste reçue : $($script:alertes.Count) rappel(s)"
      Verifier
      return Repondre $ctx 200 (Etat)
    }
    '/test' {
      try { Envoyer 'Test du Cabinet impérial : les alertes arrivent bien sur ce GSM.'; Journal 'test envoyé'; return Repondre $ctx 200 @{ ok = $true } }
      catch { $etat.erreur = $_.Exception.Message; Journal "test en échec — $($etat.erreur)"; return Repondre $ctx 502 @{ erreur = 'ntfy injoignable : ' + $etat.erreur } }
    }
    default { return Repondre $ctx 404 @{ erreur = 'inconnu' } }
  }
}

$ecoute = New-Object Net.HttpListener
$ecoute.Prefixes.Add("http://127.0.0.1:$PORT/")
try { $ecoute.Start() } catch { Journal "démarrage impossible (port $PORT occupé ? service déjà lancé ?) : $($_.Exception.Message)"; throw }
Journal "service démarré (version $VERSION, ntfy : $serveur)"
$attente = $null
try {
  while ($true) {
    if (-not $attente) { $attente = $ecoute.GetContextAsync() }
    if ($attente.Wait([TimeSpan]::FromSeconds($Intervalle))) {
      $ctx = $attente.Result; $attente = $null
      try { Traiter $ctx } catch { Journal "requête en erreur : $($_.Exception.Message)"; try { Repondre $ctx 500 @{ erreur = 'erreur interne' } } catch { } }
    }
    Verifier
  }
} finally { $ecoute.Stop(); Journal 'service arrêté' }
