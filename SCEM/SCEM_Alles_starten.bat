@echo off
setlocal

REM Projektpfad automatisch ermitteln
set "SCEM_HOME=%~dp0"

REM Java fuer Keycloak konfigurieren
if not defined JAVA_HOME (
    if exist "%ProgramFiles%\Eclipse Adoptium\jdk-25.0.5.10002-hotspot\bin\java.exe" (
        set "JAVA_HOME=%ProgramFiles%\Eclipse Adoptium\jdk-25.0.5.10002-hotspot"
    )
)

if defined JAVA_HOME set "PATH=%JAVA_HOME%\bin;%PATH%"

REM Keycloak-Pfad konfigurieren
if not defined KEYCLOAK_HOME set "KEYCLOAK_HOME=%USERPROFILE%\keycloak-26.8.2\keycloak-26.8.2"

if not exist "%KEYCLOAK_HOME%\bin\kc.bat" (
    echo Keycloak wurde nicht gefunden.
    echo Bitte KEYCLOAK_HOME anpassen.
    pause
    exit /b 1
)

REM Keycloak starten
start "SCEM - Keycloak" /D "%KEYCLOAK_HOME%" cmd /k "bin\kc.bat start-dev --http-host=127.0.0.1"

REM Backend starten
start "SCEM - Backend" /D "%SCEM_HOME%Backend" cmd /k "dotnet run --project WebApi\WebApi.csproj"

REM Frontend starten
start "SCEM - Frontend" /D "%SCEM_HOME%Frontend" cmd /k "npx ng serve"

REM Ollama starten, falls es noch nicht laeuft
curl.exe -fsS --max-time 3 http://127.0.0.1:11434/api/tags >nul 2>&1

if errorlevel 1 (
    start "SCEM - Ollama" cmd /k "ollama serve"
) else (
    echo Ollama laeuft bereits.
)

endlocal