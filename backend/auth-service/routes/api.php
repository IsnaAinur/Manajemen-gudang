<?php

use App\Http\Controllers\Api\V1\AuthController;
use App\Http\Controllers\Api\V1\HealthController;
use App\Http\Controllers\Api\V1\Internal\TokenIntrospectionController;
use Illuminate\Support\Facades\Route;

// Health Check (Publik)
Route::get('/health', HealthController::class);

// API v1 Auth & Edge Service
Route::prefix('v1')->group(function () {
    Route::prefix('auth')->group(function () {
        Route::post('/login', [AuthController::class, 'login']);

        Route::middleware('auth.bearer')->group(function () {
            Route::post('/logout', [AuthController::class, 'logout']);
            Route::get('/me', [AuthController::class, 'me']);
        });
    });

    // Contoh route admin-only (siap diperluas untuk Users CRUD)
    Route::middleware(['auth.bearer', 'role:ADMIN'])->prefix('admin')->group(function () {
        Route::get('/session', [AuthController::class, 'me']);
    });
});

// Internal route untuk token introspection antar-service (diblokir di Gateway)
Route::post('/internal/v1/tokens/introspect', TokenIntrospectionController::class);
