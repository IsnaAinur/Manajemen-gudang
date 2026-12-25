<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;

class AuthController extends Controller
{
    public function login(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'email' => ['required', 'email'],
            'password' => ['required', 'string'],
        ]);

        $user = User::where('email', $validated['email'])->first();

        if (!$user || !Hash::check($validated['password'], $user->password)) {
            return response()->json([
                'message' => 'Email atau kata sandi salah.',
            ], 401);
        }

        if (!$user->isActive()) {
            return response()->json([
                'message' => 'Akun Anda sedang dinonaktifkan. Hubungi Administrator.',
            ], 403);
        }

        $ttlMinutes = (int) env('TOKEN_EXPIRY_MINUTES', 480);
        $expiresAt = now()->addMinutes($ttlMinutes);
        $plainToken = Str::random(48);

        $tokenId = DB::table('personal_access_tokens')->insertGetId([
            'tokenable_type' => User::class,
            'tokenable_id' => $user->id,
            'name' => 'web-client',
            'token' => hash('sha256', $plainToken),
            'abilities' => json_encode(['role:' . $user->role]),
            'last_used_at' => now(),
            'expires_at' => $expiresAt,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $user->forceFill(['last_login_at' => now()])->save();

        return response()->json([
            'token' => $tokenId . '|' . $plainToken,
            'token_type' => 'Bearer',
            'expires_at' => $expiresAt->toIso8601String(),
            'user' => [
                'id' => $user->id,
                'nip' => $user->nip,
                'name' => $user->name,
                'email' => $user->email,
                'role' => $user->role,
                'status' => $user->status,
                'last_login_at' => optional($user->last_login_at)->toIso8601String(),
            ],
            'meta' => [
                'served_by' => env('APP_NODE_NAME', 'auth-node-1'),
                'correlation_id' => app()->bound('correlation_id') ? app('correlation_id') : null,
            ],
        ]);
    }

    public function logout(Request $request): JsonResponse
    {
        $tokenId = $request->attributes->get('auth_token_id');
        if ($tokenId) {
            DB::table('personal_access_tokens')->where('id', $tokenId)->delete();
        }

        return response()->json(['message' => 'Logout berhasil. Sesi telah dicabut.']);
    }

    public function me(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->attributes->get('auth_user');

        return response()->json([
            'user' => [
                'id' => $user->id,
                'nip' => $user->nip,
                'name' => $user->name,
                'email' => $user->email,
                'role' => $user->role,
                'status' => $user->status,
                'last_login_at' => optional($user->last_login_at)->toIso8601String(),
            ],
        ]);
    }
}
