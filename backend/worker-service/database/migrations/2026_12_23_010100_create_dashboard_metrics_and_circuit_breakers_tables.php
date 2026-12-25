<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('dashboard_weekly_metrics', function (Blueprint $table) {
            $table->char('week_key', 8)->primary();
            $table->string('week_label', 20);
            $table->unsignedInteger('inbound_qty')->default(0);
            $table->unsignedInteger('outbound_qty')->default(0);
            $table->timestamps();
        });

        Schema::create('circuit_breakers', function (Blueprint $table) {
            $table->string('service_name', 60)->primary();
            $table->enum('state', ['CLOSED', 'OPEN', 'HALF_OPEN'])->default('CLOSED');
            $table->unsignedInteger('failure_count')->default(0);
            $table->timestamp('last_failure_at')->nullable();
            $table->timestamp('open_until')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('circuit_breakers');
        Schema::dropIfExists('dashboard_weekly_metrics');
    }
};
