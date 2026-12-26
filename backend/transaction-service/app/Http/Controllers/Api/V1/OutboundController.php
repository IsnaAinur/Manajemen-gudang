<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class OutboundController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $dateFrom = trim((string) $request->query('date_from', ''));
        $dateTo = trim((string) $request->query('date_to', ''));
        $status = strtoupper(trim((string) $request->query('status', 'ALL')));
        $perPage = min(max((int) $request->query('per_page', 10), 1), 100);

        $query = $this->baseQuery();

        if ($dateFrom !== '' && preg_match('/^\d{4}-\d{2}-\d{2}$/', $dateFrom)) {
            $query->whereRaw('COALESCE(outbound_transactions.transaction_date, DATE(outbound_transactions.created_at)) >= ?', [$dateFrom]);
        }

        if ($dateTo !== '' && preg_match('/^\d{4}-\d{2}-\d{2}$/', $dateTo)) {
            $query->whereRaw('COALESCE(outbound_transactions.transaction_date, DATE(outbound_transactions.created_at)) <= ?', [$dateTo]);
        }

        if ($status === 'CANCELLED') {
            $query->whereRaw('UPPER(outbound_transactions.status) = ?', ['CANCELLED']);
        } elseif ($status === 'ACTIVE') {
            $query->whereRaw('UPPER(outbound_transactions.status) != ?', ['CANCELLED']);
        }

        $paginator = $query
            ->orderByDesc(DB::raw('COALESCE(outbound_transactions.transaction_date, DATE(outbound_transactions.created_at))'))
            ->orderByDesc('outbound_transactions.id')
            ->paginate($perPage);

        $rows = collect($paginator->items())->map(fn ($row) => $this->formatOutbound($row));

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
            ->where('outbound_transactions.id', $id)
            ->first();

        if (!$row) {
            return response()->json(['message' => 'Transaksi barang keluar tidak ditemukan.'], 404);
        }

        return response()->json([
            'data' => $this->formatOutbound($row),
            'meta' => $this->meta(),
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $idempotencyKey = trim((string) $request->header('Idempotency-Key', ''));
        if ($idempotencyKey !== '' && strlen($idempotencyKey) <= 128) {
            $existing = DB::table('idempotency_keys')
                ->where('idempotency_key', $idempotencyKey)
                ->where('endpoint', 'POST:/api/v1/outbound')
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
            if ((int) $item->stock < $qty) {
                return [
                    'error' => "Stok \"{$item->name}\" tidak mencukupi (tersedia: {$item->stock} {$item->unit}, diminta: {$qty} {$item->unit}).",
                    'status' => 409,
                ];
            }

            $referenceCode = $this->generateReferenceCode($validated['transaction_date']);

            $id = DB::table('outbound_transactions')->insertGetId([
                'reference_code' => $referenceCode,
                'transaction_date' => $validated['transaction_date'],
                'item_id' => (int) $item->id,
                'qty' => $qty,
                'destination' => trim($validated['destination']),
                'document_number' => isset($validated['document_number']) && trim((string) $validated['document_number']) !== ''
                    ? trim((string) $validated['document_number'])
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
                    'stock' => (int) $item->stock - $qty,
                    'updated_at' => now(),
                ]);

            $row = $this->baseQuery()->where('outbound_transactions.id', $id)->first();
            $payload = [
                'message' => "Transaksi barang keluar {$referenceCode} berhasil disimpan. Stok berkurang {$qty} {$item->unit}.",
                'data' => $this->formatOutbound($row),
                'meta' => $this->meta(),
            ];

            if ($idempotencyKey !== '' && strlen($idempotencyKey) <= 128) {
                DB::table('idempotency_keys')->insertOrIgnore([
                    'idempotency_key' => $idempotencyKey,
                    'endpoint' => 'POST:/api/v1/outbound',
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
            $tx = DB::table('outbound_transactions')
                ->where('id', $id)
                ->lockForUpdate()
                ->first();

            if (!$tx) {
                return ['error' => 'Transaksi barang keluar tidak ditemukan.', 'status' => 404];
            }

            if (strtoupper((string) ($tx->status ?? 'ACTIVE')) === 'CANCELLED') {
                return ['error' => 'Transaksi yang sudah dibatalkan tidak dapat diedit.', 'status' => 409];
            }

            $oldItemId = (int) $tx->item_id;
            $newItemId = (int) $validated['item_id'];
            $oldQty = (int) $tx->qty;
            $newQty = (int) $validated['qty'];

            if ($oldItemId === $newItemId) {
                $item = DB::table('items')
                    ->where('id', $oldItemId)
                    ->lockForUpdate()
                    ->first();

                if (!$item) {
                    return ['error' => 'Barang elektronik tidak ditemukan.', 'status' => 404];
                }

                // Kembalikan qty lama terlebih dahulu secara kalkulasi, lalu kurangi qty baru.
                $available = (int) $item->stock + $oldQty;
                if ($newQty > $available) {
                    return [
                        'error' => "Stok \"{$item->name}\" tidak mencukupi untuk perubahan jumlah (maksimal tersedia: {$available} {$item->unit}, diminta: {$newQty} {$item->unit}).",
                        'status' => 409,
                    ];
                }

                DB::table('items')
                    ->where('id', $oldItemId)
                    ->update([
                        'stock' => $available - $newQty,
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

                if ((int) $newItem->stock < $newQty) {
                    return [
                        'error' => "Stok barang baru \"{$newItem->name}\" tidak mencukupi (tersedia: {$newItem->stock} {$newItem->unit}, diminta: {$newQty} {$newItem->unit}).",
                        'status' => 409,
                    ];
                }

                DB::table('items')
                    ->where('id', $oldItemId)
                    ->update([
                        'stock' => (int) $oldItem->stock + $oldQty,
                        'updated_at' => now(),
                    ]);

                DB::table('items')
                    ->where('id', $newItemId)
                    ->update([
                        'stock' => (int) $newItem->stock - $newQty,
                        'updated_at' => now(),
                    ]);
            }

            DB::table('outbound_transactions')
                ->where('id', $id)
                ->update([
                    'transaction_date' => $validated['transaction_date'],
                    'item_id' => $newItemId,
                    'qty' => $newQty,
                    'destination' => trim($validated['destination']),
                    'document_number' => isset($validated['document_number']) && trim((string) $validated['document_number']) !== ''
                        ? trim((string) $validated['document_number'])
                        : null,
                    'updated_at' => now(),
                ]);

            $row = $this->baseQuery()->where('outbound_transactions.id', $id)->first();
            return [
                'payload' => [
                    'message' => "Transaksi {$tx->reference_code} berhasil diperbarui dan stok telah disesuaikan.",
                    'data' => $this->formatOutbound($row),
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
            $tx = DB::table('outbound_transactions')
                ->where('id', $id)
                ->lockForUpdate()
                ->first();

            if (!$tx) {
                return ['error' => 'Transaksi barang keluar tidak ditemukan.', 'status' => 404];
            }

            if (strtoupper((string) ($tx->status ?? 'ACTIVE')) === 'CANCELLED') {
                return ['error' => "Transaksi {$tx->reference_code} sudah dibatalkan sebelumnya.", 'status' => 409];
            }

            $item = DB::table('items')
                ->where('id', (int) $tx->item_id)
                ->lockForUpdate()
                ->first();

            if (!$item) {
                return ['error' => 'Barang terkait transaksi tidak ditemukan.', 'status' => 404];
            }

            DB::table('items')
                ->where('id', (int) $item->id)
                ->update([
                    'stock' => (int) $item->stock + (int) $tx->qty,
                    'updated_at' => now(),
                ]);

            DB::table('outbound_transactions')
                ->where('id', $id)
                ->update([
                    'status' => 'CANCELLED',
                    'cancelled_at' => now(),
                    'cancelled_by' => $actorId,
                    'cancelled_by_name' => $actorName,
                    'updated_at' => now(),
                ]);

            $row = $this->baseQuery()->where('outbound_transactions.id', $id)->first();
            return [
                'payload' => [
                    'message' => "Transaksi {$tx->reference_code} berhasil dibatalkan. Stok dikembalikan {$tx->qty} {$item->unit}.",
                    'data' => $this->formatOutbound($row),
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
        return DB::table('outbound_transactions')
            ->join('items', 'items.id', '=', 'outbound_transactions.item_id')
            ->select([
                'outbound_transactions.*',
                'items.sku as item_sku',
                'items.name as item_name',
                'items.unit as item_unit',
                'items.stock as item_stock',
            ]);
    }

    protected function formatOutbound(object $row): array
    {
        $txDate = $row->transaction_date
            ?: ($row->created_at ? substr((string) $row->created_at, 0, 10) : null);
        $rawStatus = strtoupper((string) ($row->status ?? 'ACTIVE'));

        return [
            'id' => (int) $row->id,
            'reference_code' => $row->reference_code,
            'transaction_date' => $txDate,
            'item_id' => (int) $row->item_id,
            'item_sku' => $row->item_sku,
            'item_name' => $row->item_name,
            'item_unit' => $row->item_unit ?: 'Unit',
            'item_stock' => (int) $row->item_stock,
            'qty' => (int) $row->qty,
            'destination' => $row->destination,
            'document_number' => $row->document_number,
            'actor_id' => $row->actor_id !== null ? (int) $row->actor_id : null,
            'actor_name' => $row->actor_name ?: ($row->actor_id ? "Petugas #{$row->actor_id}" : '-'),
            'status' => $rawStatus === 'CANCELLED' ? 'CANCELLED' : 'ACTIVE',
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
        $prefix = "BK-{$compactDate}-";

        $lastRef = DB::table('outbound_transactions')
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
        } while (DB::table('outbound_transactions')->where('reference_code', $candidate)->exists());

        return $candidate;
    }

    protected function rules(): array
    {
        return [
            'transaction_date' => ['required', 'date_format:Y-m-d'],
            'destination' => ['required', 'string', 'max:255'],
            'item_id' => ['required', 'integer', Rule::exists('items', 'id')],
            'qty' => ['required', 'integer', 'min:1'],
            'document_number' => ['nullable', 'string', 'max:255'],
        ];
    }

    protected function messages(): array
    {
        return [
            'transaction_date.required' => 'Tanggal keluar wajib diisi.',
            'transaction_date.date_format' => 'Format tanggal keluar harus YYYY-MM-DD.',
            'destination.required' => 'Tujuan pengiriman / penerima wajib diisi.',
            'destination.max' => 'Tujuan pengiriman maksimal 255 karakter.',
            'item_id.required' => 'Barang elektronik wajib dipilih.',
            'item_id.exists' => 'Barang elektronik yang dipilih tidak ditemukan.',
            'qty.required' => 'Jumlah keluar wajib diisi.',
            'qty.integer' => 'Jumlah keluar harus berupa bilangan bulat.',
            'qty.min' => 'Jumlah keluar harus lebih dari 0.',
            'document_number.max' => 'Nomor dokumen / keterangan maksimal 255 karakter.',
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
