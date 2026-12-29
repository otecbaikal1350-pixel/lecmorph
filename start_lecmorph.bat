@echo off
cd /d "%~dp0"

set "PY_CMD="
py -3 -c "import sys" >nul 2>&1
if not errorlevel 1 (
  set "PY_CMD=py -3"
) else (
  python -c "import sys; raise SystemExit(0 if sys.version_info >= (3, 8) else 1)" >nul 2>&1
  if not errorlevel 1 (
    set "PY_CMD=python"
  )
)

if "%PY_CMD%"=="" (
  echo [LecMorph] Python 3.8+ was not found in PATH.
  echo Please install Python from https://www.python.org/downloads/ and check "Add Python to PATH".
  pause
  exit /b 1
)

echo Checking optional video dependencies...
%PY_CMD% -c "import yt_dlp, imageio_ffmpeg" >nul 2>&1
if not %errorlevel%==0 (
  if exist requirements.txt (
    echo [LecMorph] Installing yt-dlp and imageio-ffmpeg for video URLs...
    %PY_CMD% -m pip install -r requirements.txt
  )
)

echo Starting LecMorph server...
%PY_CMD% server.py --open
pause
