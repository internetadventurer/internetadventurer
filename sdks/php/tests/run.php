<?php
// The client against a stand-in of the API: PHP's built-in server answering from tests/stand-in.php.
declare(strict_types=1);
require __DIR__ . '/../src/InternetAdventurer.php';

$port = 18000 + random_int(0, 999);
$server = proc_open([PHP_BINARY, '-S', "127.0.0.1:$port", __DIR__ . '/stand-in.php'], [1 => ['file', '/dev/null', 'w'], 2 => ['file', '/dev/null', 'w']], $pipes);
for ($i = 0; $i < 50 && !@fsockopen('127.0.0.1', $port); $i++) usleep(100_000);
$fail = function (string $why) use ($server) { proc_terminate($server); fwrite(STDERR, "FAIL: $why
"); exit(1); };

$ia = new InternetAdventurer\Client('ia_key_test', "http://127.0.0.1:$port/v1", 1);
$ids = [];
foreach ($ia->listCheckinsAll() as $k) $ids[] = $k['id'];
if ($ids !== ['a', 'b']) $fail('pages');
if (($ia->createList(['name' => 'To try'])['list']['id'] ?? '') !== 'ia_l_1') $fail('POST without an Idempotency-Key');
try { $ia->getPlace('nope'); $fail('no error'); } catch (InternetAdventurer\ApiError $e) { if ($e->status !== 404 || $e->requestId !== 'req_1') $fail('error'); }
proc_terminate($server);
echo "ok
";
