<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class EnsureRole
{
    public function handle(Request $request, Closure $next, string ...$roles): Response
    {
        $user = $request->attributes->get('auth_user');
        if (!$user) {
            return response()->json(['message' => 'Tidak terautentikasi.'], 401);
        }

        $allowed = array_map('strtoupper', $roles);
        if (!in_array(strtoupper((string) $user->role), $allowed, true)) {
            return response()->json([
                'message' => 'Akses ditolak. Hak akses Anda tidak mencukupi.',
            ], 403);
        }

        return $next($request);
    }
}
