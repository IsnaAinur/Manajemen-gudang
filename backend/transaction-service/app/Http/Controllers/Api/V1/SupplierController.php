<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class SupplierController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $search = trim((string) $request->query('search', ''));

        $query = DB::table('suppliers')
            ->leftJoin('inbound_transactions', 'inbound_transactions.supplier_id', '=', 'suppliers.id')
            ->select([
                'suppliers.id',
                'suppliers.name',
                'suppliers.phone',
                'suppliers.email',
                'suppliers.address',
                'suppliers.created_at',
                'suppliers.updated_at',
                DB::raw('COUNT(inbound_transactions.id) as inbound_count'),
            ]);

        if ($search !== '') {
            $query->where(function ($q) use ($search) {
                $q->where('suppliers.name', 'like', "%{$search}%")
                    ->orWhere('suppliers.phone', 'like', "%{$search}%")
                    ->orWhere('suppliers.email', 'like', "%{$search}%")
                    ->orWhere('suppliers.address', 'like', "%{$search}%");
            });
        }

        $suppliers = $query
            ->groupBy([
                'suppliers.id',
                'suppliers.name',
                'suppliers.phone',
                'suppliers.email',
                'suppliers.address',
                'suppliers.created_at',
                'suppliers.updated_at',
            ])
            ->orderBy('suppliers.name')
            ->get()
            ->map(fn ($s) => $this->formatSupplier($s));

        return response()->json([
            'data' => $suppliers,
            'meta' => [
                'served_by' => env('APP_NODE_NAME', 'node-1'),
                'correlation_id' => app()->bound('correlation_id') ? app('correlation_id') : null,
            ],
        ]);
    }

    public function show(int $id): JsonResponse
    {
        $supplier = DB::table('suppliers')
            ->leftJoin('inbound_transactions', 'inbound_transactions.supplier_id', '=', 'suppliers.id')
            ->select([
                'suppliers.id',
                'suppliers.name',
                'suppliers.phone',
                'suppliers.email',
                'suppliers.address',
                'suppliers.created_at',
                'suppliers.updated_at',
                DB::raw('COUNT(inbound_transactions.id) as inbound_count'),
            ])
            ->where('suppliers.id', $id)
            ->groupBy([
                'suppliers.id',
                'suppliers.name',
                'suppliers.phone',
                'suppliers.email',
                'suppliers.address',
                'suppliers.created_at',
                'suppliers.updated_at',
            ])
            ->first();

        if (!$supplier) {
            return response()->json(['message' => 'Data supplier tidak ditemukan.'], 404);
        }

        return response()->json([
            'data' => $this->formatSupplier($supplier),
            'meta' => [
                'served_by' => env('APP_NODE_NAME', 'node-1'),
                'correlation_id' => app()->bound('correlation_id') ? app('correlation_id') : null,
            ],
        ]);
    }

    protected function formatSupplier(object $s): array
    {
        return [
            'id' => (int) $s->id,
            'name' => $s->name,
            'phone' => $s->phone,
            'email' => $s->email,
            'address' => $s->address,
            'inbound_count' => (int) ($s->inbound_count ?? 0),
            'created_at' => $s->created_at,
            'updated_at' => $s->updated_at,
        ];
    }
}
