<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Api\V1\CategoryController as BaseCategoryController;
use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class CategoryController extends BaseCategoryController
{
    public function store(Request $request): JsonResponse
    {
        $request->merge([
            'name' => is_string($request->input('name')) ? trim($request->input('name')) : $request->input('name'),
            'code' => is_string($request->input('code')) && trim($request->input('code')) !== ''
                ? strtoupper(trim($request->input('code')))
                : null,
            'description' => is_string($request->input('description')) && trim($request->input('description')) !== ''
                ? trim($request->input('description'))
                : null,
        ]);

        $validated = $request->validate([
            'name' => ['required', 'string', 'max:255', Rule::unique('categories', 'name')],
            'code' => ['nullable', 'string', 'max:50', Rule::unique('categories', 'code')],
            'description' => ['nullable', 'string', 'max:255'],
        ], [
            'name.required' => 'Nama kategori wajib diisi.',
            'name.max' => 'Nama kategori maksimal 255 karakter.',
            'name.unique' => 'Nama kategori sudah terdaftar.',
            'code.max' => 'Kode kategori maksimal 50 karakter.',
            'code.unique' => 'Kode kategori sudah digunakan.',
            'description.max' => 'Keterangan cakupan maksimal 255 karakter.',
        ]);

        $code = $validated['code'] ?: $this->generateUniqueCode($validated['name']);

        $id = DB::table('categories')->insertGetId([
            'name' => $validated['name'],
            'code' => $code,
            'description' => $validated['description'] ?? null,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $created = $this->show($id)->getData(true);

        return response()->json([
            'message' => 'Kategori barang berhasil ditambahkan.',
            'data' => $created['data'],
            'meta' => $created['meta'],
        ], 201);
    }

    public function update(Request $request, int $id): JsonResponse
    {
        $exists = DB::table('categories')->where('id', $id)->first();
        if (!$exists) {
            return response()->json(['message' => 'Data kategori tidak ditemukan.'], 404);
        }

        $request->merge([
            'name' => is_string($request->input('name')) ? trim($request->input('name')) : $request->input('name'),
            'code' => $request->has('code') && is_string($request->input('code')) && trim($request->input('code')) !== ''
                ? strtoupper(trim($request->input('code')))
                : null,
            'description' => is_string($request->input('description')) && trim($request->input('description')) !== ''
                ? trim($request->input('description'))
                : null,
        ]);

        $validated = $request->validate([
            'name' => ['required', 'string', 'max:255', Rule::unique('categories', 'name')->ignore($id)],
            'code' => ['nullable', 'string', 'max:50', Rule::unique('categories', 'code')->ignore($id)],
            'description' => ['nullable', 'string', 'max:255'],
        ], [
            'name.required' => 'Nama kategori wajib diisi.',
            'name.max' => 'Nama kategori maksimal 255 karakter.',
            'name.unique' => 'Nama kategori sudah terdaftar.',
            'code.max' => 'Kode kategori maksimal 50 karakter.',
            'code.unique' => 'Kode kategori sudah digunakan.',
            'description.max' => 'Keterangan cakupan maksimal 255 karakter.',
        ]);

        DB::table('categories')->where('id', $id)->update([
            'name' => $validated['name'],
            'code' => !empty($validated['code']) ? $validated['code'] : $exists->code,
            'description' => $validated['description'] ?? null,
            'updated_at' => now(),
        ]);

        $updated = $this->show($id)->getData(true);

        return response()->json([
            'message' => 'Kategori barang berhasil diperbarui.',
            'data' => $updated['data'],
            'meta' => $updated['meta'],
        ]);
    }

    public function destroy(int $id): JsonResponse
    {
        $exists = DB::table('categories')->where('id', $id)->first();
        if (!$exists) {
            return response()->json(['message' => 'Data kategori tidak ditemukan.'], 404);
        }

        $usedCount = DB::table('items')->where('category_id', $id)->count();
        if ($usedCount > 0) {
            return response()->json([
                'message' => "Kategori \"{$exists->name}\" tidak dapat dihapus karena masih digunakan oleh {$usedCount} data barang.",
            ], 409);
        }

        try {
            DB::table('categories')->where('id', $id)->delete();
        } catch (QueryException) {
            return response()->json([
                'message' => "Kategori \"{$exists->name}\" tidak dapat dihapus karena masih direferensikan oleh data lain.",
            ], 409);
        }

        return response()->json([
            'message' => "Kategori \"{$exists->name}\" berhasil dihapus.",
            'meta' => [
                'served_by' => env('APP_NODE_NAME', 'node-1'),
                'correlation_id' => app()->bound('correlation_id') ? app('correlation_id') : null,
            ],
        ]);
    }

    protected function generateUniqueCode(string $name): string
    {
        $clean = strtoupper((string) Str::of($name)->ascii()->replaceMatches('/[^A-Za-z0-9\s]/', ' ')->trim());
        $words = array_values(array_filter(preg_split('/\s+/', $clean) ?: []));

        if (count($words) >= 2) {
            $base = '';
            foreach ($words as $word) {
                $base .= substr($word, 0, 2);
                if (strlen($base) >= 6) {
                    break;
                }
            }
            $base = substr($base, 0, 6);
        } else {
            $base = substr($words[0] ?? 'KAT', 0, 4);
        }

        if ($base === '') {
            $base = 'KAT';
        }

        $candidate = $base;
        $suffix = 2;
        while (DB::table('categories')->where('code', $candidate)->exists()) {
            $suffixStr = (string) $suffix;
            $candidate = substr($base, 0, 50 - strlen($suffixStr)) . $suffixStr;
            $suffix++;
        }

        return $candidate;
    }
}
