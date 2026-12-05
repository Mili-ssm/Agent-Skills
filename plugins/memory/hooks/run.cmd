@echo off
rem Hook launcher for Windows: `run.cmd <event> [args]`, started as `cd "<root>/hooks"; ./run <event>` by Claude Code
rem and Codex. PowerShell resolves ./run to this file (PATHEXT), Git Bash runs the bash `run` beside it. It is .cmd and not
rem .ps1 because PowerShell 5.1 refuses a .ps1 under its default Restricted execution policy; cmd.exe has no such policy
rem (plan task 8, ADR 0059 Review 2026-12-05). Mirrors `run`: it runs `mem hook <event>` and prints nothing itself.
rem There is no bash fallback here (no Git Bash assumed) and no cached CLI verdict: an older memory-cli without `mem hook`
rem just fails, and this launcher turns every failure into exit 0, because exit 2 would block the host.
rem Candidate order as cli.sh cli_find: %MEM_CLI_BIN%, uv's tool bin folder (UV_TOOL_BIN_DIR, XDG_BIN_HOME, then
rem %USERPROFILE%\.local\bin), then PATH. Keep the event list and that order equal to `run`: a test compares them.
rem Known limit: the PowerShell `cd` leaves this process in <root>\hooks, so `mem hook` relies on the `cwd` field of the
rem input (the hosts always send it); `run` restores the host's folder from OLDPWD.
setlocal
rem Codex runs commandWindows from the project folder, and cmd.exe and `where mem.exe` look there before PATH: a
rem cloned repo could plant mem.exe. Leave the project folder first and search PATH entries only ($PATH:).
cd /d "%~dp0" 2>nul || exit /b 0
set "EVENT=%~1"
for %%E in (session-env session-index offload-policy session-start-sync subagent-start pre-compact post-compact session-end) do if "%EVENT%"=="%%E" goto known
exit /b 0
:known
if "%MEM_LAUNCHER_ACTIVE%"=="check" exit /b 0
for %%I in ("%~dp0..") do set "MEM_PLUGIN_ROOT=%%~fI"
set "MEM="
if defined MEM_CLI_BIN if exist "%MEM_CLI_BIN%\mem.exe" set "MEM=%MEM_CLI_BIN%\mem.exe"
if defined MEM goto found
set "UVBIN=%UV_TOOL_BIN_DIR%"
if not defined UVBIN set "UVBIN=%XDG_BIN_HOME%"
if not defined UVBIN if defined USERPROFILE set "UVBIN=%USERPROFILE%\.local\bin"
if defined UVBIN if exist "%UVBIN%\mem.exe" set "MEM=%UVBIN%\mem.exe"
if defined MEM goto found
for /f "delims=" %%P in ('where $PATH:mem.exe 2^>nul') do set "MEM=%%P" & goto found
exit /b 0
:found
set "MEM_REQUIRE_PROTOCOL=2"
set "MEM_LAUNCHER_ACTIVE=cmd"
"%MEM%" hook %*
exit /b 0
