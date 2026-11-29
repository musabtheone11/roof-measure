@echo off
setlocal
cd /d "%~dp0"

where npm.cmd >nul 2>nul || (
  echo ERROR: Node.js/npm is not installed or is not on PATH.
  echo Install Node.js 24 or newer, reopen this window, and try again.
  pause
  exit /b 1
)
where dotnet.exe >nul 2>nul || (
  echo ERROR: The .NET 8 SDK is not installed or is not on PATH.
  echo Install the .NET 8 SDK from https://dotnet.microsoft.com/download/dotnet/8.0
  pause
  exit /b 1
)
where cmake.exe >nul 2>nul || (
  echo ERROR: CMake 3.22 or newer is not installed or is not on PATH.
  echo Install CMake and the Visual Studio Build Tools C++ workload, then try again.
  pause
  exit /b 1
)
where git.exe >nul 2>nul || (
  echo ERROR: Git is not installed or is not on PATH.
  pause
  exit /b 1
)

echo Running geometry3Sharp roof-mesh check...
call npm.cmd run geometry3sharp:smoke
if errorlevel 1 goto :failed

echo.
echo Running Google S2 geographic-geometry check...
call npm.cmd run s2geometry:smoke
if errorlevel 1 goto :failed

echo.
echo SUCCESS: Both native geometry checks passed.
pause
exit /b 0

:failed
echo.
echo FAILED: A native geometry check did not pass. Review the output above.
pause
exit /b 1
