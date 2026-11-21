package internetadventurer

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

// TestClient runs the client against a stand-in of the API: pages, an idempotent POST, a retried 429 and a problem.
func TestClient(t *testing.T) {
	tries := 0
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		switch {
		case strings.HasSuffix(r.URL.Path, "/checkins"):
			if r.URL.Query().Get("before") != "" {
				_ = json.NewEncoder(w).Encode(map[string]any{"checkins": []any{map[string]any{"id": "b"}}, "next_before": nil})
			} else {
				_ = json.NewEncoder(w).Encode(map[string]any{"checkins": []any{map[string]any{"id": "a"}}, "next_before": 5})
			}
		case strings.HasSuffix(r.URL.Path, "/lists") && r.Method == http.MethodPost:
			if r.Header.Get("Idempotency-Key") == "" {
				w.WriteHeader(400)
				return
			}
			w.WriteHeader(201)
			_, _ = w.Write([]byte(`{"list":{"id":"ia_l_1"}}`))
		case strings.HasSuffix(r.URL.Path, "/stats"):
			tries++
			if tries == 1 {
				w.Header().Set("Retry-After", "0")
				w.WriteHeader(429)
				return
			}
			_, _ = w.Write([]byte(`{"stats":{"countries":3}}`))
		default:
			w.WriteHeader(404)
			_, _ = w.Write([]byte(`{"title":"Not found","detail":"No such place.","request_id":"req_1"}`))
		}
	}))
	defer srv.Close()
	c := New("ia_key_test")
	c.BaseURL = srv.URL + "/v1"
	ctx := context.Background()
	var ids []string
	if err := c.ListCheckinsAll(ctx, nil, func(k Object) bool { ids = append(ids, k["id"].(string)); return true }); err != nil || strings.Join(ids, ",") != "a,b" {
		t.Fatalf("pages: %v %v", ids, err)
	}
	if _, err := c.CreateList(ctx, Params{"name": "To try"}); err != nil {
		t.Fatalf("POST: %v", err)
	}
	if s, err := c.GetStats(ctx); err != nil || s["stats"].(Object)["countries"].(float64) != 3 {
		t.Fatalf("retry: %v %v", s, err)
	}
	_, err := c.GetPlace(ctx, "nope")
	var apiErr *APIError
	if !errors.As(err, &apiErr) || apiErr.Status != 404 || apiErr.RequestID != "req_1" {
		t.Fatalf("problem: %v", err)
	}
}
