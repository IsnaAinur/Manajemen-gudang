<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;

class DashboardController extends Controller
{
    public function summary(): JsonResponse
    {
        $weeks = DB::table('dashboard_weekly_metrics')
            ->orderBy('week_key')
            ->limit(4)
            ->get()
            ->map(fn ($w) => [
                'week_key' => $w->week_key,
                'label' => $w->week_label,
                'inbound' => (int) $w->inbound_qty,
                'outbound' => (int) $w->outbound_qty,
            ]);

        $inboundMonthQty = (int) $weeks->sum('inbound');
        $outboundMonthQty = (int) $weeks->sum('outbound');

        $alerts = $this->getOpenAlerts();

        $activities = DB::table('audit_logs')
            ->orderByDesc('id')
            ->limit(5)
            ->get()
            ->map(function ($row) {
                $payload = json_decode((string) $row->payload, true) ?: [];
                return [
                    'id' => $row->id,
                    'correlation_id' => $row->correlation_id,
                    'event_type' => $row->event_name,
                    'tx_number' => $payload['tx_number'] ?? '-',
                    'item_sku' => $payload['item_sku'] ?? '-',
                    'item_name' => $payload['item_name'] ?? '-',
                    'qty_delta' => $payload['qty_delta'] ?? '-',
                    'counterparty' => $payload['counterparty'] ?? '-',
                    'actor_name' => $payload['actor_name'] ?? '-',
                    'occurred_at' => $payload['occurred_at'] ?? optional($row->created_at)->toIso8601String(),
                ];
            });

        return response()->json([
            'kpis' => [
                'total_sku' => 142,
                'total_categories' => 8,
                'inbound_month_qty' => $inboundMonthQty > 0 ? $inboundMonthQty : 340,
                'outbound_month_qty' => $outboundMonthQty > 0 ? $outboundMonthQty : 185,
                'low_stock_count' => count($alerts),
            ],
            'chart' => $weeks,
            'activities' => $activities,
            'alerts' => $alerts,
            'meta' => [
                'served_by' => env('APP_NODE_NAME', 'worker-node-1'),
                'correlation_id' => app()->bound('correlation_id') ? app('correlation_id') : null,
                'source' => 'db_worker',
            ],
        ]);
    }

    public function activeAlerts(): JsonResponse
    {
        $alerts = $this->getOpenAlerts();

        return response()->json([
            'count' => count($alerts),
            'items' => $alerts,
        ]);
    }

    private function getOpenAlerts(): array
    {
        $skuNames = [
            'ELK-002' => 'Keyboard Mech Keychron K2 V2',
            'ELK-003' => 'Monitor LG UltraGear 27GN800',
            'ELK-006' => 'Printer Epson EcoTank L3210',
        ];

        return DB::table('stock_alerts')
            ->where('status', 'open')
            ->orderBy('current_stock')
            ->get()
            ->map(fn ($a) => [
                'item_id' => $a->item_id,
                'sku' => $a->sku,
                'name' => $skuNames[$a->sku] ?? $a->sku,
                'current_stock' => (int) $a->current_stock,
                'min_stock' => (int) $a->min_stock,
                'severity' => $a->sku === 'ELK-006' ? 'ORDER ULANG' : 'MENIPIS!',
            ])
            ->all();
    }
}
