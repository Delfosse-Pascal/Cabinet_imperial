@echo off
rem =========================================================
rem  Cabinet impérial — alertes vers le GSM (ntfy)
rem  Double-clic : menu.  Ou directement :
rem    Alertes-GSM.bat demarrer | installer | infos | test | etat | arreter | desinstaller | journal
rem  Le service n'écoute que sur ce PC (127.0.0.1:8765). Sujet ntfy et jeton :
rem  %LOCALAPPDATA%\CabinetImperial\config.json (jamais dans le site).
rem =========================================================
chcp 65001 >nul
setlocal
title Cabinet impérial - alertes vers le GSM (ntfy)
set "ICI=%~dp0"
set "SCRIPT=%ICI%cabinet-alertes.ps1"
set "PS=powershell.exe -NoProfile -ExecutionPolicy Bypass"
rem options de test : dossier et serveur ntfy de remplacement
set "OPT="
if defined CABINET_DOSSIER set OPT=-Dossier "%CABINET_DOSSIER%"
if defined CABINET_NTFY set OPT=%OPT% -NtfyServeur "%CABINET_NTFY%"
if not exist "%SCRIPT%" (
  echo Fichier introuvable : %SCRIPT%
  echo Gardez Alertes-GSM.bat dans le même dossier que cabinet-alertes.ps1.
  pause & exit /b 1
)
if not "%~1"=="" (
  for %%c in (demarrer installer infos test etat arreter desinstaller journal) do if /i "%~1"=="%%c" (call :%%c & exit /b)
  echo Commande inconnue : %~1
  echo Commandes : demarrer, installer, infos, test, etat, arreter, desinstaller, journal
  exit /b 1
)

:menu
cls
echo.
echo   ============================================================
echo      CABINET IMPÉRIAL  -  alertes vers le GSM (ntfy)
echo   ============================================================
echo.
call :etat
echo.
echo     1. Démarrer le service maintenant
echo     2. Installer : démarrage automatique à chaque ouverture de session
echo     3. Afficher le sujet ntfy et le jeton
echo     4. Envoyer un message test au GSM
echo     5. Arrêter le service (il repart à la prochaine session s'il est installé)
echo     6. Désinstaller (arrêt + retrait du démarrage automatique)
echo     7. Ouvrir le journal
echo     8. Quitter
echo.
choice /c 12345678 /n /m "   Votre choix (1 à 8) : "
set "C=%errorlevel%"
echo.
if "%C%"=="1" call :demarrer
if "%C%"=="2" call :installer
if "%C%"=="3" call :infos
if "%C%"=="4" call :test
if "%C%"=="5" call :arreter
if "%C%"=="6" call :desinstaller
if "%C%"=="7" call :journal
if "%C%"=="8" exit /b 0
echo.
pause
goto menu

:etat
%PS% -Command "try { $r = Invoke-RestMethod -Uri 'http://127.0.0.1:8765/etat' -TimeoutSec 2; $t = '   Service : ACTIF - ' + $r.alertes + ' rappel(s) en attente'; if ($r.prochain) { $t += ', prochain le ' + ($r.prochain -replace 'T', ' à ') }; if ($r.erreur) { $t += [Environment]::NewLine + '   Dernière erreur : ' + $r.erreur }; $t } catch { '   Service : ARRÊTÉ' }"
exit /b 0

:demarrer
%PS% -Command "try { Invoke-RestMethod -Uri 'http://127.0.0.1:8765/etat' -TimeoutSec 2 | Out-Null; exit 0 } catch { exit 1 }"
if not errorlevel 1 (
  echo   Le service tourne déjà.
  exit /b 0
)
start "" %PS% -WindowStyle Hidden -File "%SCRIPT%" %OPT%
echo   Démarrage...
timeout /t 4 /nobreak >nul
call :etat
echo   Il s'arrêtera à la fermeture de la session. Pour un démarrage automatique : choix 2.
exit /b 0

:installer
%PS% -File "%ICI%installer-alertes.ps1"
exit /b 0

:infos
%PS% -File "%SCRIPT%" -Infos %OPT%
echo.
echo   1. Sur le GSM : application ntfy, touchez « + », abonnez-vous au sujet.
echo   2. Dans le Cabinet (onglet Alertes) : collez le jeton.
exit /b 0

:test
echo   Envoi d'un message test vers ntfy...
%PS% -File "%SCRIPT%" -Test %OPT%
exit /b %errorlevel%

:arreter
%PS% -Command "$p = Get-CimInstance Win32_Process -Filter \"Name='powershell.exe'\" | Where-Object { $_.CommandLine -like '*cabinet-alertes.ps1*' -and $_.CommandLine -notlike '*-Infos*' -and $_.CommandLine -notlike '*-Test*' }; if ($p) { $p | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }; '   Service arrêté.' } else { '   Le service ne tournait pas.' }"
exit /b 0

:desinstaller
%PS% -File "%ICI%desinstaller-alertes.ps1"
exit /b 0

:journal
set "J=%LOCALAPPDATA%\CabinetImperial\journal.log"
if defined CABINET_DOSSIER set "J=%CABINET_DOSSIER%\journal.log"
if exist "%J%" (start "" notepad "%J%") else (echo   Pas encore de journal : le service n'a jamais tourné.)
exit /b 0
