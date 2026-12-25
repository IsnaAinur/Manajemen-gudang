@echo off
set ROOT=%~dp0..
set PHP=C:\xampp82\php\php.exe
if not exist "%PHP%" set PHP=C:\xampp\php\php.exe
if not exist "%PHP%" set PHP=php
if not exist "%ROOT%\logs\pids" mkdir "%ROOT%\logs\pids"

echo ========================================================
echo   ELECTROSTOCK - LAUNCH LOGIN & ADMIN DASHBOARD
echo ========================================================

start "ES-Auth-8000"    cmd /k "cd /d %ROOT%\backend\auth-service && %PHP% artisan serve --host=127.0.0.1 --port=8000 --no-reload"
start "ES-Worker-8004"  cmd /k "cd /d %ROOT%\backend\worker-service && %PHP% artisan serve --host=127.0.0.1 --port=8004 --no-reload"
start "ES-Gateway-8080" cmd /k "cd /d %ROOT% && %PHP% -S 127.0.0.1:8080 gateway/fallback-proxy.php"
start "ES-Frontend-5173" cmd /k "cd /d %ROOT% && %PHP% -S 127.0.0.1:5173 -t frontend"

echo.
echo [OK] Frontend : http://127.0.0.1:5173
echo [OK] Gateway  : http://127.0.0.1:8080/api/health
echo [OK] Auth     : http://127.0.0.1:8000/api/health
echo [OK] Worker   : http://127.0.0.1:8004/api/health
echo.
echo Akun Demo Admin   : budi.admin@electrostock.id  / password123
echo Akun Demo Petugas : ahmad.fauzi@electrostock.id / password123
echo Akun Nonaktif     : siti.rahma@electrostock.id  / password123
