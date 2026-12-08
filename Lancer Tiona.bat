@echo off
chcp 65001 >nul
title Tiona - serveur
cd /d "%~dp0"
where py >nul 2>nul
if %errorlevel%==0 (
  py -3 serveur.py %*
) else (
  python serveur.py %*
)
echo.
echo Serveur arrete. Si Python est introuvable, l'installer depuis python.org (cocher "Add to PATH").
pause
