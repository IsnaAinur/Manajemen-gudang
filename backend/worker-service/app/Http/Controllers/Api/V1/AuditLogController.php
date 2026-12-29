<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class AuditLogController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $type = strtoupper(trim((string) $request->query('type', 'ALL')));
        $search = trim((string) $request->query('search', ''));
        $from = trim((string) $request->query('from', ''));
        $to = trim((string) $request->query('to', ''));
        $perPage = min(max((int) $request->query('per_page', 15), 1), 100);
        $page = max((int) $request->query('page', 1), 1);

        $baseQuery = DB::table('audit_logs');

        // Ringkasan dari seluruh audit log (immutable read-only)
        $summaryRow = DB::table('audit_logs')
            ->selectRaw('COUNT(*) as total')
            ->selectRaw("SUM(CASE WHEN UPPER(event_name) LIKE '%INBOUND%' AND UPPER(event_name) NOT LIKE '%CANCEL%' THEN 1 ELSE 0 END) as inbound_count")
            ->selectRaw("SUM(CASE WHEN UPPER(event_name) LIKE '%OUTBOUND%' AND UPPER(event_name) NOT LIKE '%CANCEL%' THEN 1 ELSE 0 END) as outbound_count")
            ->selectRaw("SUM(CASE WHEN UPPER(event_name) LIKE '%CANCEL%' THEN 1 ELSE 0 END) as cancel_count")
            ->first();

        if ($type === 'INBOUND') {
            $baseQuery->whereRaw("UPPER(event_name) LIKE '%INBOUND%' AND UPPER(event_name) NOT LIKE '%CANCEL%'");
        } elseif ($type === 'OUTBOUND') {
            $baseQuery->whereRaw("UPPER(event_name) LIKE '%OUTBOUND%' AND UPPER(event_name) NOT LIKE '%CANCEL%'");
        } elseif ($type === 'CANCEL') {
            $baseQuery->whereRaw("UPPER(event_name) LIKE '%CANCEL%'");
        }

        if ($from !== '') {
            $baseQuery->whereDate('created_at', '>=', $from);
        }

        if ($to !== '') {
            $baseQuery->whereDate('created_at', '<=', $to);
        }

        if ($search !== '') {
            $like = "%{$search}%";
            $baseQuery->where(function ($q) use ($like) {
                $q->where('correlation_id', 'like', $like)
                    ->orWhere('event_name', 'like', $like)
                    ->orWhere('service_name', 'like', $like)
                    ->orWhere('payload', 'like', $like);
            });
        }

        $paginator = $baseQuery
            ->orderByDesc('id')
            ->paginate($perPage, ['*'], 'page', $page);

        $rows = collect($paginator->items())->map(function ($row) {
            $payload = json_decode((string) $row->payload, true) ?: [];
            $eventName = strtoupper((string) $row->event_name);

            if (str_contains($eventName, 'CANCEL')) {
                $category = 'CANCEL';
                $label = 'BATAL';
            } elseif (str_contains($eventName, 'INBOUND')) {
                $category = 'INBOUND';
                $label = 'MASUK';
            } elseif (str_contains($eventName, 'OUTBOUND')) {
                $category = 'OUTBOUND';
                $label = 'KELUAR';
            } else {
                $category = 'OTHER';
                $label = $eventName;
            }

            return [
                'id' => (int) $row->id,
                'correlation_id' => $row->correlation_id,
                'service_name' => $row->service_name,
                'event_type' => $eventName,
                'event_category' => $category,
                'event_label' => $label,
                'tx_number' => $payload['tx_number'] ?? '-',
                'item_sku' => $payload['item_sku'] ?? '-',
                'item_name' => $payload['item_name'] ?? '-',
                'qty_delta' => $payload['qty_delta'] ?? '-',
                'counterparty' => $payload['counterparty'] ?? '-',
                'actor_id' => $row->actor_id !== null ? (int) $row->actor_id : null,
                'actor_name' => $payload['actor_name'] ?? '-',
                'occurred_at' => $payload['occurred_at'] ?? optional($row->created_at)->toIso8601String(),
                'created_at' => $row->created_at,
            ];
        })->values();

        return response()->json([
            'data' => $rows,
            'summary' => [
                'total' => (int) ($summaryRow->total ?? 0),
                'inbound_count' => (int) ($summaryRow->inbound_count ?? 0),
                'outbound_count' => (int) ($summaryRow->outbound_count ?? 0),
                'cancel_count' => (int) ($summaryRow->cancel_count ?? 0),
            ],
            'pagination' => [
                'current_page' => $paginator->currentPage(),
                'last_page' => $paginator->lastPage(),
                'per_page' => $paginator->perPage(),
                'total' => $paginator->total(),
                'from' => $paginator->firstItem() ?? 0,
                'to' => $paginator->lastItem() ?? 0,
            ],
            'meta' => [
                'served_by' => env('APP_NODE_NAME', 'worker-node-1'),
                'correlation_id' => app()->bound('correlation_id') ? app('correlation_id') : null,
                'source' => 'db_worker',
                'read_only' => true,
            ],
        ]);
    }
}
