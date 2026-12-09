@echo off
setlocal
set "DEST=%APPDATA%\Adobe\CEP\extensions\com.h2ai.panel"
echo Installing HTML to Illustrator - Made_by Rushiraj Bholane...
if exist "%DEST%" rmdir /s /q "%DEST%"
xcopy /E /I /Y "%~dp0com.h2ai.panel" "%DEST%" >nul
for %%v in (9 10 11 12) do reg add "HKCU\Software\Adobe\CSXS.%%v" /v PlayerDebugMode /t REG_SZ /d 1 /f >nul
echo.
echo Done. Fully quit and restart Illustrator, then open:
echo   Window ^> Extensions ^> HTML to Illustrator   (or Extensions (Legacy))
echo.
pause
