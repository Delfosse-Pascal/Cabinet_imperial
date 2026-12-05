<#
  Cabinet impérial — arrête et retire le service d'alertes.
  La configuration (sujet ntfy, jeton) reste dans %LOCALAPPDATA%\CabinetImperial : supprimez ce dossier pour l'effacer aussi.
#>
$nom = 'Cabinet impérial - alertes'
if (Get-ScheduledTask -TaskName $nom -ErrorAction SilentlyContinue) {
  Stop-ScheduledTask -TaskName $nom -ErrorAction SilentlyContinue
  Unregister-ScheduledTask -TaskName $nom -Confirm:$false
  "Tâche planifiée « $nom » retirée."
} else { "Aucune tâche « $nom » trouvée." }
Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" | Where-Object { $_.CommandLine -like '*cabinet-alertes.ps1*' } | ForEach-Object {
  Stop-Process -Id $_.ProcessId -Force; "Service arrêté (processus $($_.ProcessId))."
}
