@echo off
chcp 65001 >nul
title 云阙之战 - 局域网主机
cd /d "%~dp0"
node server/index.js --open
if errorlevel 1 pause
