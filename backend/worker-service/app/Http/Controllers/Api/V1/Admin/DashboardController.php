<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Api\V1\DashboardController as BaseDashboardController;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class DashboardController extends BaseDashboardController
{
    public function index(Request $request): JsonResponse
    {
        $response = $this->summary();
        $data = $response->getData(true);
        $data['viewer'] = $request->attributes->get('auth_user');
        $data['scope'] = 'ADMIN_DASHBOARD';

        return response()->json($data, $response->getStatusCode());
    }
}
