<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class ItemController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $search = trim((string) $request->query('search', ''));
        $categoryId = $request->query('category_id');
        $perPage = min(max((int) $request->query('per_page', 10), 1), 100);

        $query = DB::table('items')
            ->join('categories', 'categories.id', '=', 'items.category_id')
            ->select([
                'items.id',
                'items.sku',
                'items.name',
                'items.spec_note',
                'items.category_id',
                'categories.name as category_name',
                'categories.code as category_code',
                'items.unit',
                'items.stock',
                'items.min_stock',
                'items.purchase_price',
                'items.selling_price',
                'items.price',
                'items.created_at',
                'items.updated_at',
            ]);

        if ($search !== '') {
            $query->where(function ($q) use ($search) {
                $q->where('items.sku', 'like', "%{$search}%")
                    ->orWhere('items.name', 'like', "%{$search}%")
                    ->orWhere('items.spec_note', 'like', "%{$search}%");
            });
        }

        if ($categoryId !== null && $categoryId !== '' && strtoupper((string) $categoryId) !== 'ALL') {
            $query->where('items.category_id', (int) $categoryId);
        }

        $paginator = $query->orderBy('items.sku')->paginate($perPage);

        $rows = collect($paginator->items())->map(fn ($i) => $this->formatItem($i));

        return response()->json([
            'data' => $rows,
            'pagination' => [
                'current_page' => $paginator->currentPage(),
                'last_page' => $paginator->lastPage(),
                'per_page' => $paginator->perPage(),
                'total' => $paginator->total(),
                'from' => $paginator->firstItem() ?? 0,
                'to' => $paginator->lastItem() ?? 0,
            ],
            'meta' => [
                'served_by' => env('APP_NODE_NAME', 'node-1'),
                'correlation_id' => app()->bound('correlation_id') ? app('correlation_id') : null,
            ],
        ]);
    }

    public function show(int $id): JsonResponse
    {
        $item = DB::table('items')
            ->join('categories', 'categories.id', '=', 'items.category_id')
            ->select([
                'items.*',
                'categories.name as category_name',
                'categories.code as category_code',
            ])
            ->where('items.id', $id)
            ->first();

        if (!$item) {
            return response()->json(['message' => 'Data barang tidak ditemukan.'], 404);
        }

        return response()->json([
            'data' => $this->formatItem($item),
            'meta' => [
                'served_by' => env('APP_NODE_NAME', 'node-1'),
                'correlation_id' => app()->bound('correlation_id') ? app('correlation_id') : null,
            ],
        ]);
    }

    public function categories(): JsonResponse
    {
        $categories = DB::table('categories')
            ->orderBy('name')
            ->get(['id', 'code', 'name', 'description']);

        return response()->json([
            'data' => $categories,
            'meta' => [
                'served_by' => env('APP_NODE_NAME', 'node-1'),
            ],
        ]);
    }

    protected function formatItem(object $i): array
    {
        $stock = (int) $i->stock;
        $minStock = (int) $i->min_stock;
        $selling = (int) ($i->selling_price ?: $i->price);
        $purchase = (int) ($i->purchase_price ?: 0);

        return [
            'id' => (int) $i->id,
            'sku' => $i->sku,
            'name' => $i->name,
            'spec_note' => $i->spec_note,
            'category_id' => (int) $i->category_id,
            'category_name' => $i->category_name,
            'category_code' => $i->category_code ?? null,
            'unit' => $i->unit ?: 'Unit',
            'stock' => $stock,
            'min_stock' => $minStock,
            'purchase_price' => $purchase,
            'selling_price' => $selling,
            'is_low_stock' => $stock <= $minStock,
            'created_at' => $i->created_at,
            'updated_at' => $i->updated_at,
        ];
    }
}
