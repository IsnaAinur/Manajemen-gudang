<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;

class ReportController extends Controller
{
    private const SKU_NAMES = [
        'ELK-001' => 'SSD NVMe Samsung 980 Pro 1TB',
        'ELK-002' => 'Keyboard Mech Keychron K2 V2',
        'ELK-003' => 'Monitor LG UltraGear 27GN800',
        'ELK-004' => 'RAM Corsair Vengeance 16GB DDR4',
        'ELK-005' => 'Mouse Logitech G502 HERO',
        'ELK-006' => 'Printer Epson EcoTank L3210',
    ];

    public function transactions(Request $request): JsonResponse
    {
        $filters = $this->extractTransactionFilters($request);
        $rows = $this->queryTransactions($filters);

        return response()->json([
            'data' => $rows,
            'summary' => [
                'total' => count($rows),
                'inbound_count' => collect($rows)->where('event_category', 'INBOUND')->count(),
                'outbound_count' => collect($rows)->where('event_category', 'OUTBOUND')->count(),
                'cancel_count' => collect($rows)->where('event_category', 'CANCEL')->count(),
            ],
            'filters' => $filters,
            'meta' => $this->meta(),
        ]);
    }

    public function weekly(): JsonResponse
    {
        $rows = $this->queryWeekly();
        $totalInbound = (int) collect($rows)->sum('inbound');
        $totalOutbound = (int) collect($rows)->sum('outbound');

        return response()->json([
            'data' => $rows,
            'summary' => [
                'week_count' => count($rows),
                'total_inbound' => $totalInbound,
                'total_outbound' => $totalOutbound,
                'net_total' => $totalInbound - $totalOutbound,
            ],
            'meta' => $this->meta(),
        ]);
    }

    public function alerts(): JsonResponse
    {
        $rows = $this->queryAlerts();

        return response()->json([
            'data' => $rows,
            'summary' => [
                'total' => count($rows),
                'open_count' => collect($rows)->where('status', 'open')->count(),
                'resolved_count' => collect($rows)->where('status', 'resolved')->count(),
            ],
            'meta' => $this->meta(),
        ]);
    }

    public function exportCsv(Request $request): Response
    {
        $reportType = strtolower(trim((string) $request->query('report_type', 'transactions')));
        $timestamp = now()->format('Ymd_His');

        if ($reportType === 'weekly') {
            $rows = $this->queryWeekly();
            $filename = "laporan_mingguan_{$timestamp}.csv";
            $headers = ['Periode', 'Label', 'Barang Masuk (Unit)', 'Barang Keluar (Unit)', 'Selisih Bersih'];
            $data = array_map(fn ($r) => [
                $r['week_key'],
                $r['label'],
                $r['inbound'],
                $r['outbound'],
                $r['net'],
            ], $rows);
        } elseif ($reportType === 'alerts') {
            $rows = $this->queryAlerts();
            $filename = "laporan_stok_kritis_{$timestamp}.csv";
            $headers = ['Kode SKU', 'Nama Barang', 'Stok Saat Ini', 'Stok Minimum', 'Selisih', 'Tingkat', 'Status'];
            $data = array_map(fn ($r) => [
                $r['sku'],
                $r['name'],
                $r['current_stock'],
                $r['min_stock'],
                $r['deficit'],
                $r['severity'],
                strtoupper($r['status']),
            ], $rows);
        } else {
            $filters = $this->extractTransactionFilters($request);
            $rows = $this->queryTransactions($filters);
            $filename = "laporan_transaksi_{$timestamp}.csv";
            $headers = ['Waktu', 'Jenis', 'No. Transaksi', 'Kode SKU', 'Nama Barang', 'Mutasi', 'Pihak Terkait', 'Petugas', 'Correlation ID'];
            $data = array_map(fn ($r) => [
                $r['occurred_at'],
                $r['event_label'],
                $r['tx_number'],
                $r['item_sku'],
                $r['item_name'],
                $r['qty_delta'],
                $r['counterparty'],
                $r['actor_name'],
                $r['correlation_id'],
            ], $rows);
        }

        $stream = fopen('php://temp', 'r+');
        // UTF-8 BOM agar Microsoft Excel membaca karakter Indonesia dengan benar.
        fwrite($stream, "\xEF\xBB\xBF");
        fputcsv($stream, $headers);
        foreach ($data as $line) {
            fputcsv($stream, array_map([$this, 'csvSafe'], $line));
        }
        rewind($stream);
        $csv = (string) stream_get_contents($stream);
        fclose($stream);

        return response($csv, 200, [
            'Content-Type' => 'text/csv; charset=UTF-8',
            'Content-Disposition' => "attachment; filename=\"{$filename}\"",
        ]);
    }

    private function extractTransactionFilters(Request $request): array
    {
        return [
            'type' => strtoupper(trim((string) $request->query('type', 'ALL'))),
            'search' => trim((string) $request->query('search', '')),
            'from' => trim((string) $request->query('from', '')),
            'to' => trim((string) $request->query('to', '')),
        ];
    }

    private function queryTransactions(array $filters): array
    {
        $query = DB::table('audit_logs');

        if ($filters['type'] === 'INBOUND') {
            $query->whereRaw("UPPER(event_name) LIKE '%INBOUND%' AND UPPER(event_name) NOT LIKE '%CANCEL%'");
        } elseif ($filters['type'] === 'OUTBOUND') {
            $query->whereRaw("UPPER(event_name) LIKE '%OUTBOUND%' AND UPPER(event_name) NOT LIKE '%CANCEL%'");
        } elseif ($filters['type'] === 'CANCEL') {
            $query->whereRaw("UPPER(event_name) LIKE '%CANCEL%'");
        }

        if ($filters['from'] !== '') {
            $query->whereDate('created_at', '>=', $filters['from']);
        }

        if ($filters['to'] !== '') {
            $query->whereDate('created_at', '<=', $filters['to']);
        }

        if ($filters['search'] !== '') {
            $like = "%{$filters['search']}%";
            $query->where(function ($q) use ($like) {
                $q->where('correlation_id', 'like', $like)
                    ->orWhere('event_name', 'like', $like)
                    ->orWhere('service_name', 'like', $like)
                    ->orWhere('payload', 'like', $like);
            });
        }

        return $query
            ->orderByDesc('id')
            ->limit(500)
            ->get()
            ->map(function ($row) {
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
                    'event_type' => $eventName,
                    'event_category' => $category,
                    'event_label' => $label,
                    'tx_number' => $payload['tx_number'] ?? '-',
                    'item_sku' => $payload['item_sku'] ?? '-',
                    'item_name' => $payload['item_name'] ?? '-',
                    'qty_delta' => $payload['qty_delta'] ?? '-',
                    'counterparty' => $payload['counterparty'] ?? '-',
                    'actor_name' => $payload['actor_name'] ?? '-',
                    'occurred_at' => $payload['occurred_at'] ?? optional($row->created_at)->toIso8601String(),
                    'created_at' => $row->created_at,
                ];
            })
            ->values()
            ->all();
    }

    private function queryWeekly(): array
    {
        return DB::table('dashboard_weekly_metrics')
            ->orderBy('week_key')
            ->get()
            ->map(function ($w) {
                $in = (int) $w->inbound_qty;
                $out = (int) $w->outbound_qty;
                return [
                    'week_key' => $w->week_key,
                    'label' => $w->week_label,
                    'inbound' => $in,
                    'outbound' => $out,
                    'net' => $in - $out,
                ];
            })
            ->values()
            ->all();
    }

    private function queryAlerts(): array
    {
        return DB::table('stock_alerts')
            ->orderByRaw("CASE WHEN status = 'open' THEN 0 ELSE 1 END")
            ->orderBy('current_stock')
            ->get()
            ->map(function ($a) {
                $current = (int) $a->current_stock;
                $min = (int) $a->min_stock;
                if ($current === 0) {
                    $severity = 'HABIS';
                } elseif ($min > 0 && $current <= (int) floor($min * 0.5)) {
                    $severity = 'MENIPIS!';
                } else {
                    $severity = 'ORDER ULANG';
                }

                return [
                    'item_id' => (int) $a->item_id,
                    'sku' => $a->sku,
                    'name' => self::SKU_NAMES[$a->sku] ?? $a->sku,
                    'current_stock' => $current,
                    'min_stock' => $min,
                    'deficit' => max(0, $min - $current),
                    'severity' => $severity,
                    'status' => $a->status,
                    'updated_at' => $a->updated_at,
                ];
            })
            ->values()
            ->all();
    }

    private function csvSafe($value): string
    {
        $str = (string) $value;
        if ($str !== '' && in_array($str[0], ['=', '@', "\t", "\r"], true)) {
            return "'" . $str;
        }
        return $str;
    }

    private function meta(): array
    {
        return [
            'served_by' => env('APP_NODE_NAME', 'worker-node-1'),
            'correlation_id' => app()->bound('correlation_id') ? app('correlation_id') : null,
            'source' => 'db_worker',
            'generated_at' => now()->toIso8601String(),
        ];
    }
}
