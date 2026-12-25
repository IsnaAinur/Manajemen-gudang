<?php

namespace Database\Seeders;

use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;

class DatabaseSeeder extends Seeder
{
    public function run(): void
    {
        $categories = [
            ['code' => 'KOMP', 'name' => 'Komponen Komputer', 'description' => 'Motherboard, Processor, RAM, SSD, VGA, PSU'],
            ['code' => 'MNTR', 'name' => 'Monitor & Display', 'description' => 'Monitor Gaming, Office, Curved Display'],
            ['code' => 'KBDM', 'name' => 'Keyboard & Mouse', 'description' => 'Mechanical, Membrane, Wireless, Gaming Mouse'],
            ['code' => 'KBLA', 'name' => 'Kabel & Adapter', 'description' => 'HDMI 2.1, DisplayPort, LAN UTP, Type-C'],
            ['code' => 'PRNT', 'name' => 'Printer & Tinta', 'description' => 'InkTank, Laser, DotMatrix, Botol Tinta Refill'],
        ];

        $catIds = [];
        foreach ($categories as $cat) {
            DB::table('categories')->updateOrInsert(
                ['code' => $cat['code']],
                array_merge($cat, ['created_at' => now(), 'updated_at' => now()])
            );
            $catIds[$cat['code']] = DB::table('categories')->where('code', $cat['code'])->value('id');
        }

        $items = [
            [
                'sku' => 'ELK-001',
                'name' => 'SSD NVMe Samsung 980 Pro 1TB',
                'spec_note' => 'PCIe 4.0 M.2 2280',
                'category_id' => $catIds['KOMP'],
                'unit' => 'Unit',
                'stock' => 45,
                'min_stock' => 10,
                'price' => 1650000,
                'purchase_price' => 1350000,
                'selling_price' => 1650000,
            ],
            [
                'sku' => 'ELK-002',
                'name' => 'Keyboard Mech Keychron K2 V2',
                'spec_note' => 'Wireless Gateron Brown',
                'category_id' => $catIds['KBDM'],
                'unit' => 'Unit',
                'stock' => 3,
                'min_stock' => 8,
                'price' => 1350000,
                'purchase_price' => 1100000,
                'selling_price' => 1350000,
            ],
            [
                'sku' => 'ELK-003',
                'name' => 'Monitor LG UltraGear 27GN800',
                'spec_note' => '27 Inch QHD 144Hz IPS',
                'category_id' => $catIds['MNTR'],
                'unit' => 'Unit',
                'stock' => 4,
                'min_stock' => 5,
                'price' => 3950000,
                'purchase_price' => 3400000,
                'selling_price' => 3950000,
            ],
            [
                'sku' => 'ELK-004',
                'name' => 'Kabel HDMI 2.1 Ugreen 2m',
                'spec_note' => '8K 60Hz Braided Nylon',
                'category_id' => $catIds['KBLA'],
                'unit' => 'Pcs',
                'stock' => 32,
                'min_stock' => 12,
                'price' => 145000,
                'purchase_price' => 105000,
                'selling_price' => 145000,
            ],
            [
                'sku' => 'ELK-005',
                'name' => 'Mouse Logitech G502 HERO',
                'spec_note' => 'High Performance 25K DPI',
                'category_id' => $catIds['KBDM'],
                'unit' => 'Pcs',
                'stock' => 50,
                'min_stock' => 10,
                'price' => 680000,
                'purchase_price' => 520000,
                'selling_price' => 680000,
            ],
            [
                'sku' => 'ELK-006',
                'name' => 'Printer Epson EcoTank L3210',
                'spec_note' => 'Print / Scan / Copy All-in-One',
                'category_id' => $catIds['PRNT'],
                'unit' => 'Unit',
                'stock' => 5,
                'min_stock' => 6,
                'price' => 2450000,
                'purchase_price' => 2100000,
                'selling_price' => 2450000,
            ],
        ];

        foreach ($items as $item) {
            DB::table('items')->updateOrInsert(
                ['sku' => $item['sku']],
                array_merge($item, ['created_at' => now(), 'updated_at' => now()])
            );
        }

        DB::table('circuit_breakers')->updateOrInsert(
            ['service_name' => 'auth-service'],
            ['state' => 'closed', 'failure_count' => 0, 'opened_at' => null, 'updated_at' => now()]
        );
    }
}
