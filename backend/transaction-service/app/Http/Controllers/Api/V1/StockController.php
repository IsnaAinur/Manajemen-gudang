<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class StockController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $filter = strtolower(trim((string) $request->query('filter', 'all')));
        $search = trim((string) $request->query('search', ''));
        $categoryId = $request->query('category_id');

        $baseQuery = DB::table('items')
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
                'items.updated_at',
            ]);

        if ($search !== '') {
            $baseQuery->where(function ($q) use ($search) {
                $q->where('items.sku', 'like', "%{$search}%")
                    ->orWhere('items.name', 'like', "%{$search}%")
                    ->orWhere('items.spec_note', 'like', "%{$search}%");
            });
        }

        if ($categoryId !== null && $categoryId !== '' && strtoupper((string) $categoryId) !== 'ALL') {
            $baseQuery->where('items.category_id', (int) $categoryId);
        }

        // Hitung ringkasan kondisi stok dari seluruh katalog
        $summaryRow = DB::table('items')
            ->selectRaw('COUNT(*) as total_sku')
            ->selectRaw('SUM(CASE WHEN stock > min_stock THEN 1 ELSE 0 END) as safe_count')
            ->selectRaw('SUM(CASE WHEN stock <= min_stock THEN 1 ELSE 0 END) as low_count')
            ->selectRaw('SUM(CASE WHEN stock = 0 THEN 1 ELSE 0 END) as out_of_stock_count')
            ->first();

        if ($filter === 'low') {
            $baseQuery->whereColumn('items.stock', '<=', 'items.min_stock');
        } elseif ($filter === 'safe') {
            $baseQuery->whereColumn('items.stock', '>', 'items.min_stock');
        }

        $items = $baseQuery
            ->orderByRaw('CASE WHEN items.stock <= items.min_stock THEN 0 ELSE 1 END')
            ->orderBy('items.stock')
            ->orderBy('items.sku')
            ->get()
            ->map(fn ($item) => $this->formatStock($item))
            ->values();

        return response()->json([
            'data' => $items,
            'summary' => [
                'total_sku' => (int) ($summaryRow->total_sku ?? 0),
                'safe_count' => (int) ($summaryRow->safe_count ?? 0),
                'low_count' => (int) ($summaryRow->low_count ?? 0),
                'out_of_stock_count' => (int) ($summaryRow->out_of_stock_count ?? 0),
            ],
            'meta' => [
                'filter' => $filter,
                'served_by' => env('APP_NODE_NAME', 'node-1'),
                'correlation_id' => app()->bound('correlation_id') ? app('correlation_id') : null,
            ],
        ]);
    }

    private function formatStock(object $item): array
    {
        $stock = (int) $item->stock;
        $minStock = (int) $item->min_stock;
        $isLow = $stock <= $minStock;

        if ($stock === 0) {
            $status = 'HABIS';
            $recommendation = 'Segera terbitkan PO darurat ke supplier';
        } elseif ($isLow && $minStock > 0 && $stock <= (int) floor($minStock * 0.5)) {
            $status = 'MENIPIS!';
            $recommendation = 'Segera terbitkan PO ke supplier';
        } elseif ($isLow) {
            $status = 'ORDER ULANG';
            $recommendation = 'Jadwalkan pengisian ulang stok ke supplier';
        } else {
            $status = 'AMAN';
            $recommendation = 'Kondisi stok mencukupi';
        }

        return [
            'id' => (int) $item->id,
            'sku' => $item->sku,
            'name' => $item->name,
            'spec_note' => $item->spec_note,
            'category_id' => (int) $item->category_id,
            'category_name' => $item->category_name,
            'category_code' => $item->category_code,
            'unit' => $item->unit ?: 'Unit',
            'stock' => $stock,
            'min_stock' => $minStock,
            'is_low_stock' => $isLow,
            'status' => $status,
            'recommendation' => $recommendation,
            'updated_at' => $item->updated_at,
        ];
    }
}
