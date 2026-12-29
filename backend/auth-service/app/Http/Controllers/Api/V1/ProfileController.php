<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\Rule;

class ProfileController extends Controller
{
    public function show(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->attributes->get('auth_user');
        $user = $user->fresh() ?? $user;

        return response()->json([
            'data' => $this->formatProfile($user),
            'meta' => $this->meta(),
        ]);
    }

    public function update(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->attributes->get('auth_user');

        $request->merge([
            'name' => is_string($request->input('name')) ? trim($request->input('name')) : $request->input('name'),
            'email' => is_string($request->input('email')) ? strtolower(trim($request->input('email'))) : $request->input('email'),
            'nip' => $request->has('nip')
                ? (is_string($request->input('nip')) && trim($request->input('nip')) !== '' ? strtoupper(trim($request->input('nip'))) : null)
                : $user->nip,
        ]);

        $validated = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'email' => ['required', 'string', 'email:rfc', 'max:255', Rule::unique('users', 'email')->ignore($user->id)],
            'nip' => ['nullable', 'string', 'max:30', Rule::unique('users', 'nip')->ignore($user->id)],
        ], [
            'name.required' => 'Nama lengkap wajib diisi.',
            'name.max' => 'Nama lengkap maksimal 255 karakter.',
            'email.required' => 'Email login wajib diisi.',
            'email.email' => 'Format email login tidak valid.',
            'email.max' => 'Email login maksimal 255 karakter.',
            'email.unique' => 'Email login sudah digunakan oleh akun lain.',
            'nip.max' => 'NIP maksimal 30 karakter.',
            'nip.unique' => 'NIP sudah terdaftar pada akun lain.',
        ]);

        $user->forceFill([
            'name' => $validated['name'],
            'email' => $validated['email'],
            'nip' => $validated['nip'] ?? null,
        ])->save();

        return response()->json([
            'message' => 'Profil berhasil diperbarui.',
            'data' => $this->formatProfile($user->fresh()),
            'meta' => $this->meta(),
        ]);
    }

    public function updatePassword(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->attributes->get('auth_user');
        $currentTokenId = $request->attributes->get('auth_token_id');

        $validated = $request->validate([
            'current_password' => ['required', 'string'],
            'password' => ['required', 'string', 'min:8', 'confirmed'],
        ], [
            'current_password.required' => 'Password saat ini wajib diisi.',
            'password.required' => 'Password baru wajib diisi.',
            'password.min' => 'Password baru minimal 8 karakter.',
            'password.confirmed' => 'Konfirmasi password baru tidak sama.',
        ]);

        if (!Hash::check($validated['current_password'], $user->password)) {
            return response()->json([
                'message' => 'Password saat ini tidak sesuai.',
                'errors' => [
                    'current_password' => ['Password saat ini tidak sesuai.'],
                ],
            ], 422);
        }

        if (Hash::check($validated['password'], $user->password)) {
            return response()->json([
                'message' => 'Password baru tidak boleh sama dengan password saat ini.',
                'errors' => [
                    'password' => ['Password baru tidak boleh sama dengan password saat ini.'],
                ],
            ], 422);
        }

        $user->forceFill([
            'password' => $validated['password'],
        ])->save();

        // Cabut sesi lain milik akun ini, biarkan sesi saat ini tetap aktif.
        $revokedQuery = DB::table('personal_access_tokens')
            ->where('tokenable_type', User::class)
            ->where('tokenable_id', $user->id);

        if ($currentTokenId) {
            $revokedQuery->where('id', '!=', $currentTokenId);
        }

        $revokedSessions = $revokedQuery->delete();

        $message = 'Password akun berhasil diperbarui.';
        if ($revokedSessions > 0) {
            $message .= " {$revokedSessions} sesi perangkat lain telah dicabut.";
        }

        return response()->json([
            'message' => $message,
            'revoked_sessions' => $revokedSessions,
            'meta' => $this->meta(),
        ]);
    }

    protected function formatProfile(User $user): array
    {
        $activeSessions = DB::table('personal_access_tokens')
            ->where('tokenable_type', User::class)
            ->where('tokenable_id', $user->id)
            ->where(function ($q) {
                $q->whereNull('expires_at')->orWhere('expires_at', '>', now());
            })
            ->count();

        return [
            'id' => (int) $user->id,
            'nip' => $user->nip,
            'name' => $user->name,
            'email' => $user->email,
            'role' => $user->role,
            'status' => $user->status,
            'last_login_at' => optional($user->last_login_at)->toIso8601String(),
            'active_sessions_count' => $activeSessions,
            'created_at' => optional($user->created_at)->toIso8601String(),
            'updated_at' => optional($user->updated_at)->toIso8601String(),
        ];
    }

    protected function meta(): array
    {
        return [
            'served_by' => env('APP_NODE_NAME', 'auth-node-1'),
            'correlation_id' => app()->bound('correlation_id') ? app('correlation_id') : null,
        ];
    }
}
