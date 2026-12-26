<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;

class CategoryController extends Controller
{
    public function index(): JsonResponse
    {
        $categories = DB::table('categories')
            ->leftJoin('items', 'items.category_id', '=', 'categories.id')
            ->select([
                'categories.id',
                'categories.code',
                'categories.name',
                'categories.description',
                'categories.created_at',
                'categories.updated_at',
                DB::raw('COUNT(items.id) as items_count'),
            ])
            ->groupBy([
                'categories.id',
                'categories.code',
                'categories.name',
                'categories.description',
                'categories.created_at',
                'categories.updated_at',
            ])
            ->orderBy('categories.name')
            ->get()
            ->map(fn ($c) => $this->formatCategory($c));

        return response()->json([
            'data' => $categories,
            'meta' => [
                'served_by' => env('APP_NODE_NAME', 'node-1'),
                'correlation_id' => app()->bound('correlation_id') ? app('correlation_id') : null,
            ],
        ]);
    }

    public function show(int $id): JsonResponse
    {
        $category = DB::table('categories')
            ->leftJoin('items', 'items.category_id', '=', 'categories.id')
            ->select([
                'categories.id',
                'categories.code',
                'categories.name',
                'categories.description',
                'categories.created_at',
                'categories.updated_at',
                DB::raw('COUNT(items.id) as items_count'),
            ])
            ->where('categories.id', $id)
            ->groupBy([
                'categories.id',
                'categories.code',
                'categories.name',
                'categories.description',
                'categories.created_at',
                'categories.updated_at',
            ])
            ->first();

        if (!$category) {
            return response()->json(['message' => 'Data kategori tidak ditemukan.'], 404);
        }

        return response()->json([
            'data' => $this->formatCategory($category),
            'meta' => [
                'served_by' => env('APP_NODE_NAME', 'node-1'),
                'correlation_id' => app()->bound('correlation_id') ? app('correlation_id') : null,
            ],
        ]);
    }

    protected function formatCategory(object $c): array
    {
        return [
            'id' => (int) $c->id,
            'code' => $c->code,
            'name' => $c->name,
            'description' => $c->description,
            'items_count' => (int) ($c->items_count ?? 0),
            'created_at' => $c->created_at,
            'updated_at' => $c->updated_at,
        ];
    }
}
