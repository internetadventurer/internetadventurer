<?php
// tests/run.php's stand-in of the API
header('Content-Type: application/json');
$path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
if (str_ends_with($path, '/checkins')) { echo json_encode(isset($_GET['before']) ? ['checkins' => [['id' => 'b']], 'next_before' => null] : ['checkins' => [['id' => 'a']], 'next_before' => 5]); return; }
if (str_ends_with($path, '/lists') && $_SERVER['REQUEST_METHOD'] === 'POST') {
    if (empty($_SERVER['HTTP_IDEMPOTENCY_KEY'])) { http_response_code(400); echo '{"detail":"no key"}'; return; }
    http_response_code(201); echo '{"list":{"id":"ia_l_1"}}'; return;
}
http_response_code(404);
echo '{"title":"Not found","detail":"No such place.","request_id":"req_1"}';
