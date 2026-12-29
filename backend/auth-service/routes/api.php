<?php

use App\Http\Controllers\Api\V1\Admin\UserController as AdminUserController;
use App\Http\Controllers\Api\V1\AuthController;
use App\Http\Controllers\Api\V1\HealthController;
use App\Http\Controllers\Api\V1\Internal\TokenIntrospectionController;
use App\Http\Controllers\Api\V1\ProfileController;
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

    // Profil akun yang sedang login (Admin & Petugas)
    Route::middleware('auth.bearer')->prefix('profile')->group(function () {
        Route::get('/', [ProfileController::class, 'show']);
        Route::put('/', [ProfileController::class, 'update']);
        Route::patch('/password', [ProfileController::class, 'updatePassword']);
    });

    // Manajemen akun pengguna khusus ADMIN
    Route::middleware(['auth.bearer', 'role:ADMIN'])->prefix('users')->group(function () {
        Route::get('/', [AdminUserController::class, 'index']);
        Route::get('/{id}', [AdminUserController::class, 'show'])->whereNumber('id');
        Route::post('/', [AdminUserController::class, 'store']);
        Route::put('/{id}', [AdminUserController::class, 'update'])->whereNumber('id');
        Route::patch('/{id}/status', [AdminUserController::class, 'updateStatus'])->whereNumber('id');
        Route::patch('/{id}/password', [AdminUserController::class, 'resetPassword'])->whereNumber('id');
    });

    // Contoh route admin-only (siap diperluas untuk Users CRUD)
    Route::middleware(['auth.bearer', 'role:ADMIN'])->prefix('admin')->group(function () {
        Route::get('/session', [AuthController::class, 'me']);
    });
});

// Internal route untuk token introspection antar-service (diblokir di Gateway)
Route::post('/internal/v1/tokens/introspect', TokenIntrospectionController::class);
