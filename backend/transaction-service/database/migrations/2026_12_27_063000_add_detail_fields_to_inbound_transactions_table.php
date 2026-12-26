<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('inbound_transactions', function (Blueprint $table) {
            if (!Schema::hasColumn('inbound_transactions', 'transaction_date')) {
                $table->date('transaction_date')->nullable()->after('reference_code')->index();
            }
            if (!Schema::hasColumn('inbound_transactions', 'unit_price')) {
                $table->unsignedBigInteger('unit_price')->default(0)->after('qty');
            }
            if (!Schema::hasColumn('inbound_transactions', 'total_price')) {
                $table->unsignedBigInteger('total_price')->default(0)->after('unit_price');
            }
            if (!Schema::hasColumn('inbound_transactions', 'note')) {
                $table->string('note', 255)->nullable()->after('total_price');
            }
            if (!Schema::hasColumn('inbound_transactions', 'actor_name')) {
                $table->string('actor_name', 255)->nullable()->after('actor_id');
            }
            if (!Schema::hasColumn('inbound_transactions', 'status')) {
                $table->enum('status', ['ACTIVE', 'CANCELLED'])->default('ACTIVE')->after('actor_name')->index();
            }
            if (!Schema::hasColumn('inbound_transactions', 'cancelled_at')) {
                $table->timestamp('cancelled_at')->nullable()->after('status');
            }
            if (!Schema::hasColumn('inbound_transactions', 'cancelled_by')) {
                $table->unsignedBigInteger('cancelled_by')->nullable()->after('cancelled_at');
            }
            if (!Schema::hasColumn('inbound_transactions', 'cancelled_by_name')) {
                $table->string('cancelled_by_name', 255)->nullable()->after('cancelled_by');
            }
        });
    }

    public function down(): void
    {
        Schema::table('inbound_transactions', function (Blueprint $table) {
            $cols = array_filter([
                'transaction_date',
                'unit_price',
                'total_price',
                'note',
                'actor_name',
                'status',
                'cancelled_at',
                'cancelled_by',
                'cancelled_by_name',
            ], fn ($c) => Schema::hasColumn('inbound_transactions', $c));

            if ($cols) {
                $table->dropColumn($cols);
            }
        });
    }
};
