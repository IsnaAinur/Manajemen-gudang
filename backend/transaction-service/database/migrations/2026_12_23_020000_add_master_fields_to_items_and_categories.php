<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('categories', function (Blueprint $table) {
            if (!Schema::hasColumn('categories', 'description')) {
                $table->string('description', 255)->nullable()->after('code');
            }
        });

        Schema::table('items', function (Blueprint $table) {
            if (!Schema::hasColumn('items', 'spec_note')) {
                $table->string('spec_note', 255)->nullable()->after('name');
            }
            if (!Schema::hasColumn('items', 'unit')) {
                $table->string('unit', 30)->default('Unit')->after('category_id');
            }
            if (!Schema::hasColumn('items', 'purchase_price')) {
                $table->unsignedBigInteger('purchase_price')->default(0)->after('min_stock');
            }
            if (!Schema::hasColumn('items', 'selling_price')) {
                $table->unsignedBigInteger('selling_price')->default(0)->after('purchase_price');
            }
        });
    }

    public function down(): void
    {
        Schema::table('items', function (Blueprint $table) {
            $cols = array_filter(['spec_note', 'unit', 'purchase_price', 'selling_price'], fn ($c) => Schema::hasColumn('items', $c));
            if ($cols) {
                $table->dropColumn($cols);
            }
        });

        Schema::table('categories', function (Blueprint $table) {
            if (Schema::hasColumn('categories', 'description')) {
                $table->dropColumn('description');
            }
        });
    }
};
