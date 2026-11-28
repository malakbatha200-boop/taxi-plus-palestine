@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Taxi Plus Palestine - Installer
echo ==========================================
echo   Taxi Plus Palestine - Setup
echo ==========================================
if not exist "package.json" goto NO_PKG
where npm >nul 2>&1
if errorlevel 1 goto NO_NODE
echo Installing dependencies, please wait...
call npm install
if errorlevel 1 goto INSTALL_ERR
echo.
echo Installation completed successfully!
echo You can now double-click START_PROJECT.bat
pause
exit /b 0

:NO_PKG
echo.
echo [ERROR] package.json not found.
echo Please extract the ZIP file completely first.
pause
exit /b 1

:NO_NODE
echo.
echo [ERROR] Node.js is not installed on this computer.
echo Download and install Node.js LTS from https://nodejs.org
pause
exit /b 1

:INSTALL_ERR
echo.
echo [ERROR] Installation failed. Check your internet connection.
pause
exit /b 1
