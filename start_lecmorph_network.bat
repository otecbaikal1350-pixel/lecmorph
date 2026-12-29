@echo off
setlocal
cd /d "%~dp0"

if "%HOST%"=="" set "HOST=0.0.0.0"
if "%PORT%"=="" set "PORT=8080"

echo [LecMorph] Network mode: HOST=%HOST% PORT=%PORT%
call "%~dp0start_lecmorph.bat"
