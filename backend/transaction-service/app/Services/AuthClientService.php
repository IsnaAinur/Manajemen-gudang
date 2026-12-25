<?php

namespace App\Services;

use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;

class AuthClientService
{
    public function __construct(private readonly CircuitBreakerService $circuitBreaker)
    {
    }

    public function introspect(string $token, string $correlationId): ?array
    {
        $cacheKey = 'auth_introspect_' . hash('sha256', $token);
        $cached = Cache::store('file')->get($cacheKey);
        if (is_array($cached) && !empty($cached['active'])) {
            return $cached;
        }

        $baseUrl = rtrim((string) env('AUTH_SERVICE_URL', 'http://127.0.0.1:8000'), '/');
        $internalKey = (string) env('INTERNAL_SERVICE_KEY', 'ESK-INTERNAL-HMAC-SECRET-2026');
        $timeout = (float) env('HTTP_TIMEOUT_SECONDS', 10);
        $connectTimeout = (float) env('HTTP_CONNECT_TIMEOUT_SECONDS', 3);

        $result = $this->circuitBreaker->call('auth-service', function () use (
            $baseUrl,
            $internalKey,
            $timeout,
            $connectTimeout,
            $token,
            $correlationId
        ) {
            $response = Http::connectTimeout($connectTimeout)
                ->timeout($timeout)
                ->withHeaders([
                    'X-Internal-Key' => $internalKey,
                    'X-Correlation-ID' => $correlationId,
                    'Accept' => 'application/json',
                ])
                ->post("{$baseUrl}/api/internal/v1/tokens/introspect", [
                    'token' => $token,
                ]);

            if ($response->serverError()) {
                throw new \RuntimeException('AUTH_SERVICE_5XX');
            }

            if (!$response->successful()) {
                return null;
            }

            $data = $response->json();
            return (!empty($data['active'])) ? $data : null;
        });

        if (is_array($result)) {
            Cache::store('file')->put($cacheKey, $result, now()->addSeconds(30));
        }

        return $result;
    }
}
