@echo off
cd /d "%~dp0"
title PRISMFALL online host
echo Windows may ask about network access. Allow it on Private networks so friends can join.
python server.py --lan --open
if errorlevel 1 pause
