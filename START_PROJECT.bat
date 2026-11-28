@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Taxi Plus Palestine - Server
echo ==========================================
echo   Taxi Plus Palestine - Starting Server
echo ==========================================
if not exist "package.json" goto NO_PKG
where npm >nul 2>&1
if errorlevel 1 goto NO_NODE
if not exist "node_modules" goto INSTALL_FIRST
goto RUN_SERVER

:NO_PKG
echo.
echo [ERROR] package.json not found.
echo Please extract the ZIP file completely to Desktop first.
pause
exit /b 1

:NO_NODE
echo.
echo [ERROR] Node.js is not installed on this computer.
echo Download and install Node.js LTS from https://nodejs.org
pause
exit /b 1

:INSTALL_FIRST
echo.
echo First run - installing dependencies automatically...
call npm install
if errorlevel 1 goto INSTALL_ERR
goto RUN_SERVER

:INSTALL_ERR
echo.
echo [ERROR] Dependency installation failed.
pause
exit /b 1

:RUN_SERVER
echo.
echo Starting server on http://localhost:3000 ...
echo Keep this window open while using the app.
echo.
call npm run dev
echo.
echo Server stopped.
pause
