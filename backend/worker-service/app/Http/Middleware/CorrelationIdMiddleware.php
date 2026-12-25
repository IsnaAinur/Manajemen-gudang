<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\Response;

class CorrelationIdMiddleware
{
    public function handle(Request $request, Closure $next): Response
    {
        $cid = $request->header('X-Correlation-ID') ?: 'cid-' . Str::random(12);
        $request->headers->set('X-Correlation-ID', $cid);
        app()->instance('correlation_id', $cid);

        $start = microtime(true);
        $response = $next($request);
        $durationMs = round((microtime(true) - $start) * 1000, 2);

        $response->headers->set('X-Correlation-ID', $cid);
        $response->headers->set('X-Served-By', (string) env('APP_NODE_NAME', 'worker-node-1'));

        try {
            Log::channel('distributed_json')->info('http.request', [
                'correlation_id' => $cid,
                'service' => 'worker-service',
                'node' => env('APP_NODE_NAME', 'worker-node-1'),
                'method' => $request->method(),
                'path' => $request->path(),
                'status' => $response->getStatusCode(),
                'duration_ms' => $durationMs,
            ]);
        } catch (\Throwable) {
            // Do not fail request if central log file is locked or missing.
        }

        return $response;
    }
}
