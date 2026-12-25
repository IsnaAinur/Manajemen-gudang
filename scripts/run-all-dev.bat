@echo off
set ROOT=%~dp0..
set PHP=C:\xampp82\php\php.exe
if not exist "%PHP%" set PHP=C:\xampp\php\php.exe
if not exist "%PHP%" set PHP=php
if not exist "%ROOT%\logs\pids" mkdir "%ROOT%\logs\pids"

echo ========================================================
echo   ELECTROSTOCK - LAUNCH FULL CLUSTER (AUTH + TX + WORKER)
echo ========================================================

start "ES-Auth-8000"     cmd /k "cd /d %ROOT%\backend\auth-service && %PHP% artisan serve --host=127.0.0.1 --port=8000 --no-reload"
start "ES-TX-Node1-8001" cmd /k "cd /d %ROOT%\backend\transaction-service && set APP_ENV=node1 && %PHP% artisan serve --host=127.0.0.1 --port=8001 --no-reload"
start "ES-TX-Node2-8002" cmd /k "cd /d %ROOT%\backend\transaction-service && set APP_ENV=node2 && %PHP% artisan serve --host=127.0.0.1 --port=8002 --no-reload"
start "ES-TX-Node3-8003" cmd /k "cd /d %ROOT%\backend\transaction-service && set APP_ENV=node3 && %PHP% artisan serve --host=127.0.0.1 --port=8003 --no-reload"
start "ES-Worker-8004"   cmd /k "cd /d %ROOT%\backend\worker-service && %PHP% artisan serve --host=127.0.0.1 --port=8004 --no-reload"
start "ES-Gateway-8080"  cmd /k "cd /d %ROOT% && %PHP% -S 127.0.0.1:8080 gateway/fallback-proxy.php"
start "ES-Frontend-5173" cmd /k "cd /d %ROOT% && %PHP% -S 127.0.0.1:5173 -t frontend"

echo.
echo [OK] Frontend  : http://127.0.0.1:5173
echo [OK] Gateway   : http://127.0.0.1:8080/api/health
echo [OK] Auth      : http://127.0.0.1:8000/api/health
echo [OK] TX Node 1 : http://127.0.0.1:8001/api/health
echo [OK] TX Node 2 : http://127.0.0.1:8002/api/health
echo [OK] TX Node 3 : http://127.0.0.1:8003/api/health
echo [OK] Worker    : http://127.0.0.1:8004/api/health
