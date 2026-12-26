<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Controller;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class UserController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $search = trim((string) $request->query('search', ''));
        $primaryAdminId = $this->getPrimaryAdminId();
        $currentUserId = $this->getCurrentUserId($request);

        $query = User::query()
            ->select([
                'id',
                'nip',
                'name',
                'email',
                'role',
                'status',
                'last_login_at',
                'created_at',
                'updated_at',
            ]);

        if ($search !== '') {
            $query->where(function ($q) use ($search) {
                $q->where('name', 'like', "%{$search}%")
                    ->orWhere('email', 'like', "%{$search}%")
                    ->orWhere('nip', 'like', "%{$search}%");
            });
        }

        $users = $query
            ->orderByRaw("CASE WHEN role = 'ADMIN' THEN 0 ELSE 1 END")
            ->orderBy('id')
            ->get()
            ->map(fn (User $user) => $this->formatUser($user, $primaryAdminId, $currentUserId));

        return response()->json([
            'data' => $users,
            'meta' => $this->meta(),
        ]);
    }

    public function show(Request $request, int $id): JsonResponse
    {
        $user = User::query()
            ->select([
                'id',
                'nip',
                'name',
                'email',
                'role',
                'status',
                'last_login_at',
                'created_at',
                'updated_at',
            ])
            ->find($id);

        if (!$user) {
            return response()->json(['message' => 'Data pengguna tidak ditemukan.'], 404);
        }

        return response()->json([
            'data' => $this->formatUser($user, $this->getPrimaryAdminId(), $this->getCurrentUserId($request)),
            'meta' => $this->meta(),
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $request->merge([
            'name' => is_string($request->input('name')) ? trim($request->input('name')) : $request->input('name'),
            'email' => is_string($request->input('email')) ? strtolower(trim($request->input('email'))) : $request->input('email'),
            'nip' => is_string($request->input('nip')) && trim($request->input('nip')) !== ''
                ? strtoupper(trim($request->input('nip')))
                : null,
            'role' => is_string($request->input('role')) && trim($request->input('role')) !== ''
                ? strtoupper(trim($request->input('role')))
                : 'PETUGAS',
        ]);

        $validated = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'email' => ['required', 'string', 'email:rfc', 'max:255', Rule::unique('users', 'email')],
            'nip' => ['nullable', 'string', 'max:30', Rule::unique('users', 'nip')],
            'password' => ['required', 'string', 'min:8', 'confirmed'],
            'role' => ['required', 'string', Rule::in(['PETUGAS'])],
        ], [
            'name.required' => 'Nama lengkap wajib diisi.',
            'name.max' => 'Nama lengkap maksimal 255 karakter.',
            'email.required' => 'Email login wajib diisi.',
            'email.email' => 'Format email login tidak valid.',
            'email.max' => 'Email login maksimal 255 karakter.',
            'email.unique' => 'Email login sudah digunakan oleh akun lain.',
            'nip.max' => 'NIP maksimal 30 karakter.',
            'nip.unique' => 'NIP sudah terdaftar pada akun lain.',
            'password.required' => 'Password awal wajib diisi.',
            'password.min' => 'Password awal minimal 8 karakter.',
            'password.confirmed' => 'Konfirmasi password tidak sama.',
            'role.in' => 'Pembuatan akun baru melalui formulir ini hanya diperbolehkan untuk role PETUGAS.',
        ]);

        $user = User::create([
            'name' => $validated['name'],
            'email' => $validated['email'],
            'nip' => $validated['nip'] ?? null,
            'password' => $validated['password'], // Di-hash otomatis oleh cast 'hashed' pada model User
            'role' => 'PETUGAS',
            'status' => 'ACTIVE',
            'last_login_at' => null,
        ]);

        return response()->json([
            'message' => "Akun petugas \"{$user->name}\" berhasil ditambahkan.",
            'data' => $this->formatUser($user, $this->getPrimaryAdminId(), $this->getCurrentUserId($request)),
            'meta' => $this->meta(),
        ], 201);
    }

    public function update(Request $request, int $id): JsonResponse
    {
        $user = User::find($id);
        if (!$user) {
            return response()->json(['message' => 'Data pengguna tidak ditemukan.'], 404);
        }

        $primaryAdminId = $this->getPrimaryAdminId();
        $currentUserId = $this->getCurrentUserId($request);
        $isPrimaryAdmin = $primaryAdminId !== null && $user->id === $primaryAdminId;
        $isSelf = $currentUserId !== null && $user->id === $currentUserId;

        $request->merge([
            'name' => is_string($request->input('name')) ? trim($request->input('name')) : $request->input('name'),
            'email' => is_string($request->input('email')) ? strtolower(trim($request->input('email'))) : $request->input('email'),
            'nip' => $request->has('nip')
                ? (is_string($request->input('nip')) && trim($request->input('nip')) !== '' ? strtoupper(trim($request->input('nip'))) : null)
                : $user->nip,
            'role' => is_string($request->input('role')) && trim($request->input('role')) !== ''
                ? strtoupper(trim($request->input('role')))
                : $user->role,
        ]);

        $validated = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'email' => ['required', 'string', 'email:rfc', 'max:255', Rule::unique('users', 'email')->ignore($id)],
            'nip' => ['nullable', 'string', 'max:30', Rule::unique('users', 'nip')->ignore($id)],
            'role' => ['required', 'string', Rule::in(['ADMIN', 'PETUGAS'])],
        ], [
            'name.required' => 'Nama lengkap wajib diisi.',
            'name.max' => 'Nama lengkap maksimal 255 karakter.',
            'email.required' => 'Email login wajib diisi.',
            'email.email' => 'Format email login tidak valid.',
            'email.max' => 'Email login maksimal 255 karakter.',
            'email.unique' => 'Email login sudah digunakan oleh akun lain.',
            'nip.max' => 'NIP maksimal 30 karakter.',
            'nip.unique' => 'NIP sudah terdaftar pada akun lain.',
            'role.in' => 'Role pengguna harus ADMIN atau PETUGAS.',
        ]);

        if ($isPrimaryAdmin && $validated['role'] !== 'ADMIN') {
            return response()->json([
                'message' => 'Role akun Admin utama tidak dapat diubah.',
            ], 422);
        }

        if ($isSelf && $validated['role'] !== 'ADMIN') {
            return response()->json([
                'message' => 'Anda tidak dapat menurunkan role akun yang sedang digunakan.',
            ], 422);
        }

        $user->forceFill([
            'name' => $validated['name'],
            'email' => $validated['email'],
            'nip' => $validated['nip'] ?? null,
            'role' => $validated['role'],
        ])->save();

        return response()->json([
            'message' => "Data pengguna \"{$user->name}\" berhasil diperbarui.",
            'data' => $this->formatUser($user->fresh(), $primaryAdminId, $currentUserId),
            'meta' => $this->meta(),
        ]);
    }

    public function updateStatus(Request $request, int $id): JsonResponse
    {
        $user = User::find($id);
        if (!$user) {
            return response()->json(['message' => 'Data pengguna tidak ditemukan.'], 404);
        }

        $primaryAdminId = $this->getPrimaryAdminId();
        $currentUserId = $this->getCurrentUserId($request);
        $isPrimaryAdmin = $primaryAdminId !== null && $user->id === $primaryAdminId;
        $isSelf = $currentUserId !== null && $user->id === $currentUserId;

        $request->merge([
            'status' => is_string($request->input('status')) ? strtoupper(trim($request->input('status'))) : $request->input('status'),
        ]);

        $validated = $request->validate([
            'status' => ['required', 'string', Rule::in(['ACTIVE', 'INACTIVE'])],
        ], [
            'status.required' => 'Status akun wajib ditentukan.',
            'status.in' => 'Status akun harus ACTIVE atau INACTIVE.',
        ]);

        if ($validated['status'] === 'INACTIVE') {
            if ($isPrimaryAdmin) {
                return response()->json([
                    'message' => 'Akun Admin utama tidak dapat dinonaktifkan.',
                ], 422);
            }
            if ($isSelf) {
                return response()->json([
                    'message' => 'Anda tidak dapat menonaktifkan akun yang sedang digunakan saat ini.',
                ], 422);
            }
        }

        $user->forceFill(['status' => $validated['status']])->save();

        $revokedTokens = 0;
        if ($validated['status'] === 'INACTIVE') {
            $revokedTokens = DB::table('personal_access_tokens')
                ->where('tokenable_type', User::class)
                ->where('tokenable_id', $user->id)
                ->delete();
        }

        $label = $validated['status'] === 'ACTIVE' ? 'diaktifkan' : 'dinonaktifkan';
        $message = "Akun \"{$user->name}\" berhasil {$label}.";
        if ($revokedTokens > 0) {
            $message .= " {$revokedTokens} sesi aktif telah dicabut.";
        }

        return response()->json([
            'message' => $message,
            'data' => $this->formatUser($user->fresh(), $primaryAdminId, $currentUserId),
            'meta' => $this->meta(),
        ]);
    }

    public function resetPassword(Request $request, int $id): JsonResponse
    {
        $user = User::find($id);
        if (!$user) {
            return response()->json(['message' => 'Data pengguna tidak ditemukan.'], 404);
        }

        $validated = $request->validate([
            'password' => ['required', 'string', 'min:8', 'confirmed'],
        ], [
            'password.required' => 'Password baru wajib diisi.',
            'password.min' => 'Password baru minimal 8 karakter.',
            'password.confirmed' => 'Konfirmasi password baru tidak sama.',
        ]);

        $user->forceFill([
            'password' => $validated['password'], // Di-hash otomatis oleh cast 'hashed' pada model User
        ])->save();

        // Cabut token aktif pengguna lain agar login ulang dengan password baru.
        $currentUserId = $this->getCurrentUserId($request);
        $revokedTokens = 0;
        if ($currentUserId !== $user->id) {
            $revokedTokens = DB::table('personal_access_tokens')
                ->where('tokenable_type', User::class)
                ->where('tokenable_id', $user->id)
                ->delete();
        }

        $message = "Password untuk akun \"{$user->name}\" berhasil diperbarui.";
        if ($revokedTokens > 0) {
            $message .= " {$revokedTokens} sesi aktif dicabut.";
        }

        return response()->json([
            'message' => $message,
            'data' => $this->formatUser($user->fresh(), $this->getPrimaryAdminId(), $currentUserId),
            'meta' => $this->meta(),
        ]);
    }

    protected function getPrimaryAdminId(): ?int
    {
        $id = User::query()
            ->where('role', 'ADMIN')
            ->orderBy('id')
            ->value('id');

        return $id !== null ? (int) $id : null;
    }

    protected function getCurrentUserId(Request $request): ?int
    {
        $authUser = $request->attributes->get('auth_user');
        return $authUser ? (int) $authUser->id : null;
    }

    protected function formatUser(User $user, ?int $primaryAdminId, ?int $currentUserId): array
    {
        return [
            'id' => (int) $user->id,
            'nip' => $user->nip,
            'name' => $user->name,
            'email' => $user->email,
            'role' => $user->role,
            'status' => $user->status,
            'last_login_at' => optional($user->last_login_at)->toIso8601String(),
            'is_primary_admin' => $primaryAdminId !== null && (int) $user->id === $primaryAdminId,
            'is_self' => $currentUserId !== null && (int) $user->id === $currentUserId,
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
