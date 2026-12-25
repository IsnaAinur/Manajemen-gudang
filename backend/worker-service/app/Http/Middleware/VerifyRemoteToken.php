<?php

namespace App\Http\Middleware;

use App\Services\AuthClientService;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class VerifyRemoteToken
{
    public function __construct(private readonly AuthClientService $authClient)
    {
    }

    public function handle(Request $request, Closure $next): Response
    {
        $token = $request->bearerToken();
        if (!$token) {
            return response()->json(['message' => 'Token autentikasi wajib disertakan.'], 401);
        }

        $cid = (string) ($request->header('X-Correlation-ID') ?: 'cid-unknown');

        try {
            $user = $this->authClient->introspect($token, $cid);
        } catch (\Throwable $e) {
            $code = str_starts_with($e->getMessage(), 'CIRCUIT_OPEN') ? 'AUTH_CIRCUIT_OPEN' : 'AUTH_UNAVAILABLE';
            return response()->json([
                'message' => 'Layanan autentikasi sedang tidak tersedia.',
                'code' => $code,
            ], 503);
        }

        if (!$user) {
            return response()->json(['message' => 'Token tidak valid atau sesi sudah berakhir.'], 401);
        }

        $request->attributes->set('auth_user', $user);
        return $next($request);
    }
}
