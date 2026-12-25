<?php

namespace App\Services;

use Illuminate\Support\Facades\DB;
use RuntimeException;

class CircuitBreakerService
{
    public function call(string $service, callable $callback): mixed
    {
        $threshold = (int) env('CB_FAILURE_THRESHOLD', 3);
        $openSeconds = (int) env('CB_OPEN_SECONDS', 15);

        $row = DB::table('circuit_breakers')->where('service_name', $service)->first();
        if (!$row) {
            DB::table('circuit_breakers')->insertOrIgnore([
                'service_name' => $service,
                'state' => 'CLOSED',
                'failure_count' => 0,
                'created_at' => now(),
                'updated_at' => now(),
            ]);
            $row = DB::table('circuit_breakers')->where('service_name', $service)->first();
        }

        if ($row->state === 'OPEN') {
            if ($row->open_until && now()->lt($row->open_until)) {
                throw new RuntimeException("CIRCUIT_OPEN:{$service}");
            }
            DB::table('circuit_breakers')
                ->where('service_name', $service)
                ->update(['state' => 'HALF_OPEN', 'updated_at' => now()]);
        }

        try {
            $result = $callback();
            DB::table('circuit_breakers')
                ->where('service_name', $service)
                ->update([
                    'state' => 'CLOSED',
                    'failure_count' => 0,
                    'open_until' => null,
                    'updated_at' => now(),
                ]);
            return $result;
        } catch (\Throwable $e) {
            $failures = ((int) $row->failure_count) + 1;
            $newState = ($row->state === 'HALF_OPEN' || $failures >= $threshold) ? 'OPEN' : 'CLOSED';
            DB::table('circuit_breakers')
                ->where('service_name', $service)
                ->update([
                    'state' => $newState,
                    'failure_count' => $failures,
                    'last_failure_at' => now(),
                    'open_until' => $newState === 'OPEN' ? now()->addSeconds($openSeconds) : null,
                    'updated_at' => now(),
                ]);
            throw $e;
        }
    }
}
