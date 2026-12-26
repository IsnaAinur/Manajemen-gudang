<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('outbound_transactions', function (Blueprint $table) {
            if (!Schema::hasColumn('outbound_transactions', 'transaction_date')) {
                $table->date('transaction_date')->nullable()->after('reference_code')->index();
            }
            if (!Schema::hasColumn('outbound_transactions', 'document_number')) {
                $table->string('document_number', 255)->nullable()->after('destination');
            }
            if (!Schema::hasColumn('outbound_transactions', 'actor_name')) {
                $table->string('actor_name', 255)->nullable()->after('actor_id');
            }
            if (!Schema::hasColumn('outbound_transactions', 'cancelled_at')) {
                $table->timestamp('cancelled_at')->nullable()->after('status');
            }
            if (!Schema::hasColumn('outbound_transactions', 'cancelled_by')) {
                $table->unsignedBigInteger('cancelled_by')->nullable()->after('cancelled_at');
            }
            if (!Schema::hasColumn('outbound_transactions', 'cancelled_by_name')) {
                $table->string('cancelled_by_name', 255)->nullable()->after('cancelled_by');
            }
        });
    }

    public function down(): void
    {
        Schema::table('outbound_transactions', function (Blueprint $table) {
            $cols = array_filter([
                'transaction_date',
                'document_number',
                'actor_name',
                'cancelled_at',
                'cancelled_by',
                'cancelled_by_name',
            ], fn ($c) => Schema::hasColumn('outbound_transactions', $c));

            if ($cols) {
                $table->dropColumn($cols);
            }
        });
    }
};
