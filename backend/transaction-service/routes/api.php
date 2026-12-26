<?php

use App\Http\Controllers\Api\V1\Admin\CategoryController as AdminCategoryController;
use App\Http\Controllers\Api\V1\Admin\ItemController as AdminItemController;
use App\Http\Controllers\Api\V1\Admin\SupplierController as AdminSupplierController;
use App\Http\Controllers\Api\V1\CategoryController;
use App\Http\Controllers\Api\V1\HealthController;
use App\Http\Controllers\Api\V1\InboundController;
use App\Http\Controllers\Api\V1\ItemController;
use App\Http\Controllers\Api\V1\OutboundController;
use App\Http\Controllers\Api\V1\StockController;
use App\Http\Controllers\Api\V1\SupplierController;
use Illuminate\Support\Facades\Route;

// Health Check (Publik — dipakai Nginx / Gateway untuk auto-failover)
Route::get('/health', HealthController::class);

Route::prefix('v1')->middleware('auth.remote')->group(function () {
    // Shared read endpoints (Admin & Petugas)
    Route::get('/items', [ItemController::class, 'index']);
    Route::get('/items/{id}', [ItemController::class, 'show'])->whereNumber('id');
    Route::get('/categories', [CategoryController::class, 'index']);
    Route::get('/categories/{id}', [CategoryController::class, 'show'])->whereNumber('id');
    Route::get('/suppliers', [SupplierController::class, 'index']);
    Route::get('/suppliers/{id}', [SupplierController::class, 'show'])->whereNumber('id');
    Route::get('/inbound', [InboundController::class, 'index']);
    Route::get('/inbound/{id}', [InboundController::class, 'show'])->whereNumber('id');
    Route::get('/outbound', [OutboundController::class, 'index']);
    Route::get('/outbound/{id}', [OutboundController::class, 'show'])->whereNumber('id');
    Route::get('/stocks', [StockController::class, 'index']);

    // Transaksi barang masuk & keluar khusus PETUGAS (Admin read-only monitoring)
    Route::middleware('role:PETUGAS')->group(function () {
        Route::post('/inbound', [InboundController::class, 'store']);
        Route::put('/inbound/{id}', [InboundController::class, 'update'])->whereNumber('id');
        Route::patch('/inbound/{id}/cancel', [InboundController::class, 'cancel'])->whereNumber('id');

        Route::post('/outbound', [OutboundController::class, 'store']);
        Route::put('/outbound/{id}', [OutboundController::class, 'update'])->whereNumber('id');
        Route::patch('/outbound/{id}/cancel', [OutboundController::class, 'cancel'])->whereNumber('id');
    });

    // Mutasi master barang, kategori & supplier khusus ADMIN (PRD US-T01)
    Route::middleware('role:ADMIN')->group(function () {
        Route::post('/items', [AdminItemController::class, 'store']);
        Route::put('/items/{id}', [AdminItemController::class, 'update'])->whereNumber('id');
        Route::delete('/items/{id}', [AdminItemController::class, 'destroy'])->whereNumber('id');

        Route::post('/categories', [AdminCategoryController::class, 'store']);
        Route::put('/categories/{id}', [AdminCategoryController::class, 'update'])->whereNumber('id');
        Route::delete('/categories/{id}', [AdminCategoryController::class, 'destroy'])->whereNumber('id');

        Route::post('/suppliers', [AdminSupplierController::class, 'store']);
        Route::put('/suppliers/{id}', [AdminSupplierController::class, 'update'])->whereNumber('id');
        Route::delete('/suppliers/{id}', [AdminSupplierController::class, 'destroy'])->whereNumber('id');

        // Alias terpisah di prefix admin (untuk konsistensi struktur hak akses)
        Route::prefix('admin')->group(function () {
            Route::get('/items', [AdminItemController::class, 'index']);
            Route::post('/items', [AdminItemController::class, 'store']);
            Route::put('/items/{id}', [AdminItemController::class, 'update'])->whereNumber('id');
            Route::delete('/items/{id}', [AdminItemController::class, 'destroy'])->whereNumber('id');

            Route::get('/categories', [AdminCategoryController::class, 'index']);
            Route::post('/categories', [AdminCategoryController::class, 'store']);
            Route::put('/categories/{id}', [AdminCategoryController::class, 'update'])->whereNumber('id');
            Route::delete('/categories/{id}', [AdminCategoryController::class, 'destroy'])->whereNumber('id');

            Route::get('/suppliers', [AdminSupplierController::class, 'index']);
            Route::post('/suppliers', [AdminSupplierController::class, 'store']);
            Route::put('/suppliers/{id}', [AdminSupplierController::class, 'update'])->whereNumber('id');
            Route::delete('/suppliers/{id}', [AdminSupplierController::class, 'destroy'])->whereNumber('id');
        });
    });
});
