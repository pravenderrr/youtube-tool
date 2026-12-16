@echo off
title YouTube Tool
cd /d "C:\Users\Pravender\.gemini\antigravity\scratch\youtube-tool"
echo Starting YouTube Tool (API + Web App)...
start "" cmd /c "timeout /t 3 /nobreak >nul && start http://localhost:5173"
call npm run dev
pause
