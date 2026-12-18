@echo off
if not exist "%~dp0theme\.runtime" mkdir "%~dp0theme\.runtime"
type nul > "%~dp0theme\.runtime\stop"
echo 已送出停止訊號，Antigravity 外觀會自動還原並關閉背景助手。
timeout /t 2 /nobreak >nul
