<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void
    {
        Schema::create('circuit_breakers', function (Blueprint $table) {
            $table->id();
            $table->string('service_name', 100)->unique();
            $table->string('state', 20)->default('closed'); // closed | open | half_open
            $table->unsignedInteger('failure_count')->default(0);
            $table->timestamp('opened_at')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('circuit_breakers');
    }
};
