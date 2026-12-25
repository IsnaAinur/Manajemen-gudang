<?php

namespace App\Http\Controllers\Api\V1;

use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;

class HealthController
{
    public function __invoke(): JsonResponse
    {
        $checks = ['mysql' => 'DOWN', 'broker' => 'SKIP'];
        $healthy = true;

        try {
            DB::select('SELECT 1');
            $checks['mysql'] = 'UP';
        } catch (\Throwable $e) {
            $checks['mysql'] = 'DOWN: ' . $e->getMessage();
            $healthy = false;
        }

        if (config('database.connections.broker.username')) {
            try {
                DB::connection('broker')->select('SELECT 1');
                $checks['broker'] = 'UP';
            } catch (\Throwable $e) {
                $checks['broker'] = 'DOWN: ' . $e->getMessage();
                $healthy = false;
            }
        }

        return response()->json([
            'service' => 'transaction-service',
            'node' => env('APP_NODE_NAME', 'node-1'),
            'status' => $healthy ? 'UP' : 'DEGRADED',
            'checks' => $checks,
            'time' => now()->toIso8601String(),
        ], $healthy ? 200 : 503);
    }
}
