<?php

namespace Database\Seeders;

use App\Models\User;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Hash;

class DatabaseSeeder extends Seeder
{
    public function run(): void
    {
        $users = [
            [
                'nip' => 'ADM-2024-001',
                'name' => 'Budi Santoso',
                'email' => 'budi.admin@electrostock.id',
                'password' => Hash::make('password123'),
                'role' => 'ADMIN',
                'status' => 'ACTIVE',
            ],
            [
                'nip' => 'GW-2024-004',
                'name' => 'Ahmad Fauzi',
                'email' => 'ahmad.fauzi@electrostock.id',
                'password' => Hash::make('password123'),
                'role' => 'PETUGAS',
                'status' => 'ACTIVE',
            ],
            [
                'nip' => 'GW-2024-007',
                'name' => 'Siti Rahmawati',
                'email' => 'siti.rahma@electrostock.id',
                'password' => Hash::make('password123'),
                'role' => 'PETUGAS',
                'status' => 'INACTIVE',
            ],
        ];

        foreach ($users as $data) {
            User::updateOrCreate(
                ['email' => $data['email']],
                $data
            );
        }
    }
}
