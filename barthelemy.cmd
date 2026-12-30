@echo off
rem Lanceur de Barthelemy : start, stop, status, open, install, uninstall
setlocal
where node >nul 2>nul
if errorlevel 1 (
  echo Barthelemy a besoin de Node.js 24 ou plus recent : https://nodejs.org
  if "%~2"=="--pause" pause
  exit /b 1
)
node -e "process.exit(parseInt(process.versions.node) < 24 ? 1 : 0)"
if errorlevel 1 (
  echo Barthelemy a besoin de Node.js 24 ou plus recent. Version installee :
  node -v
  if "%~2"=="--pause" pause
  exit /b 1
)
node "%~dp0src\launcher.js" %1
set "code=%errorlevel%"
if not "%code%"=="0" if "%~2"=="--pause" pause
exit /b %code%
