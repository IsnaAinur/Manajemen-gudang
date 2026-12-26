<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class InboundController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $dateFrom = trim((string) $request->query('date_from', ''));
        $dateTo = trim((string) $request->query('date_to', ''));
        $supplierId = $request->query('supplier_id');
        $status = strtoupper(trim((string) $request->query('status', 'ALL')));
        $perPage = min(max((int) $request->query('per_page', 10), 1), 100);

        $query = $this->baseQuery();

        if ($dateFrom !== '' && preg_match('/^\d{4}-\d{2}-\d{2}$/', $dateFrom)) {
            $query->whereRaw('COALESCE(inbound_transactions.transaction_date, DATE(inbound_transactions.created_at)) >= ?', [$dateFrom]);
        }

        if ($dateTo !== '' && preg_match('/^\d{4}-\d{2}-\d{2}$/', $dateTo)) {
            $query->whereRaw('COALESCE(inbound_transactions.transaction_date, DATE(inbound_transactions.created_at)) <= ?', [$dateTo]);
        }

        if ($supplierId !== null && $supplierId !== '' && strtoupper((string) $supplierId) !== 'ALL') {
            $query->where('inbound_transactions.supplier_id', (int) $supplierId);
        }

        if (in_array($status, ['ACTIVE', 'CANCELLED'], true)) {
            $query->where('inbound_transactions.status', $status);
        }

        $paginator = $query
            ->orderByDesc(DB::raw('COALESCE(inbound_transactions.transaction_date, DATE(inbound_transactions.created_at))'))
            ->orderByDesc('inbound_transactions.id')
            ->paginate($perPage);

        $rows = collect($paginator->items())->map(fn ($row) => $this->formatInbound($row));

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
            'meta' => $this->meta(),
        ]);
    }

    public function show(int $id): JsonResponse
    {
        $row = $this->baseQuery()
            ->where('inbound_transactions.id', $id)
            ->first();

        if (!$row) {
            return response()->json(['message' => 'Transaksi barang masuk tidak ditemukan.'], 404);
        }

        return response()->json([
            'data' => $this->formatInbound($row),
            'meta' => $this->meta(),
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $idempotencyKey = trim((string) $request->header('Idempotency-Key', ''));
        if ($idempotencyKey !== '' && strlen($idempotencyKey) <= 128) {
            $existing = DB::table('idempotency_keys')
                ->where('idempotency_key', $idempotencyKey)
                ->where('endpoint', 'POST:/api/v1/inbound')
                ->first();

            if ($existing) {
                $body = json_decode($existing->response_body, true) ?: [];
                return response()
                    ->json($body, (int) $existing->response_code)
                    ->header('X-Idempotency-Replayed', 'true');
            }
        }

        $validated = $request->validate($this->rules(), $this->messages());
        $authUser = (array) $request->attributes->get('auth_user', []);
        $actorId = isset($authUser['user_id']) ? (int) $authUser['user_id'] : null;
        $actorName = isset($authUser['name']) ? (string) $authUser['name'] : 'Petugas';

        $result = DB::transaction(function () use ($validated, $actorId, $actorName, $idempotencyKey) {
            $item = DB::table('items')
                ->where('id', (int) $validated['item_id'])
                ->lockForUpdate()
                ->first();

            if (!$item) {
                return ['error' => 'Barang elektronik tidak ditemukan.', 'status' => 404];
            }

            $qty = (int) $validated['qty'];
            $unitPrice = (int) $validated['unit_price'];
            $totalPrice = $qty * $unitPrice;
            $referenceCode = $this->generateReferenceCode($validated['transaction_date']);

            $id = DB::table('inbound_transactions')->insertGetId([
                'reference_code' => $referenceCode,
                'transaction_date' => $validated['transaction_date'],
                'item_id' => (int) $item->id,
                'supplier_id' => (int) $validated['supplier_id'],
                'qty' => $qty,
                'unit_price' => $unitPrice,
                'total_price' => $totalPrice,
                'note' => isset($validated['note']) && trim((string) $validated['note']) !== ''
                    ? trim((string) $validated['note'])
                    : null,
                'actor_id' => $actorId,
                'actor_name' => $actorName,
                'status' => 'ACTIVE',
                'created_at' => now(),
                'updated_at' => now(),
            ]);

            DB::table('items')
                ->where('id', (int) $item->id)
                ->update([
                    'stock' => (int) $item->stock + $qty,
                    'updated_at' => now(),
                ]);

            $row = $this->baseQuery()->where('inbound_transactions.id', $id)->first();
            $payload = [
                'message' => "Transaksi barang masuk {$referenceCode} berhasil disimpan. Stok bertambah {$qty} {$item->unit}.",
                'data' => $this->formatInbound($row),
                'meta' => $this->meta(),
            ];

            if ($idempotencyKey !== '' && strlen($idempotencyKey) <= 128) {
                DB::table('idempotency_keys')->insertOrIgnore([
                    'idempotency_key' => $idempotencyKey,
                    'endpoint' => 'POST:/api/v1/inbound',
                    'response_code' => 201,
                    'response_body' => json_encode($payload),
                    'expires_at' => now()->addHours(24),
                    'created_at' => now(),
                    'updated_at' => now(),
                ]);
            }

            return ['payload' => $payload, 'status' => 201];
        });

        if (isset($result['error'])) {
            return response()->json(['message' => $result['error']], $result['status']);
        }

        return response()->json($result['payload'], $result['status']);
    }

    public function update(Request $request, int $id): JsonResponse
    {
        $validated = $request->validate($this->rules(), $this->messages());

        $result = DB::transaction(function () use ($validated, $id) {
            $tx = DB::table('inbound_transactions')
                ->where('id', $id)
                ->lockForUpdate()
                ->first();

            if (!$tx) {
                return ['error' => 'Transaksi barang masuk tidak ditemukan.', 'status' => 404];
            }

            if (($tx->status ?? 'ACTIVE') === 'CANCELLED') {
                return ['error' => 'Transaksi yang sudah dibatalkan tidak dapat diedit.', 'status' => 409];
            }

            $oldItemId = (int) $tx->item_id;
            $newItemId = (int) $validated['item_id'];
            $oldQty = (int) $tx->qty;
            $newQty = (int) $validated['qty'];
            $unitPrice = (int) $validated['unit_price'];
            $totalPrice = $newQty * $unitPrice;

            if ($oldItemId === $newItemId) {
                $item = DB::table('items')
                    ->where('id', $oldItemId)
                    ->lockForUpdate()
                    ->first();

                if (!$item) {
                    return ['error' => 'Barang elektronik tidak ditemukan.', 'status' => 404];
                }

                $delta = $newQty - $oldQty;
                $updatedStock = (int) $item->stock + $delta;
                if ($updatedStock < 0) {
                    return [
                        'error' => "Perubahan ditolak karena stok \"{$item->name}\" akan menjadi negatif (stok saat ini: {$item->stock}, selisih: {$delta}).",
                        'status' => 409,
                    ];
                }

                DB::table('items')
                    ->where('id', $oldItemId)
                    ->update([
                        'stock' => $updatedStock,
                        'updated_at' => now(),
                    ]);
            } else {
                // Lock kedua item berdasarkan urutan ID naik untuk mencegah deadlock.
                $ids = [$oldItemId, $newItemId];
                sort($ids);
                $lockedItems = DB::table('items')
                    ->whereIn('id', $ids)
                    ->lockForUpdate()
                    ->get()
                    ->keyBy('id');

                $oldItem = $lockedItems->get($oldItemId);
                $newItem = $lockedItems->get($newItemId);

                if (!$oldItem || !$newItem) {
                    return ['error' => 'Data barang lama atau barang baru tidak ditemukan.', 'status' => 404];
                }

                $oldItemNewStock = (int) $oldItem->stock - $oldQty;
                if ($oldItemNewStock < 0) {
                    return [
                        'error' => "Barang tidak dapat diganti karena stok \"{$oldItem->name}\" tidak mencukupi untuk dikurangi (stok saat ini: {$oldItem->stock}, jumlah transaksi lama: {$oldQty}).",
                        'status' => 409,
                    ];
                }

                DB::table('items')
                    ->where('id', $oldItemId)
                    ->update([
                        'stock' => $oldItemNewStock,
                        'updated_at' => now(),
                    ]);

                DB::table('items')
                    ->where('id', $newItemId)
                    ->update([
                        'stock' => (int) $newItem->stock + $newQty,
                        'updated_at' => now(),
                    ]);
            }

            DB::table('inbound_transactions')
                ->where('id', $id)
                ->update([
                    'transaction_date' => $validated['transaction_date'],
                    'supplier_id' => (int) $validated['supplier_id'],
                    'item_id' => $newItemId,
                    'qty' => $newQty,
                    'unit_price' => $unitPrice,
                    'total_price' => $totalPrice,
                    'note' => isset($validated['note']) && trim((string) $validated['note']) !== ''
                        ? trim((string) $validated['note'])
                        : null,
                    'updated_at' => now(),
                ]);

            $row = $this->baseQuery()->where('inbound_transactions.id', $id)->first();
            return [
                'payload' => [
                    'message' => "Transaksi {$tx->reference_code} berhasil diperbarui dan stok telah disesuaikan.",
                    'data' => $this->formatInbound($row),
                    'meta' => $this->meta(),
                ],
                'status' => 200,
            ];
        });

        if (isset($result['error'])) {
            return response()->json(['message' => $result['error']], $result['status']);
        }

        return response()->json($result['payload'], $result['status']);
    }

    public function cancel(Request $request, int $id): JsonResponse
    {
        $authUser = (array) $request->attributes->get('auth_user', []);
        $actorId = isset($authUser['user_id']) ? (int) $authUser['user_id'] : null;
        $actorName = isset($authUser['name']) ? (string) $authUser['name'] : 'Petugas';

        $result = DB::transaction(function () use ($id, $actorId, $actorName) {
            $tx = DB::table('inbound_transactions')
                ->where('id', $id)
                ->lockForUpdate()
                ->first();

            if (!$tx) {
                return ['error' => 'Transaksi barang masuk tidak ditemukan.', 'status' => 404];
            }

            if (($tx->status ?? 'ACTIVE') === 'CANCELLED') {
                return ['error' => "Transaksi {$tx->reference_code} sudah dibatalkan sebelumnya.", 'status' => 409];
            }

            $item = DB::table('items')
                ->where('id', (int) $tx->item_id)
                ->lockForUpdate()
                ->first();

            if (!$item) {
                return ['error' => 'Barang terkait transaksi tidak ditemukan.', 'status' => 404];
            }

            $updatedStock = (int) $item->stock - (int) $tx->qty;
            if ($updatedStock < 0) {
                return [
                    'error' => "Transaksi {$tx->reference_code} tidak dapat dibatalkan karena stok \"{$item->name}\" akan menjadi negatif (stok saat ini: {$item->stock}, jumlah transaksi: {$tx->qty}).",
                    'status' => 409,
                ];
            }

            DB::table('items')
                ->where('id', (int) $item->id)
                ->update([
                    'stock' => $updatedStock,
                    'updated_at' => now(),
                ]);

            DB::table('inbound_transactions')
                ->where('id', $id)
                ->update([
                    'status' => 'CANCELLED',
                    'cancelled_at' => now(),
                    'cancelled_by' => $actorId,
                    'cancelled_by_name' => $actorName,
                    'updated_at' => now(),
                ]);

            $row = $this->baseQuery()->where('inbound_transactions.id', $id)->first();
            return [
                'payload' => [
                    'message' => "Transaksi {$tx->reference_code} berhasil dibatalkan. Stok dikurangi {$tx->qty} {$item->unit}.",
                    'data' => $this->formatInbound($row),
                    'meta' => $this->meta(),
                ],
                'status' => 200,
            ];
        });

        if (isset($result['error'])) {
            return response()->json(['message' => $result['error']], $result['status']);
        }

        return response()->json($result['payload'], $result['status']);
    }

    protected function baseQuery()
    {
        return DB::table('inbound_transactions')
            ->join('suppliers', 'suppliers.id', '=', 'inbound_transactions.supplier_id')
            ->join('items', 'items.id', '=', 'inbound_transactions.item_id')
            ->select([
                'inbound_transactions.*',
                'suppliers.name as supplier_name',
                'suppliers.phone as supplier_phone',
                'suppliers.email as supplier_email',
                'suppliers.address as supplier_address',
                'items.sku as item_sku',
                'items.name as item_name',
                'items.unit as item_unit',
                'items.stock as item_stock',
            ]);
    }

    protected function formatInbound(object $row): array
    {
        $qty = (int) $row->qty;
        $unitPrice = (int) ($row->unit_price ?? 0);
        $totalPrice = (int) ($row->total_price ?? ($qty * $unitPrice));
        $txDate = $row->transaction_date
            ?: ($row->created_at ? substr((string) $row->created_at, 0, 10) : null);

        return [
            'id' => (int) $row->id,
            'reference_code' => $row->reference_code,
            'transaction_date' => $txDate,
            'supplier_id' => (int) $row->supplier_id,
            'supplier_name' => $row->supplier_name,
            'supplier_phone' => $row->supplier_phone,
            'supplier_email' => $row->supplier_email,
            'supplier_address' => $row->supplier_address,
            'item_id' => (int) $row->item_id,
            'item_sku' => $row->item_sku,
            'item_name' => $row->item_name,
            'item_unit' => $row->item_unit ?: 'Unit',
            'item_stock' => (int) $row->item_stock,
            'qty' => $qty,
            'unit_price' => $unitPrice,
            'total_price' => $totalPrice,
            'note' => $row->note,
            'actor_id' => $row->actor_id !== null ? (int) $row->actor_id : null,
            'actor_name' => $row->actor_name ?: ($row->actor_id ? "Petugas #{$row->actor_id}" : '-'),
            'status' => $row->status ?: 'ACTIVE',
            'cancelled_at' => $row->cancelled_at,
            'cancelled_by' => $row->cancelled_by !== null ? (int) $row->cancelled_by : null,
            'cancelled_by_name' => $row->cancelled_by_name,
            'created_at' => $row->created_at,
            'updated_at' => $row->updated_at,
        ];
    }

    protected function generateReferenceCode(string $date): string
    {
        $compactDate = str_replace('-', '', $date);
        $prefix = "BM-{$compactDate}-";

        $lastRef = DB::table('inbound_transactions')
            ->where('reference_code', 'like', "{$prefix}%")
            ->orderByDesc('id')
            ->value('reference_code');

        $seq = 1;
        if ($lastRef && preg_match('/-(\d+)$/', (string) $lastRef, $m)) {
            $seq = ((int) $m[1]) + 1;
        }

        do {
            $candidate = $prefix . str_pad((string) $seq, 4, '0', STR_PAD_LEFT);
            $seq++;
        } while (DB::table('inbound_transactions')->where('reference_code', $candidate)->exists());

        return $candidate;
    }

    protected function rules(): array
    {
        return [
            'transaction_date' => ['required', 'date_format:Y-m-d'],
            'supplier_id' => ['required', 'integer', Rule::exists('suppliers', 'id')],
            'item_id' => ['required', 'integer', Rule::exists('items', 'id')],
            'qty' => ['required', 'integer', 'min:1'],
            'unit_price' => ['required', 'integer', 'min:1'],
            'note' => ['nullable', 'string', 'max:255'],
        ];
    }

    protected function messages(): array
    {
        return [
            'transaction_date.required' => 'Tanggal masuk wajib diisi.',
            'transaction_date.date_format' => 'Format tanggal masuk harus YYYY-MM-DD.',
            'supplier_id.required' => 'Supplier pengirim wajib dipilih.',
            'supplier_id.exists' => 'Supplier yang dipilih tidak ditemukan.',
            'item_id.required' => 'Barang elektronik wajib dipilih.',
            'item_id.exists' => 'Barang elektronik yang dipilih tidak ditemukan.',
            'qty.required' => 'Jumlah masuk wajib diisi.',
            'qty.integer' => 'Jumlah masuk harus berupa bilangan bulat.',
            'qty.min' => 'Jumlah masuk harus lebih dari 0.',
            'unit_price.required' => 'Harga beli satuan wajib diisi.',
            'unit_price.integer' => 'Harga beli satuan harus berupa angka bulat.',
            'unit_price.min' => 'Harga beli satuan harus lebih besar dari Rp 0.',
            'note.max' => 'Nomor surat jalan / keterangan maksimal 255 karakter.',
        ];
    }

    protected function meta(): array
    {
        return [
            'served_by' => env('APP_NODE_NAME', 'node-1'),
            'correlation_id' => app()->bound('correlation_id') ? app('correlation_id') : null,
        ];
    }
}
