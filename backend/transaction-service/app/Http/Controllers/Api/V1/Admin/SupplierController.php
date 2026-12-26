<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Api\V1\SupplierController as BaseSupplierController;
use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class SupplierController extends BaseSupplierController
{
    public function store(Request $request): JsonResponse
    {
        $this->normalizeInput($request);

        $validated = $request->validate($this->rules(), $this->messages());

        $id = DB::table('suppliers')->insertGetId([
            'name' => $validated['name'],
            'phone' => $validated['phone'],
            'email' => $validated['email'],
            'address' => $validated['address'],
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $created = $this->show($id)->getData(true);

        return response()->json([
            'message' => 'Data supplier berhasil ditambahkan.',
            'data' => $created['data'],
            'meta' => $created['meta'],
        ], 201);
    }

    public function update(Request $request, int $id): JsonResponse
    {
        $exists = DB::table('suppliers')->where('id', $id)->first();
        if (!$exists) {
            return response()->json(['message' => 'Data supplier tidak ditemukan.'], 404);
        }

        $this->normalizeInput($request);

        $validated = $request->validate($this->rules($id), $this->messages());

        DB::table('suppliers')->where('id', $id)->update([
            'name' => $validated['name'],
            'phone' => $validated['phone'],
            'email' => $validated['email'],
            'address' => $validated['address'],
            'updated_at' => now(),
        ]);

        $updated = $this->show($id)->getData(true);

        return response()->json([
            'message' => 'Data supplier berhasil diperbarui.',
            'data' => $updated['data'],
            'meta' => $updated['meta'],
        ]);
    }

    public function destroy(int $id): JsonResponse
    {
        $exists = DB::table('suppliers')->where('id', $id)->first();
        if (!$exists) {
            return response()->json(['message' => 'Data supplier tidak ditemukan.'], 404);
        }

        $usedCount = DB::table('inbound_transactions')->where('supplier_id', $id)->count();
        if ($usedCount > 0) {
            return response()->json([
                'message' => "Supplier \"{$exists->name}\" tidak dapat dihapus karena masih memiliki relasi dengan {$usedCount} transaksi barang masuk.",
            ], 409);
        }

        try {
            DB::table('suppliers')->where('id', $id)->delete();
        } catch (QueryException) {
            return response()->json([
                'message' => "Supplier \"{$exists->name}\" tidak dapat dihapus karena masih direferensikan oleh data lain.",
            ], 409);
        }

        return response()->json([
            'message' => "Supplier \"{$exists->name}\" berhasil dihapus.",
            'meta' => [
                'served_by' => env('APP_NODE_NAME', 'node-1'),
                'correlation_id' => app()->bound('correlation_id') ? app('correlation_id') : null,
            ],
        ]);
    }

    protected function normalizeInput(Request $request): void
    {
        $request->merge([
            'name' => is_string($request->input('name')) ? trim($request->input('name')) : $request->input('name'),
            'phone' => is_string($request->input('phone')) ? trim($request->input('phone')) : $request->input('phone'),
            'email' => is_string($request->input('email')) ? strtolower(trim($request->input('email'))) : $request->input('email'),
            'address' => is_string($request->input('address')) ? trim($request->input('address')) : $request->input('address'),
        ]);
    }

    protected function rules(?int $ignoreId = null): array
    {
        $uniqueName = Rule::unique('suppliers', 'name');
        if ($ignoreId !== null) {
            $uniqueName = $uniqueName->ignore($ignoreId);
        }

        return [
            'name' => ['required', 'string', 'max:255', $uniqueName],
            'phone' => ['required', 'string', 'max:30', 'regex:/^[0-9+\-\s()]{7,30}$/'],
            'email' => ['required', 'string', 'email:rfc', 'max:255'],
            'address' => ['required', 'string', 'max:1000'],
        ];
    }

    protected function messages(): array
    {
        return [
            'name.required' => 'Nama supplier wajib diisi.',
            'name.max' => 'Nama supplier maksimal 255 karakter.',
            'name.unique' => 'Nama supplier sudah terdaftar.',
            'phone.required' => 'Nomor telepon wajib diisi.',
            'phone.max' => 'Nomor telepon maksimal 30 karakter.',
            'phone.regex' => 'Format nomor telepon tidak valid (gunakan angka, spasi, +, -, atau tanda kurung, minimal 7 karakter).',
            'email.required' => 'Email kontak wajib diisi.',
            'email.email' => 'Format email kontak tidak valid.',
            'email.max' => 'Email kontak maksimal 255 karakter.',
            'address.required' => 'Alamat lengkap wajib diisi.',
            'address.max' => 'Alamat lengkap maksimal 1000 karakter.',
        ];
    }
}
