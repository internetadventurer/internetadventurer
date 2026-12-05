<?php
// Internet Adventurer API client (PHP 8.1+, curl and json extensions). Generated from the OpenAPI document by scripts/sdks.ts.
//
//   require 'InternetAdventurer.php';
//   $ia = new InternetAdventurer\Client(getenv('IA_TOKEN'));
//   foreach ($ia->listCheckinsAll(['q' => 'coffee']) as $k) echo $k['place']['name'], "\n";
//
// Reference: https://internetadventurer.com/platform/documentation/reference
declare(strict_types=1);

namespace InternetAdventurer;

final class ApiError extends \RuntimeException
{
    public function __construct(public readonly int $status, public readonly array $body, public readonly ?string $requestId = null)
    {
        parent::__construct($status . ': ' . ($body['detail'] ?? $body['title'] ?? 'request failed'), $status);
    }
}

final class Client
{
    public const VERSION = '2.0.0';
    public const BASE_URL = 'https://internetadventurer.com/api/external/v1';

    public function __construct(private ?string $token = null, private string $baseUrl = self::BASE_URL, private int $maxRetries = 2, private int $timeout = 30) {}

    /** One request. Retries 429 and 5xx with backoff (honouring Retry-After); a POST carries an Idempotency-Key. */
    public function request(string $method, string $path, array $query = [], ?array $body = null, bool $raw = false): mixed
    {
        $query = array_filter($query, fn ($v) => $v !== null);
        $url = rtrim($this->baseUrl, '/') . $path . ($query ? '?' . http_build_query($query) : '');
        $headers = ['Accept: application/json', 'User-Agent: internetadventurer-php/' . self::VERSION];
        if ($this->token) $headers[] = 'Authorization: Bearer ' . $this->token;
        if ($method === 'POST') $headers[] = 'Idempotency-Key: ' . bin2hex(random_bytes(16));
        $payload = $body === null ? null : json_encode(array_filter($body, fn ($v) => $v !== null), JSON_THROW_ON_ERROR);
        if ($payload !== null) $headers[] = 'Content-Type: application/json';
        for ($attempt = 0; ; $attempt++) {
            $respHeaders = [];
            $ch = curl_init($url);
            curl_setopt_array($ch, [CURLOPT_CUSTOMREQUEST => $method, CURLOPT_HTTPHEADER => $headers, CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => $this->timeout,
                CURLOPT_HEADERFUNCTION => function ($c, $h) use (&$respHeaders) { $p = explode(':', $h, 2); if (count($p) === 2) $respHeaders[strtolower(trim($p[0]))] = trim($p[1]); return strlen($h); }]);
            if ($payload !== null) curl_setopt($ch, CURLOPT_POSTFIELDS, $payload);
            $text = curl_exec($ch);
            $status = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
            curl_close($ch);
            if ($status >= 200 && $status < 300) return $raw ? (string) $text : ($status === 204 ? null : json_decode((string) $text, true, 512, JSON_THROW_ON_ERROR));
            $again = $attempt < $this->maxRetries && ($status === 429 || ($status >= 500 && $method !== 'PATCH') || $status === 0);
            if (!$again) { $problem = json_decode((string) $text, true) ?: ['detail' => (string) $text]; throw new ApiError($status, $problem, $problem['request_id'] ?? $respHeaders['x-request-id'] ?? null); }
            $wait = (int) ($respHeaders['retry-after'] ?? 0);
            usleep($wait > 0 ? min($wait, 60) * 1_000_000 : (int) (500_000 * 2 ** $attempt));
        }
    }

    /** Follows pages for a listing operation, yielding each item. */
    public function paginate(string $path, array $query, string $cursor, string $next, string $items): \Generator
    {
        while (true) {
            $page = $this->request('GET', $path, $query);
            yield from $page[$items] ?? [];
            if (($page[$next] ?? null) === null) return;
            $query[$cursor] = $page[$next];
        }
    }

    /** An NDJSON export, one decoded array a line. */
    public function stream(string $path, array $query = []): \Generator
    {
        foreach (explode("\n", $this->request('GET', $path, $query, null, true)) as $line) if (trim($line) !== '') yield json_decode($line, true, 512, JSON_THROW_ON_ERROR);
    }

    /** Search the open place reference. No credential needed. GET /open/search — params: q, kind */
    public function searchOpenPlaces(array $params = []): mixed { return $this->request('GET', "/open/search", array_intersect_key($params, array_flip(['q', 'kind']))); }

    /** One place's page: facts with their sources. No credential needed. GET /open/places/{slug} */
    public function getOpenPlace(string $slug): mixed { return $this->request('GET', "/open/places/" . rawurlencode($slug)); }

    /** Published journeys. No credential needed. GET /open/journeys — params: cc, limit */
    public function listOpenJourneys(array $params = []): mixed { return $this->request('GET', "/open/journeys", array_intersect_key($params, array_flip(['cc', 'limit']))); }

    /** What this credential may do. GET /me */
    public function getMe(): mixed { return $this->request('GET', "/me"); }

    /** Places you've checked in at. Scope: places. GET /places — params: cc, category, q, since, limit, cursor, privacy */
    public function listPlaces(array $params = []): mixed { return $this->request('GET', "/places", array_intersect_key($params, array_flip(['cc', 'category', 'q', 'since', 'limit', 'cursor', 'privacy']))); }

    /** Every item of listPlaces, following pages. */
    public function listPlacesAll(array $params = []): \Generator { return $this->paginate("/places", array_intersect_key($params, array_flip(['cc', 'category', 'q', 'since', 'limit', 'cursor', 'privacy'])), 'cursor', 'next_cursor', 'places'); }

    /** The same places as GeoJSON points. Scope: places. GET /places.geojson — params: cc, category, q, since, limit, cursor */
    public function listPlacesGeoJson(array $params = []): mixed { return $this->request('GET', "/places.geojson", array_intersect_key($params, array_flip(['cc', 'category', 'q', 'since', 'limit', 'cursor']))); }

    /** Every item of listPlacesGeoJson, following pages. */
    public function listPlacesGeoJsonAll(array $params = []): \Generator { return $this->paginate("/places.geojson", array_intersect_key($params, array_flip(['cc', 'category', 'q', 'since', 'limit', 'cursor'])), 'cursor', 'next_cursor', 'features'); }

    /** Your check-in history, newest first. Scope: checkins. GET /checkins — params: limit, privacy, before, after, cc, q, city, category, from, to, near, radius_km, source, with */
    public function listCheckins(array $params = []): mixed { return $this->request('GET', "/checkins", array_intersect_key($params, array_flip(['limit', 'privacy', 'before', 'after', 'cc', 'q', 'city', 'category', 'from', 'to', 'near', 'radius_km', 'source', 'with']))); }

    /** Every item of listCheckins, following pages. */
    public function listCheckinsAll(array $params = []): \Generator { return $this->paginate("/checkins", array_intersect_key($params, array_flip(['limit', 'privacy', 'before', 'after', 'cc', 'q', 'city', 'category', 'from', 'to', 'near', 'radius_km', 'source', 'with'])), 'before', 'next_before', 'checkins'); }

    /** Check in. Scope: checkin. POST /checkins — params: venue_id, place_id, name, lat, lng, note, circles, utc_offset_minutes */
    public function checkIn(array $params = []): mixed { return $this->request('POST', "/checkins", [], array_intersect_key($params, array_flip(['venue_id', 'place_id', 'name', 'lat', 'lng', 'note', 'circles', 'utc_offset_minutes']))); }

    /** Places near a point, to check in at. Scope: checkin. GET /checkins/places — params: lat, lng, q */
    public function findPlacesToCheckIn(array $params = []): mixed { return $this->request('GET', "/checkins/places", array_intersect_key($params, array_flip(['lat', 'lng', 'q']))); }

    /** Remove a check-in made here. Scope: checkin. DELETE /checkins/{id} */
    public function deleteCheckin(string $id): mixed { return $this->request('DELETE', "/checkins/" . rawurlencode($id)); }

    /** One check-in. Scope: checkins. GET /checkins/{id} */
    public function getCheckin(string $id): mixed { return $this->request('GET', "/checkins/" . rawurlencode($id)); }

    /** Edit a check-in made here. Scope: checkin. PATCH /checkins/{id} — params: note, at, utc_offset_minutes, venue_id */
    public function updateCheckin(string $id, array $params = []): mixed { return $this->request('PATCH', "/checkins/" . rawurlencode($id), [], array_intersect_key($params, array_flip(['note', 'at', 'utc_offset_minutes', 'venue_id']))); }

    /** Your lists and saved places. Scope: lists. GET /lists */
    public function listLists(): mixed { return $this->request('GET', "/lists"); }

    /** Create a list. Scope: lists.write. POST /lists — params: name, description */
    public function createList(array $params = []): mixed { return $this->request('POST', "/lists", [], array_intersect_key($params, array_flip(['name', 'description']))); }

    /** One list's places. Scope: lists. GET /lists/{id} */
    public function getList(string $id): mixed { return $this->request('GET', "/lists/" . rawurlencode($id)); }

    /** Rename or describe a list made here. Scope: lists.write. PATCH /lists/{id} — params: name, description */
    public function updateList(string $id, array $params = []): mixed { return $this->request('PATCH', "/lists/" . rawurlencode($id), [], array_intersect_key($params, array_flip(['name', 'description']))); }

    /** Delete a list made here. Scope: lists.write. DELETE /lists/{id} */
    public function deleteList(string $id): mixed { return $this->request('DELETE', "/lists/" . rawurlencode($id)); }

    /** Trips found in your history. Scope: trips. GET /trips */
    public function listTrips(): mixed { return $this->request('GET', "/trips"); }

    /** Your GPS trail. Scope: location. GET /location/points — params: from, to, limit */
    public function listTrail(array $params = []): mixed { return $this->request('GET', "/location/points", array_intersect_key($params, array_flip(['from', 'to', 'limit']))); }

    /** Every item of listTrail, following pages. */
    public function listTrailAll(array $params = []): \Generator { return $this->paginate("/location/points", array_intersect_key($params, array_flip(['from', 'to', 'limit'])), 'from', 'next_from', 'points'); }

    /** Add points to your trail. Scope: location.write. POST /location/points — params: points, source */
    public function addTrail(array $params = []): mixed { return $this->request('POST', "/location/points", [], array_intersect_key($params, array_flip(['points', 'source']))); }

    /** Every check-in, as NDJSON. Scope: checkins. GET /export/checkins.ndjson */
    public function exportCheckins(): \Generator { return $this->stream("/export/checkins.ndjson"); }

    /** Every place, as NDJSON. Scope: places. GET /export/places.ndjson */
    public function exportPlaces(): \Generator { return $this->stream("/export/places.ndjson"); }

    /** Your totals. Scope: stats. GET /stats — params: privacy */
    public function getStats(array $params = []): mixed { return $this->request('GET', "/stats", array_intersect_key($params, array_flip(['privacy']))); }

    /** Your haunts: most common places and when you go. Scope: stats. GET /haunts — params: privacy, days, limit */
    public function getHaunts(array $params = []): mixed { return $this->request('GET', "/haunts", array_intersect_key($params, array_flip(['privacy', 'days', 'limit']))); }

    /** The map around a box: your layers and the community's. Scope: places. GET /map — params: bbox, layers, privacy */
    public function getMap(array $params = []): mixed { return $this->request('GET', "/map", array_intersect_key($params, array_flip(['bbox', 'layers', 'privacy']))); }

    /** The most popular places this week, month or year. Scope: stats. GET /popular — params: period, scope, limit, offset, privacy */
    public function getPopular(array $params = []): mixed { return $this->request('GET', "/popular", array_intersect_key($params, array_flip(['period', 'scope', 'limit', 'offset', 'privacy']))); }

    /** The social timeline. Scope: circles. GET /feed */
    public function getFeed(): mixed { return $this->request('GET', "/feed"); }

    /** Propose a change to a check-in. Scope: proposals. POST /checkins/{id}/proposals — params: changes, note */
    public function proposeCheckinChange(string $id, array $params = []): mixed { return $this->request('POST', "/checkins/" . rawurlencode($id) . "/proposals", [], array_intersect_key($params, array_flip(['changes', 'note']))); }

    /** One place. Scope: places. GET /places/{id} */
    public function getPlace(string $id): mixed { return $this->request('GET', "/places/" . rawurlencode($id)); }

    /** Propose a correction to a place. Scope: proposals. POST /places/{id}/proposals — params: changes, note */
    public function proposePlaceChange(string $id, array $params = []): mixed { return $this->request('POST', "/places/" . rawurlencode($id) . "/proposals", [], array_intersect_key($params, array_flip(['changes', 'note']))); }

    /** Your app's proposals to this member, and their answers. Scope: proposals. GET /proposals — params: state */
    public function listProposals(array $params = []): mixed { return $this->request('GET', "/proposals", array_intersect_key($params, array_flip(['state']))); }

    /** Add a place to a list. Scope: lists.write. POST /lists/{id}/places — params: place_id, note */
    public function addListPlace(string $id, array $params = []): mixed { return $this->request('POST', "/lists/" . rawurlencode($id) . "/places", [], array_intersect_key($params, array_flip(['place_id', 'note']))); }

    /** Take a place off a list. Scope: lists.write. DELETE /lists/{id}/places/{place_id} */
    public function removeListPlace(string $id, string $place_id): mixed { return $this->request('DELETE', "/lists/" . rawurlencode($id) . "/places/" . rawurlencode($place_id)); }

    /** One trip, with its check-in ids (with the checkins scope). Scope: trips. GET /trips/{id} */
    public function getTrip(string $id): mixed { return $this->request('GET', "/trips/" . rawurlencode($id)); }

    /** Rename a trip. Scope: trips.write. PATCH /trips/{id} — params: name */
    public function renameTrip(string $id, array $params = []): mixed { return $this->request('PATCH', "/trips/" . rawurlencode($id), [], array_intersect_key($params, array_flip(['name']))); }

    /** Days per country, year by year. Scope: stats. GET /stats/countries */
    public function getCountryDays(): mixed { return $this->request('GET', "/stats/countries"); }

    /** Visits found in your location history, by month. Scope: location. GET /visits — params: month */
    public function listVisits(array $params = []): mixed { return $this->request('GET', "/visits", array_intersect_key($params, array_flip(['month']))); }

    /** Your circles and who is in each. Scope: circles. GET /circles */
    public function listCircles(): mixed { return $this->request('GET', "/circles"); }

    /** Your privacy zones. Scope: privacy. GET /privacy-zones */
    public function listPrivacyZones(): mixed { return $this->request('GET', "/privacy-zones"); }

    /** Add a privacy zone. Scope: privacy. POST /privacy-zones — params: name, lat, lng, radius_m */
    public function addPrivacyZone(array $params = []): mixed { return $this->request('POST', "/privacy-zones", [], array_intersect_key($params, array_flip(['name', 'lat', 'lng', 'radius_m']))); }

    /** Remove a privacy zone. Scope: privacy. DELETE /privacy-zones/{id} */
    public function deletePrivacyZone(string $id): mixed { return $this->request('DELETE', "/privacy-zones/" . rawurlencode($id)); }

    /** Your journeys and where each stands. Scope: journeys. GET /journeys */
    public function listMyJourneys(): mixed { return $this->request('GET', "/journeys"); }

}
