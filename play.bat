@echo off
cd /d "%~dp0"
title PRISMFALL
python server.py --open
if errorlevel 1 pause
