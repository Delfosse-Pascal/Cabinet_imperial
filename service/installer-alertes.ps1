<#
  Cabinet impérial — installe le service d'alertes :
  une tâche planifiée Windows « Cabinet impérial - alertes » qui le lance à chaque ouverture de session,
  pour l'utilisateur courant uniquement, sans droits administrateur.
#>
$ErrorActionPreference = 'Stop'
$script = Join-Path $PSScriptRoot 'cabinet-alertes.ps1'
$nom = 'Cabinet impérial - alertes'
$action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument ('-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "' + $script + '"')
$declencheur = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
$reglages = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 5)
Register-ScheduledTask -TaskName $nom -Action $action -Trigger $declencheur -Settings $reglages -Description 'Envoie les rappels du Cabinet impérial vers le GSM (ntfy). Écoute uniquement sur 127.0.0.1.' -Force | Out-Null
Start-ScheduledTask -TaskName $nom
Start-Sleep -Seconds 3
"Tâche planifiée « $nom » installée et démarrée."
""
& powershell.exe -NoProfile -ExecutionPolicy Bypass -File $script -Infos
""
"Étapes suivantes :"
"1. Sur le GSM : installez l'application ntfy, touchez « + » et abonnez-vous au sujet ci-dessus."
"2. Dans le Cabinet (onglet Alertes) : collez le jeton, puis « Message test réel vers le GSM »."
```powershell
Write-Host ""
Write-Host "========================================" -ForegroundColor Yellow
Write-Host " FIN DU SCRIPT - VERIFIEZ LES ERREURS " -ForegroundColor Yellow
Write-Host "========================================" -ForegroundColor Yellow
Write-Host ""
Read-Host "Appuyez sur ENTREE pour fermer"
```
