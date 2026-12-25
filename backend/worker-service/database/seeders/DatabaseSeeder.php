<?php

namespace Database\Seeders;

use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;

class DatabaseSeeder extends Seeder
{
    public function run(): void
    {
        $weeks = [
            ['week_key' => '2024-W44', 'week_label' => 'Mgg-1', 'inbound_qty' => 85, 'outbound_qty' => 48],
            ['week_key' => '2024-W45', 'week_label' => 'Mgg-2', 'inbound_qty' => 112, 'outbound_qty' => 64],
            ['week_key' => '2024-W46', 'week_label' => 'Mgg-3', 'inbound_qty' => 58, 'outbound_qty' => 92],
            ['week_key' => '2024-W47', 'week_label' => 'Mgg-4', 'inbound_qty' => 85, 'outbound_qty' => 46],
        ];

        foreach ($weeks as $week) {
            DB::table('dashboard_weekly_metrics')->updateOrInsert(
                ['week_key' => $week['week_key']],
                array_merge($week, ['created_at' => now(), 'updated_at' => now()])
            );
        }

        // Seed stock_alerts matching existing worker-service migration columns
        $alerts = [
            ['item_id' => 2, 'sku' => 'ELK-002', 'current_stock' => 3, 'min_stock' => 8, 'status' => 'open'],
            ['item_id' => 3, 'sku' => 'ELK-003', 'current_stock' => 4, 'min_stock' => 5, 'status' => 'open'],
            ['item_id' => 4, 'sku' => 'ELK-006', 'current_stock' => 5, 'min_stock' => 6, 'status' => 'open'],
        ];

        foreach ($alerts as $alert) {
            DB::table('stock_alerts')->updateOrInsert(
                ['item_id' => $alert['item_id']],
                array_merge($alert, ['created_at' => now(), 'updated_at' => now()])
            );
        }

        // Seed recent audit_logs matching existing worker-service migration columns
        if (DB::table('audit_logs')->count() === 0) {
            DB::table('audit_logs')->insert([
                [
                    'correlation_id' => 'cid-seed-001',
                    'service_name' => 'transaction-service',
                    'event_name' => 'INBOUND',
                    'actor_id' => 2,
                    'payload' => json_encode([
                        'tx_number' => 'IN-20241124-001',
                        'item_sku' => 'ELK-001',
                        'item_name' => 'SSD NVMe Samsung 980 Pro 1TB',
                        'qty_delta' => '+25 Unit',
                        'counterparty' => 'PT. Trikomsel Nusantara',
                        'actor_name' => 'Ahmad Fauzi',
                        'occurred_at' => '24 Nov 10:15 WIB',
                    ]),
                    'created_at' => now()->subMinutes(15),
                    'updated_at' => now()->subMinutes(15),
                ],
                [
                    'correlation_id' => 'cid-seed-002',
                    'service_name' => 'transaction-service',
                    'event_name' => 'OUTBOUND',
                    'actor_id' => 2,
                    'payload' => json_encode([
                        'tx_number' => 'OUT-20241124-001',
                        'item_sku' => 'ELK-003',
                        'item_name' => 'Monitor LG UltraGear 27GN800',
                        'qty_delta' => '-2 Unit',
                        'counterparty' => 'Toko Cabang Mall Ambassador',
                        'actor_name' => 'Ahmad Fauzi',
                        'occurred_at' => '24 Nov 09:30 WIB',
                    ]),
                    'created_at' => now()->subMinutes(60),
                    'updated_at' => now()->subMinutes(60),
                ],
                [
                    'correlation_id' => 'cid-seed-003',
                    'service_name' => 'transaction-service',
                    'event_name' => 'INBOUND',
                    'actor_id' => 2,
                    'payload' => json_encode([
                        'tx_number' => 'IN-20241123-002',
                        'item_sku' => 'ELK-005',
                        'item_name' => 'Mouse Logitech G502 HERO',
                        'qty_delta' => '+50 Pcs',
                        'counterparty' => 'PT. Harrisma Buana Jaya',
                        'actor_name' => 'Ahmad Fauzi',
                        'occurred_at' => '23 Nov 16:20 WIB',
                    ]),
                    'created_at' => now()->subHours(18),
                    'updated_at' => now()->subHours(18),
                ],
                [
                    'correlation_id' => 'cid-seed-004',
                    'service_name' => 'transaction-service',
                    'event_name' => 'OUTBOUND',
                    'actor_id' => 2,
                    'payload' => json_encode([
                        'tx_number' => 'OUT-20241123-002',
                        'item_sku' => 'ELK-001',
                        'item_name' => 'SSD NVMe Samsung 980 Pro 1TB',
                        'qty_delta' => '-5 Unit',
                        'counterparty' => 'Divisi IT Internal Holding',
                        'actor_name' => 'Ahmad Fauzi',
                        'occurred_at' => '23 Nov 14:05 WIB',
                    ]),
                    'created_at' => now()->subHours(20),
                    'updated_at' => now()->subHours(20),
                ],
            ]);
        }

        DB::table('circuit_breakers')->updateOrInsert(
            ['service_name' => 'auth-service'],
            ['state' => 'CLOSED', 'failure_count' => 0, 'updated_at' => now()]
        );
    }
}
