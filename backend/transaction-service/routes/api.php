<?php

use App\Http\Controllers\Api\V1\Admin\ItemController as AdminItemController;
use App\Http\Controllers\Api\V1\HealthController;
use App\Http\Controllers\Api\V1\ItemController;
use Illuminate\Support\Facades\Route;

// Health Check (Publik — dipakai Nginx / Gateway untuk auto-failover)
Route::get('/health', HealthController::class);

Route::prefix('v1')->middleware('auth.remote')->group(function () {
    // Shared read endpoints (Admin & Petugas)
    Route::get('/items', [ItemController::class, 'index']);
    Route::get('/items/{id}', [ItemController::class, 'show'])->whereNumber('id');
    Route::get('/categories', [ItemController::class, 'categories']);

    // Mutasi master barang khusus ADMIN (PRD US-T01)
    Route::middleware('role:ADMIN')->group(function () {
        Route::post('/items', [AdminItemController::class, 'store']);
        Route::put('/items/{id}', [AdminItemController::class, 'update'])->whereNumber('id');
        Route::delete('/items/{id}', [AdminItemController::class, 'destroy'])->whereNumber('id');

        // Alias terpisah di prefix admin (untuk konsistensi struktur hak akses)
        Route::prefix('admin')->group(function () {
            Route::get('/items', [AdminItemController::class, 'index']);
            Route::post('/items', [AdminItemController::class, 'store']);
            Route::put('/items/{id}', [AdminItemController::class, 'update'])->whereNumber('id');
            Route::delete('/items/{id}', [AdminItemController::class, 'destroy'])->whereNumber('id');
        });
    });
});
