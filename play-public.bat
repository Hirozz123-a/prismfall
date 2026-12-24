@echo off
cd /d "%~dp0"
title PRISMFALL public host
echo Making a public link. Anyone with the link can join while this window is open.
python server.py --share --open
if errorlevel 1 pause
