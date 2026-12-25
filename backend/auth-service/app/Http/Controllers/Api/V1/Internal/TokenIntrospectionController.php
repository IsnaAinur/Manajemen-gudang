<?php

namespace App\Http\Controllers\Api\V1\Internal;

use App\Http\Controllers\Controller;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class TokenIntrospectionController extends Controller
{
    public function __invoke(Request $request): JsonResponse
    {
        $expectedKey = (string) env('INTERNAL_SERVICE_KEY', '');
        $providedKey = (string) $request->header('X-Internal-Key', '');

        if ($expectedKey === '' || !hash_equals($expectedKey, $providedKey)) {
            return response()->json(['message' => 'Unauthorized internal service key.'], 401);
        }

        $rawToken = (string) ($request->input('token') ?: $request->bearerToken());
        $parts = explode('|', $rawToken, 2);
        if (count($parts) !== 2) {
            return response()->json(['active' => false], 200);
        }

        [$tokenId, $plainText] = $parts;
        $record = DB::table('personal_access_tokens')
            ->where('id', (int) $tokenId)
            ->where('token', hash('sha256', $plainText))
            ->first();

        if (!$record) {
            return response()->json(['active' => false], 200);
        }

        if ($record->expires_at && now()->greaterThan($record->expires_at)) {
            DB::table('personal_access_tokens')->where('id', $record->id)->delete();
            return response()->json(['active' => false], 200);
        }

        $user = User::find($record->tokenable_id);
        if (!$user || !$user->isActive()) {
            return response()->json(['active' => false], 200);
        }

        return response()->json([
            'active' => true,
            'user_id' => $user->id,
            'nip' => $user->nip,
            'name' => $user->name,
            'email' => $user->email,
            'role' => $user->role,
            'status' => $user->status,
        ]);
    }
}
