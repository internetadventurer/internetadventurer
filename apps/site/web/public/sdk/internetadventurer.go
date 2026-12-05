// Package internetadventurer is a client for the Internet Adventurer API (Go 1.22+, standard library only).
// Generated from the OpenAPI document by scripts/sdks.ts; do not edit.
//
//	ia := internetadventurer.New(os.Getenv("IA_TOKEN"))
//	err := ia.ListCheckinsAll(ctx, internetadventurer.Params{"q": "coffee"}, func(k map[string]any) bool {
//		fmt.Println(k["place"].(map[string]any)["name"]); return true
//	})
//
// Reference: https://internetadventurer.com/platform/documentation/reference
package internetadventurer

import (
	"bufio"
	"bytes"
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"
)

// Version of this client.
const Version = "2.0.0"

// BaseURL is the API's address.
const BaseURL = "https://internetadventurer.com/api/external/v1"

// Params holds an operation's query or body fields by their API names.
type Params map[string]any

// Object is a decoded JSON object.
type Object = map[string]any

// APIError is an RFC 9457 problem the API answered with.
type APIError struct {
	Status    int
	Title     string `json:"title"`
	Detail    string `json:"detail"`
	Hint      string `json:"hint"`
	RequestID string `json:"request_id"`
}

func (e *APIError) Error() string { return fmt.Sprintf("%d: %s", e.Status, e.Detail) }

// Client is safe for concurrent use. Retries 429 and 5xx with backoff (honouring Retry-After); every POST carries an
// Idempotency-Key, so a retried write acts once.
type Client struct {
	Token      string
	BaseURL    string
	MaxRetries int
	HTTP       *http.Client
}

// New makes a client for a key (ia_key_…) or an OAuth access token (ia_at_…); "" for open data only.
func New(token string) *Client {
	return &Client{Token: token, BaseURL: BaseURL, MaxRetries: 2, HTTP: &http.Client{Timeout: 30 * time.Second}}
}

func pick(p Params, names ...string) Params {
	out := Params{}
	for _, n := range names {
		if v, ok := p[n]; ok && v != nil {
			out[n] = v
		}
	}
	return out
}

func (c *Client) send(ctx context.Context, method, path string, query, body Params) (*http.Response, error) {
	u, err := url.Parse(strings.TrimRight(c.BaseURL, "/") + path)
	if err != nil {
		return nil, err
	}
	q := u.Query()
	for k, v := range query {
		q.Set(k, fmt.Sprint(v))
	}
	u.RawQuery = q.Encode()
	var payload []byte
	if body != nil {
		if payload, err = json.Marshal(body); err != nil {
			return nil, err
		}
	}
	key := ""
	if method == http.MethodPost {
		b := make([]byte, 16)
		_, _ = rand.Read(b)
		key = hex.EncodeToString(b)
	}
	for attempt := 0; ; attempt++ {
		req, err := http.NewRequestWithContext(ctx, method, u.String(), bytes.NewReader(payload))
		if err != nil {
			return nil, err
		}
		req.Header.Set("Accept", "application/json")
		req.Header.Set("User-Agent", "internetadventurer-go/"+Version)
		if c.Token != "" {
			req.Header.Set("Authorization", "Bearer "+c.Token)
		}
		if body != nil {
			req.Header.Set("Content-Type", "application/json")
		}
		if key != "" {
			req.Header.Set("Idempotency-Key", key)
		}
		r, err := c.HTTP.Do(req)
		if err != nil {
			return nil, err
		}
		if r.StatusCode < 300 {
			return r, nil
		}
		again := attempt < c.MaxRetries && (r.StatusCode == 429 || (r.StatusCode >= 500 && method != http.MethodPatch))
		if !again {
			defer r.Body.Close()
			e := &APIError{Status: r.StatusCode, RequestID: r.Header.Get("X-Request-Id")}
			_ = json.NewDecoder(r.Body).Decode(e)
			return nil, e
		}
		r.Body.Close()
		wait := time.Duration(500*(1<<attempt)) * time.Millisecond
		if s, err := strconv.Atoi(r.Header.Get("Retry-After")); err == nil && s > 0 {
			wait = time.Duration(min(s, 60)) * time.Second
		}
		select {
		case <-ctx.Done():
			return nil, ctx.Err()
		case <-time.After(wait):
		}
	}
}

// Request makes one call and decodes the JSON answer.
func (c *Client) Request(ctx context.Context, method, path string, query, body Params) (Object, error) {
	r, err := c.send(ctx, method, path, query, body)
	if err != nil {
		return nil, err
	}
	defer r.Body.Close()
	out := Object{}
	if r.StatusCode == http.StatusNoContent {
		return out, nil
	}
	return out, json.NewDecoder(r.Body).Decode(&out)
}

// Paginate follows pages of a listing, calling each with every item until it returns false.
func (c *Client) Paginate(ctx context.Context, path string, query Params, cursor, next, items string, each func(Object) bool) error {
	q := Params{}
	for k, v := range query {
		q[k] = v
	}
	for {
		page, err := c.Request(ctx, http.MethodGet, path, q, nil)
		if err != nil {
			return err
		}
		list, _ := page[items].([]any)
		for _, it := range list {
			if o, ok := it.(Object); ok && !each(o) {
				return nil
			}
		}
		if page[next] == nil {
			return nil
		}
		q[cursor] = page[next]
	}
}

// Stream reads an NDJSON export, calling each with every line until it returns false.
func (c *Client) Stream(ctx context.Context, path string, query Params, each func(Object) bool) error {
	r, err := c.send(ctx, http.MethodGet, path, query, nil)
	if err != nil {
		return err
	}
	defer r.Body.Close()
	s := bufio.NewScanner(r.Body)
	s.Buffer(make([]byte, 1<<20), 1<<24)
	for s.Scan() {
		if len(bytes.TrimSpace(s.Bytes())) == 0 {
			continue
		}
		o := Object{}
		if err := json.Unmarshal(s.Bytes(), &o); err != nil {
			return err
		}
		if !each(o) {
			return nil
		}
	}
	if err := s.Err(); err != io.EOF {
		return err
	}
	return nil
}

// SearchOpenPlaces: Search the open place reference. No credential needed. GET /open/search — params: q, kind
func (c *Client) SearchOpenPlaces(ctx context.Context, p Params) (Object, error) {
	return c.Request(ctx, "GET", "/open/search", pick(p, "q", "kind"), nil)
}

// GetOpenPlace: One place's page: facts with their sources. No credential needed. GET /open/places/{slug}
func (c *Client) GetOpenPlace(ctx context.Context, slug string) (Object, error) {
	return c.Request(ctx, "GET", "/open/places/" + url.PathEscape(slug), nil, nil)
}

// ListOpenJourneys: Published journeys. No credential needed. GET /open/journeys — params: cc, limit
func (c *Client) ListOpenJourneys(ctx context.Context, p Params) (Object, error) {
	return c.Request(ctx, "GET", "/open/journeys", pick(p, "cc", "limit"), nil)
}

// GetMe: What this credential may do. GET /me
func (c *Client) GetMe(ctx context.Context) (Object, error) {
	return c.Request(ctx, "GET", "/me", nil, nil)
}

// ListPlaces: Places you've checked in at. Scope: places. GET /places — params: cc, category, q, since, limit, cursor, privacy
func (c *Client) ListPlaces(ctx context.Context, p Params) (Object, error) {
	return c.Request(ctx, "GET", "/places", pick(p, "cc", "category", "q", "since", "limit", "cursor", "privacy"), nil)
}

// ListPlacesAll calls each with every item of ListPlaces, following pages, until it returns false.
func (c *Client) ListPlacesAll(ctx context.Context, p Params, each func(Object) bool) error {
	return c.Paginate(ctx, "/places", pick(p, "cc", "category", "q", "since", "limit", "cursor", "privacy"), "cursor", "next_cursor", "places", each)
}

// ListPlacesGeoJson: The same places as GeoJSON points. Scope: places. GET /places.geojson — params: cc, category, q, since, limit, cursor
func (c *Client) ListPlacesGeoJson(ctx context.Context, p Params) (Object, error) {
	return c.Request(ctx, "GET", "/places.geojson", pick(p, "cc", "category", "q", "since", "limit", "cursor"), nil)
}

// ListPlacesGeoJsonAll calls each with every item of ListPlacesGeoJson, following pages, until it returns false.
func (c *Client) ListPlacesGeoJsonAll(ctx context.Context, p Params, each func(Object) bool) error {
	return c.Paginate(ctx, "/places.geojson", pick(p, "cc", "category", "q", "since", "limit", "cursor"), "cursor", "next_cursor", "features", each)
}

// ListCheckins: Your check-in history, newest first. Scope: checkins. GET /checkins — params: limit, privacy, before, after, cc, q, city, category, from, to, near, radius_km, source, with
func (c *Client) ListCheckins(ctx context.Context, p Params) (Object, error) {
	return c.Request(ctx, "GET", "/checkins", pick(p, "limit", "privacy", "before", "after", "cc", "q", "city", "category", "from", "to", "near", "radius_km", "source", "with"), nil)
}

// ListCheckinsAll calls each with every item of ListCheckins, following pages, until it returns false.
func (c *Client) ListCheckinsAll(ctx context.Context, p Params, each func(Object) bool) error {
	return c.Paginate(ctx, "/checkins", pick(p, "limit", "privacy", "before", "after", "cc", "q", "city", "category", "from", "to", "near", "radius_km", "source", "with"), "before", "next_before", "checkins", each)
}

// CheckIn: Check in. Scope: checkin. POST /checkins — params: venue_id, place_id, name, lat, lng, note, circles, utc_offset_minutes
func (c *Client) CheckIn(ctx context.Context, p Params) (Object, error) {
	return c.Request(ctx, "POST", "/checkins", nil, pick(p, "venue_id", "place_id", "name", "lat", "lng", "note", "circles", "utc_offset_minutes"))
}

// FindPlacesToCheckIn: Places near a point, to check in at. Scope: checkin. GET /checkins/places — params: lat, lng, q
func (c *Client) FindPlacesToCheckIn(ctx context.Context, p Params) (Object, error) {
	return c.Request(ctx, "GET", "/checkins/places", pick(p, "lat", "lng", "q"), nil)
}

// DeleteCheckin: Remove a check-in made here. Scope: checkin. DELETE /checkins/{id}
func (c *Client) DeleteCheckin(ctx context.Context, id string) (Object, error) {
	return c.Request(ctx, "DELETE", "/checkins/" + url.PathEscape(id), nil, nil)
}

// GetCheckin: One check-in. Scope: checkins. GET /checkins/{id}
func (c *Client) GetCheckin(ctx context.Context, id string) (Object, error) {
	return c.Request(ctx, "GET", "/checkins/" + url.PathEscape(id), nil, nil)
}

// UpdateCheckin: Edit a check-in made here. Scope: checkin. PATCH /checkins/{id} — params: note, at, utc_offset_minutes, venue_id
func (c *Client) UpdateCheckin(ctx context.Context, id string, p Params) (Object, error) {
	return c.Request(ctx, "PATCH", "/checkins/" + url.PathEscape(id), nil, pick(p, "note", "at", "utc_offset_minutes", "venue_id"))
}

// ListLists: Your lists and saved places. Scope: lists. GET /lists
func (c *Client) ListLists(ctx context.Context) (Object, error) {
	return c.Request(ctx, "GET", "/lists", nil, nil)
}

// CreateList: Create a list. Scope: lists.write. POST /lists — params: name, description
func (c *Client) CreateList(ctx context.Context, p Params) (Object, error) {
	return c.Request(ctx, "POST", "/lists", nil, pick(p, "name", "description"))
}

// GetList: One list's places. Scope: lists. GET /lists/{id}
func (c *Client) GetList(ctx context.Context, id string) (Object, error) {
	return c.Request(ctx, "GET", "/lists/" + url.PathEscape(id), nil, nil)
}

// UpdateList: Rename or describe a list made here. Scope: lists.write. PATCH /lists/{id} — params: name, description
func (c *Client) UpdateList(ctx context.Context, id string, p Params) (Object, error) {
	return c.Request(ctx, "PATCH", "/lists/" + url.PathEscape(id), nil, pick(p, "name", "description"))
}

// DeleteList: Delete a list made here. Scope: lists.write. DELETE /lists/{id}
func (c *Client) DeleteList(ctx context.Context, id string) (Object, error) {
	return c.Request(ctx, "DELETE", "/lists/" + url.PathEscape(id), nil, nil)
}

// ListTrips: Trips found in your history. Scope: trips. GET /trips
func (c *Client) ListTrips(ctx context.Context) (Object, error) {
	return c.Request(ctx, "GET", "/trips", nil, nil)
}

// ListTrail: Your GPS trail. Scope: location. GET /location/points — params: from, to, limit
func (c *Client) ListTrail(ctx context.Context, p Params) (Object, error) {
	return c.Request(ctx, "GET", "/location/points", pick(p, "from", "to", "limit"), nil)
}

// ListTrailAll calls each with every item of ListTrail, following pages, until it returns false.
func (c *Client) ListTrailAll(ctx context.Context, p Params, each func(Object) bool) error {
	return c.Paginate(ctx, "/location/points", pick(p, "from", "to", "limit"), "from", "next_from", "points", each)
}

// AddTrail: Add points to your trail. Scope: location.write. POST /location/points — params: points, source
func (c *Client) AddTrail(ctx context.Context, p Params) (Object, error) {
	return c.Request(ctx, "POST", "/location/points", nil, pick(p, "points", "source"))
}

// ExportCheckins: Every check-in, as NDJSON. Scope: checkins. GET /export/checkins.ndjson
func (c *Client) ExportCheckins(ctx context.Context, each func(Object) bool) error {
	return c.Stream(ctx, "/export/checkins.ndjson", nil, each)
}

// ExportPlaces: Every place, as NDJSON. Scope: places. GET /export/places.ndjson
func (c *Client) ExportPlaces(ctx context.Context, each func(Object) bool) error {
	return c.Stream(ctx, "/export/places.ndjson", nil, each)
}

// GetStats: Your totals. Scope: stats. GET /stats — params: privacy
func (c *Client) GetStats(ctx context.Context, p Params) (Object, error) {
	return c.Request(ctx, "GET", "/stats", pick(p, "privacy"), nil)
}

// GetHaunts: Your haunts: most common places and when you go. Scope: stats. GET /haunts — params: privacy, days, limit
func (c *Client) GetHaunts(ctx context.Context, p Params) (Object, error) {
	return c.Request(ctx, "GET", "/haunts", pick(p, "privacy", "days", "limit"), nil)
}

// GetMap: The map around a box: your layers and the community's. Scope: places. GET /map — params: bbox, layers, privacy
func (c *Client) GetMap(ctx context.Context, p Params) (Object, error) {
	return c.Request(ctx, "GET", "/map", pick(p, "bbox", "layers", "privacy"), nil)
}

// GetPopular: The most popular places this week, month or year. Scope: stats. GET /popular — params: period, scope, limit, offset, privacy
func (c *Client) GetPopular(ctx context.Context, p Params) (Object, error) {
	return c.Request(ctx, "GET", "/popular", pick(p, "period", "scope", "limit", "offset", "privacy"), nil)
}

// GetFeed: The social timeline. Scope: circles. GET /feed
func (c *Client) GetFeed(ctx context.Context) (Object, error) {
	return c.Request(ctx, "GET", "/feed", nil, nil)
}

// ProposeCheckinChange: Propose a change to a check-in. Scope: proposals. POST /checkins/{id}/proposals — params: changes, note
func (c *Client) ProposeCheckinChange(ctx context.Context, id string, p Params) (Object, error) {
	return c.Request(ctx, "POST", "/checkins/" + url.PathEscape(id) + "/proposals", nil, pick(p, "changes", "note"))
}

// GetPlace: One place. Scope: places. GET /places/{id}
func (c *Client) GetPlace(ctx context.Context, id string) (Object, error) {
	return c.Request(ctx, "GET", "/places/" + url.PathEscape(id), nil, nil)
}

// ProposePlaceChange: Propose a correction to a place. Scope: proposals. POST /places/{id}/proposals — params: changes, note
func (c *Client) ProposePlaceChange(ctx context.Context, id string, p Params) (Object, error) {
	return c.Request(ctx, "POST", "/places/" + url.PathEscape(id) + "/proposals", nil, pick(p, "changes", "note"))
}

// ListProposals: Your app's proposals to this member, and their answers. Scope: proposals. GET /proposals — params: state
func (c *Client) ListProposals(ctx context.Context, p Params) (Object, error) {
	return c.Request(ctx, "GET", "/proposals", pick(p, "state"), nil)
}

// AddListPlace: Add a place to a list. Scope: lists.write. POST /lists/{id}/places — params: place_id, note
func (c *Client) AddListPlace(ctx context.Context, id string, p Params) (Object, error) {
	return c.Request(ctx, "POST", "/lists/" + url.PathEscape(id) + "/places", nil, pick(p, "place_id", "note"))
}

// RemoveListPlace: Take a place off a list. Scope: lists.write. DELETE /lists/{id}/places/{place_id}
func (c *Client) RemoveListPlace(ctx context.Context, id string, placeId string) (Object, error) {
	return c.Request(ctx, "DELETE", "/lists/" + url.PathEscape(id) + "/places/" + url.PathEscape(placeId), nil, nil)
}

// GetTrip: One trip, with its check-in ids (with the checkins scope). Scope: trips. GET /trips/{id}
func (c *Client) GetTrip(ctx context.Context, id string) (Object, error) {
	return c.Request(ctx, "GET", "/trips/" + url.PathEscape(id), nil, nil)
}

// RenameTrip: Rename a trip. Scope: trips.write. PATCH /trips/{id} — params: name
func (c *Client) RenameTrip(ctx context.Context, id string, p Params) (Object, error) {
	return c.Request(ctx, "PATCH", "/trips/" + url.PathEscape(id), nil, pick(p, "name"))
}

// GetCountryDays: Days per country, year by year. Scope: stats. GET /stats/countries
func (c *Client) GetCountryDays(ctx context.Context) (Object, error) {
	return c.Request(ctx, "GET", "/stats/countries", nil, nil)
}

// ListVisits: Visits found in your location history, by month. Scope: location. GET /visits — params: month
func (c *Client) ListVisits(ctx context.Context, p Params) (Object, error) {
	return c.Request(ctx, "GET", "/visits", pick(p, "month"), nil)
}

// ListCircles: Your circles and who is in each. Scope: circles. GET /circles
func (c *Client) ListCircles(ctx context.Context) (Object, error) {
	return c.Request(ctx, "GET", "/circles", nil, nil)
}

// ListPrivacyZones: Your privacy zones. Scope: privacy. GET /privacy-zones
func (c *Client) ListPrivacyZones(ctx context.Context) (Object, error) {
	return c.Request(ctx, "GET", "/privacy-zones", nil, nil)
}

// AddPrivacyZone: Add a privacy zone. Scope: privacy. POST /privacy-zones — params: name, lat, lng, radius_m
func (c *Client) AddPrivacyZone(ctx context.Context, p Params) (Object, error) {
	return c.Request(ctx, "POST", "/privacy-zones", nil, pick(p, "name", "lat", "lng", "radius_m"))
}

// DeletePrivacyZone: Remove a privacy zone. Scope: privacy. DELETE /privacy-zones/{id}
func (c *Client) DeletePrivacyZone(ctx context.Context, id string) (Object, error) {
	return c.Request(ctx, "DELETE", "/privacy-zones/" + url.PathEscape(id), nil, nil)
}

// ListMyJourneys: Your journeys and where each stands. Scope: journeys. GET /journeys
func (c *Client) ListMyJourneys(ctx context.Context) (Object, error) {
	return c.Request(ctx, "GET", "/journeys", nil, nil)
}
