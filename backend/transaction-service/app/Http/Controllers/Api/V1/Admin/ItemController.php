<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Api\V1\ItemController as BaseItemController;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class ItemController extends BaseItemController
{
    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'sku' => ['required', 'string', 'max:64', Rule::unique('items', 'sku')],
            'name' => ['required', 'string', 'max:255'],
            'spec_note' => ['nullable', 'string', 'max:255'],
            'category_id' => ['required', 'integer', 'exists:categories,id'],
            'unit' => ['required', 'string', 'max:30'],
            'stock' => ['nullable', 'integer', 'min:0'],
            'min_stock' => ['required', 'integer', 'min:0'],
            'purchase_price' => ['required', 'integer', 'min:0'],
            'selling_price' => ['required', 'integer', 'min:0'],
        ]);

        $id = DB::table('items')->insertGetId([
            'sku' => strtoupper(trim($validated['sku'])),
            'name' => trim($validated['name']),
            'spec_note' => $validated['spec_note'] ?? null,
            'category_id' => (int) $validated['category_id'],
            'unit' => trim($validated['unit']),
            'stock' => (int) ($validated['stock'] ?? 0),
            'min_stock' => (int) $validated['min_stock'],
            'purchase_price' => (int) $validated['purchase_price'],
            'selling_price' => (int) $validated['selling_price'],
            'price' => (int) $validated['selling_price'],
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $created = $this->show($id)->getData(true);

        return response()->json([
            'message' => 'Data barang berhasil ditambahkan.',
            'data' => $created['data'],
            'meta' => $created['meta'],
        ], 201);
    }

    public function update(Request $request, int $id): JsonResponse
    {
        $exists = DB::table('items')->where('id', $id)->first();
        if (!$exists) {
            return response()->json(['message' => 'Data barang tidak ditemukan.'], 404);
        }

        $validated = $request->validate([
            'sku' => ['required', 'string', 'max:64', Rule::unique('items', 'sku')->ignore($id)],
            'name' => ['required', 'string', 'max:255'],
            'spec_note' => ['nullable', 'string', 'max:255'],
            'category_id' => ['required', 'integer', 'exists:categories,id'],
            'unit' => ['required', 'string', 'max:30'],
            'stock' => ['nullable', 'integer', 'min:0'],
            'min_stock' => ['required', 'integer', 'min:0'],
            'purchase_price' => ['required', 'integer', 'min:0'],
            'selling_price' => ['required', 'integer', 'min:0'],
        ]);

        DB::table('items')->where('id', $id)->update([
            'sku' => strtoupper(trim($validated['sku'])),
            'name' => trim($validated['name']),
            'spec_note' => $validated['spec_note'] ?? null,
            'category_id' => (int) $validated['category_id'],
            'unit' => trim($validated['unit']),
            'stock' => array_key_exists('stock', $validated) && $validated['stock'] !== null
                ? (int) $validated['stock']
                : $exists->stock,
            'min_stock' => (int) $validated['min_stock'],
            'purchase_price' => (int) $validated['purchase_price'],
            'selling_price' => (int) $validated['selling_price'],
            'price' => (int) $validated['selling_price'],
            'updated_at' => now(),
        ]);

        $updated = $this->show($id)->getData(true);

        return response()->json([
            'message' => 'Data barang berhasil diperbarui.',
            'data' => $updated['data'],
            'meta' => $updated['meta'],
        ]);
    }

    public function destroy(int $id): JsonResponse
    {
        $exists = DB::table('items')->where('id', $id)->first();
        if (!$exists) {
            return response()->json(['message' => 'Data barang tidak ditemukan.'], 404);
        }

        $usedInInbound = DB::table('inbound_transactions')->where('item_id', $id)->exists();
        $usedInOutbound = DB::table('outbound_transactions')->where('item_id', $id)->exists();

        if ($usedInInbound || $usedInOutbound) {
            return response()->json([
                'message' => 'Barang tidak dapat dihapus karena masih memiliki riwayat transaksi.',
            ], 409);
        }

        DB::table('items')->where('id', $id)->delete();

        return response()->json([
            'message' => "Barang {$exists->sku} berhasil dihapus.",
            'meta' => [
                'served_by' => env('APP_NODE_NAME', 'node-1'),
            ],
        ]);
    }
}
