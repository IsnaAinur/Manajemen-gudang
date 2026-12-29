<?php

use App\Http\Controllers\Api\V1\Admin\DashboardController as AdminDashboardController;
use App\Http\Controllers\Api\V1\AuditLogController;
use App\Http\Controllers\Api\V1\DashboardController;
use App\Http\Controllers\Api\V1\HealthController;
use App\Http\Controllers\Api\V1\ReportController;
use Illuminate\Support\Facades\Route;

// Health Check (Publik)
Route::get('/health', HealthController::class);

Route::prefix('v1')->middleware('auth.remote')->group(function () {
    // Shared PRD v2.2 endpoints (Admin & Petugas)
    Route::get('/dashboard/summary', [DashboardController::class, 'summary']);
    Route::get('/alerts/active', [DashboardController::class, 'activeAlerts']);
    Route::get('/audit-logs', [AuditLogController::class, 'index']);

    // Route khusus Admin (dipisah rapi per hak akses)
    Route::middleware('role:ADMIN')->prefix('admin')->group(function () {
        Route::get('/dashboard/summary', [AdminDashboardController::class, 'index']);
    });

    // Laporan & Cetak khusus ADMIN
    Route::middleware('role:ADMIN')->prefix('reports')->group(function () {
        Route::get('/transactions', [ReportController::class, 'transactions']);
        Route::get('/weekly', [ReportController::class, 'weekly']);
        Route::get('/alerts', [ReportController::class, 'alerts']);
        Route::get('/export/csv', [ReportController::class, 'exportCsv']);
    });
});
