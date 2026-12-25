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
                'state' => 'closed',
                'failure_count' => 0,
                'created_at' => now(),
                'updated_at' => now(),
            ]);
            $row = DB::table('circuit_breakers')->where('service_name', $service)->first();
        }

        if ($row->state === 'open') {
            $openUntil = $row->opened_at ? now()->parse($row->opened_at)->addSeconds($openSeconds) : null;
            if ($openUntil && now()->lt($openUntil)) {
                throw new RuntimeException("CIRCUIT_OPEN:{$service}");
            }
            DB::table('circuit_breakers')
                ->where('service_name', $service)
                ->update(['state' => 'half_open', 'updated_at' => now()]);
        }

        try {
            $result = $callback();
            DB::table('circuit_breakers')
                ->where('service_name', $service)
                ->update([
                    'state' => 'closed',
                    'failure_count' => 0,
                    'opened_at' => null,
                    'updated_at' => now(),
                ]);
            return $result;
        } catch (\Throwable $e) {
            $failures = ((int) $row->failure_count) + 1;
            $newState = ($row->state === 'half_open' || $failures >= $threshold) ? 'open' : 'closed';
            DB::table('circuit_breakers')
                ->where('service_name', $service)
                ->update([
                    'state' => $newState,
                    'failure_count' => $failures,
                    'opened_at' => $newState === 'open' ? now() : null,
                    'updated_at' => now(),
                ]);
            throw $e;
        }
    }
}
