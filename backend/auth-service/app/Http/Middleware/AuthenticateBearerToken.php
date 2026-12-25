<?php

namespace App\Http\Middleware;

use App\Models\User;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpFoundation\Response;

class AuthenticateBearerToken
{
    public function handle(Request $request, Closure $next): Response
    {
        $rawToken = $request->bearerToken();
        if (!$rawToken) {
            return response()->json(['message' => 'Token autentikasi wajib disertakan.'], 401);
        }

        $parts = explode('|', $rawToken, 2);
        if (count($parts) !== 2) {
            return response()->json(['message' => 'Format token tidak valid.'], 401);
        }

        [$tokenId, $plainText] = $parts;
        $record = DB::table('personal_access_tokens')
            ->where('id', (int) $tokenId)
            ->where('token', hash('sha256', $plainText))
            ->first();

        if (!$record) {
            return response()->json(['message' => 'Token tidak valid atau sudah dicabut.'], 401);
        }

        if ($record->expires_at && now()->greaterThan($record->expires_at)) {
            DB::table('personal_access_tokens')->where('id', $record->id)->delete();
            return response()->json(['message' => 'Sesi login telah berakhir. Silakan login kembali.'], 401);
        }

        $user = User::find($record->tokenable_id);
        if (!$user || !$user->isActive()) {
            return response()->json(['message' => 'Akun tidak aktif atau tidak ditemukan.'], 403);
        }

        DB::table('personal_access_tokens')
            ->where('id', $record->id)
            ->update(['last_used_at' => now()]);

        $request->attributes->set('auth_user', $user);
        $request->attributes->set('auth_token_id', $record->id);

        return $next($request);
    }
}
