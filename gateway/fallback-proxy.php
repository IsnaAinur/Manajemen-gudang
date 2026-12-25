<?php
declare(strict_types=1);

$uri = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH) ?? '/';
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$stateDir = __DIR__ . '/../logs/pids';
if (!is_dir($stateDir)) {
    mkdir($stateDir, 0777, true);
}
$stateFile = $stateDir . '/lb_state.json';

// CORS untuk Frontend terpisah (:5173 / Live Server / localhost)
$origin = $_SERVER['HTTP_ORIGIN'] ?? '*';
header("Access-Control-Allow-Origin: {$origin}");
header('Vary: Origin');
header('Access-Control-Allow-Methods: GET, POST, PUT, PATCH, DELETE, OPTIONS');
header('Access-Control-Allow-Headers: Authorization, Content-Type, Accept, Idempotency-Key, X-Correlation-ID');
header('Access-Control-Expose-Headers: X-Served-By, X-Correlation-ID, X-Idempotency-Replayed, X-Gateway');

if ($method === 'OPTIONS') {
    http_response_code(204);
    exit;
}

// Blokir rute internal dari akses publik
if (str_contains($uri, '/internal/')) {
    http_response_code(403);
    header('Content-Type: application/json');
    echo json_encode(['error' => 'Forbidden internal route']);
    exit;
}

// Gateway Health Check
if ($uri === '/api/health') {
    header('Content-Type: application/json');
    echo json_encode([
        'service' => 'api-gateway',
        'status' => 'UP',
        'engine' => 'php-fallback-proxy',
        'port' => 8080,
    ]);
    exit;
}

// Routing Table
$upstreams = match (true) {
    (bool) preg_match('#^/api/v1/(auth|users|profile|admin/session)(/.*)?$#', $uri) => ['http://127.0.0.1:8000'],
    (bool) preg_match('#^/api/v1/(items|categories|suppliers|inbound|outbound|stocks)(/.*)?$#', $uri)
        => ['http://127.0.0.1:8001', 'http://127.0.0.1:8002', 'http://127.0.0.1:8003'],
    (bool) preg_match('#^/api/v1/(dashboard|admin/dashboard|audit-logs|alerts|reports|dlq)(/.*)?$#', $uri) => ['http://127.0.0.1:8004'],
    default => [],
};

if (!$upstreams) {
    http_response_code(404);
    header('Content-Type: application/json');
    echo json_encode(['error' => 'Route not found on gateway', 'path' => $uri]);
    exit;
}

$state = is_file($stateFile) ? (json_decode((string) file_get_contents($stateFile), true) ?: []) : [];
$rr = (int) ($state['rr'] ?? 0);
$fails = $state['fails'] ?? [];
$now = time();

$corrId = $_SERVER['HTTP_X_CORRELATION_ID'] ?? ('cid-' . bin2hex(random_bytes(6)));
$reqHeaders = [
    "X-Correlation-ID: {$corrId}",
    'Accept: application/json',
];
if (!empty($_SERVER['HTTP_AUTHORIZATION'])) {
    $reqHeaders[] = 'Authorization: ' . $_SERVER['HTTP_AUTHORIZATION'];
}
if (!empty($_SERVER['CONTENT_TYPE'])) {
    $reqHeaders[] = 'Content-Type: ' . $_SERVER['CONTENT_TYPE'];
}
if (!empty($_SERVER['HTTP_IDEMPOTENCY_KEY'])) {
    $reqHeaders[] = 'Idempotency-Key: ' . $_SERVER['HTTP_IDEMPOTENCY_KEY'];
}

$body = file_get_contents('php://input');
$count = count($upstreams);
$response = false;
$httpCode = 503;
$respHeaders = [];

for ($attempt = 0; $attempt < $count; $attempt++) {
    $idx = ($rr + $attempt) % $count;
    $base = $upstreams[$idx];

    if (
        isset($fails[$base])
        && ($fails[$base]['count'] ?? 0) >= 2
        && ($now - ($fails[$base]['last'] ?? 0)) < 10
        && $attempt < $count - 1
    ) {
        continue;
    }

    $target = $base . $_SERVER['REQUEST_URI'];
    $ch = curl_init($target);
    $respHeaders = [];
    curl_setopt_array($ch, [
        CURLOPT_CUSTOMREQUEST => $method,
        CURLOPT_HTTPHEADER => $reqHeaders,
        CURLOPT_POSTFIELDS => ($body !== false && $body !== '') ? $body : null,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CONNECTTIMEOUT => 3,
        CURLOPT_TIMEOUT => 15,
        CURLOPT_HEADERFUNCTION => function ($ch, $header) use (&$respHeaders) {
            $parts = explode(':', $header, 2);
            if (count($parts) === 2) {
                $respHeaders[strtolower(trim($parts[0]))] = trim($parts[1]);
            }
            return strlen($header);
        },
    ]);

    $response = curl_exec($ch);
    $errno = curl_errno($ch);
    $httpCode = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);

    if ($errno === 0 && !in_array($httpCode, [502, 503, 504], true)) {
        unset($fails[$base]);
        $state['rr'] = ($idx + 1) % $count;
        $state['fails'] = $fails;
        file_put_contents($stateFile, json_encode($state), LOCK_EX);
        break;
    }

    $fails[$base] = [
        'count' => ((int) ($fails[$base]['count'] ?? 0)) + 1,
        'last' => $now,
    ];
    $state['fails'] = $fails;
    file_put_contents($stateFile, json_encode($state), LOCK_EX);
    $response = false;
}

header('X-Gateway: php-fallback-proxy-8080');
header("X-Correlation-ID: {$corrId}");

if ($response === false) {
    http_response_code(503);
    header('Content-Type: application/json');
    echo json_encode([
        'message' => 'Upstream service tidak tersedia.',
        'correlation_id' => $corrId,
    ]);
    exit;
}

foreach (['content-type', 'x-served-by', 'x-idempotency-replayed', 'content-disposition'] as $pass) {
    if (isset($respHeaders[$pass])) {
        header("{$pass}: {$respHeaders[$pass]}");
    }
}

http_response_code($httpCode);
echo $response;
