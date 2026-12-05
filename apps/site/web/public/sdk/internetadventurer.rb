# frozen_string_literal: true

# Internet Adventurer API client (Ruby 3.1+, standard library only). Generated from the OpenAPI document by scripts/sdks.ts.
#
#   require_relative "internetadventurer"
#   ia = InternetAdventurer::Client.new(ENV.fetch("IA_TOKEN"))
#   ia.list_checkins_all(q: "coffee") { |k| puts k["place"]["name"] }
#
# Reference: https://internetadventurer.com/platform/documentation/reference
require "json"
require "net/http"
require "securerandom"
require "uri"

module InternetAdventurer
  VERSION = "2.0.0"
  BASE_URL = "https://internetadventurer.com/api/external/v1"

  # The API said no: an RFC 9457 problem.
  class ApiError < StandardError
    attr_reader :status, :body, :title, :detail, :hint, :request_id

    def initialize(status, body, request_id = nil)
      @status, @body = status, body
      @title, @detail, @hint = body["title"], body["detail"], body["hint"]
      @request_id = body["request_id"] || request_id
      super("#{status}: #{@detail || @title || 'request failed'}")
    end
  end

  # One instance per credential. Retries 429 and 5xx with backoff (honouring Retry-After); every POST carries an
  # Idempotency-Key, so a retried write acts once.
  class Client
    def initialize(token = nil, base_url: BASE_URL, max_retries: 2, timeout: 30)
      @token, @base, @retries, @timeout = token, base_url.chomp("/"), max_retries, timeout
    end

    def request(method, path, query = {}, body = nil, raw: false)
      uri = URI(@base + path)
      query = query.compact
      uri.query = URI.encode_www_form(query) unless query.empty?
      key = method == "POST" ? SecureRandom.uuid : nil
      attempt = 0
      loop do
        req = Net::HTTPGenericRequest.new(method, !body.nil?, true, uri.request_uri)
        req["Accept"] = "application/json"
        req["User-Agent"] = "internetadventurer-ruby/#{VERSION}"
        req["Authorization"] = "Bearer #{@token}" if @token
        req["Idempotency-Key"] = key if key
        unless body.nil?
          req["Content-Type"] = "application/json"
          req.body = JSON.generate(body.compact)
        end
        res = Net::HTTP.start(uri.host, uri.port, use_ssl: uri.scheme == "https", read_timeout: @timeout) { |http| http.request(req) }
        code = res.code.to_i
        return raw ? res.body : (code == 204 ? nil : JSON.parse(res.body)) if code < 300

        again = attempt < @retries && (code == 429 || (code >= 500 && method != "PATCH"))
        raise ApiError.new(code, (JSON.parse(res.body) rescue { "detail" => res.body.to_s }), res["x-request-id"]) unless again

        wait = res["retry-after"].to_i
        sleep(wait.positive? ? [wait, 60].min : 0.5 * (2**attempt))
        attempt += 1
      end
    end

    # Follows pages for a listing, yielding each item (an Enumerator without a block).
    def paginate(path, query, cursor, next_key, items, &block)
      return enum_for(:paginate, path, query, cursor, next_key, items) unless block

      query = query.dup
      loop do
        page = request("GET", path, query)
        (page[items] || []).each(&block)
        break if page[next_key].nil?

        query[cursor] = page[next_key]
      end
    end

    # An NDJSON export, yielding each line decoded.
    def stream(path, query = {})
      return enum_for(:stream, path, query) unless block_given?

      request("GET", path, query, raw: true).each_line { |l| yield JSON.parse(l) unless l.strip.empty? }
    end

    # Search the open place reference. No credential needed. GET /open/search -- params: q, kind
    def search_open_places(**params)
      request("GET", "/open/search", params.slice(:q, :kind).transform_keys(&:to_s))
    end

    # One place's page: facts with their sources. No credential needed. GET /open/places/{slug}
    def get_open_place(slug)
      request("GET", "/open/places/#{URI.encode_www_form_component(slug)}")
    end

    # Published journeys. No credential needed. GET /open/journeys -- params: cc, limit
    def list_open_journeys(**params)
      request("GET", "/open/journeys", params.slice(:cc, :limit).transform_keys(&:to_s))
    end

    # What this credential may do. GET /me
    def get_me()
      request("GET", "/me")
    end

    # Places you've checked in at. Scope: places. GET /places -- params: cc, category, q, since, limit, cursor, privacy
    def list_places(**params)
      request("GET", "/places", params.slice(:cc, :category, :q, :since, :limit, :cursor, :privacy).transform_keys(&:to_s))
    end

    # Every item of list_places, following pages.
    def list_places_all(**params, &block)
      paginate("/places", params.slice(:cc, :category, :q, :since, :limit, :cursor, :privacy).transform_keys(&:to_s), "cursor", "next_cursor", "places", &block)
    end

    # The same places as GeoJSON points. Scope: places. GET /places.geojson -- params: cc, category, q, since, limit, cursor
    def list_places_geo_json(**params)
      request("GET", "/places.geojson", params.slice(:cc, :category, :q, :since, :limit, :cursor).transform_keys(&:to_s))
    end

    # Every item of list_places_geo_json, following pages.
    def list_places_geo_json_all(**params, &block)
      paginate("/places.geojson", params.slice(:cc, :category, :q, :since, :limit, :cursor).transform_keys(&:to_s), "cursor", "next_cursor", "features", &block)
    end

    # Your check-in history, newest first. Scope: checkins. GET /checkins -- params: limit, privacy, before, after, cc, q, city, category, from, to, near, radius_km, source, with
    def list_checkins(**params)
      request("GET", "/checkins", params.slice(:limit, :privacy, :before, :after, :cc, :q, :city, :category, :from, :to, :near, :radius_km, :source, :with).transform_keys(&:to_s))
    end

    # Every item of list_checkins, following pages.
    def list_checkins_all(**params, &block)
      paginate("/checkins", params.slice(:limit, :privacy, :before, :after, :cc, :q, :city, :category, :from, :to, :near, :radius_km, :source, :with).transform_keys(&:to_s), "before", "next_before", "checkins", &block)
    end

    # Check in. Scope: checkin. POST /checkins -- params: venue_id, place_id, name, lat, lng, note, circles, utc_offset_minutes
    def check_in(**params)
      request("POST", "/checkins", {}, params.slice(:venue_id, :place_id, :name, :lat, :lng, :note, :circles, :utc_offset_minutes).transform_keys(&:to_s))
    end

    # Places near a point, to check in at. Scope: checkin. GET /checkins/places -- params: lat, lng, q
    def find_places_to_check_in(**params)
      request("GET", "/checkins/places", params.slice(:lat, :lng, :q).transform_keys(&:to_s))
    end

    # Remove a check-in made here. Scope: checkin. DELETE /checkins/{id}
    def delete_checkin(id)
      request("DELETE", "/checkins/#{URI.encode_www_form_component(id)}")
    end

    # One check-in. Scope: checkins. GET /checkins/{id}
    def get_checkin(id)
      request("GET", "/checkins/#{URI.encode_www_form_component(id)}")
    end

    # Edit a check-in made here. Scope: checkin. PATCH /checkins/{id} -- params: note, at, utc_offset_minutes, venue_id
    def update_checkin(id, **params)
      request("PATCH", "/checkins/#{URI.encode_www_form_component(id)}", {}, params.slice(:note, :at, :utc_offset_minutes, :venue_id).transform_keys(&:to_s))
    end

    # Your lists and saved places. Scope: lists. GET /lists
    def list_lists()
      request("GET", "/lists")
    end

    # Create a list. Scope: lists.write. POST /lists -- params: name, description
    def create_list(**params)
      request("POST", "/lists", {}, params.slice(:name, :description).transform_keys(&:to_s))
    end

    # One list's places. Scope: lists. GET /lists/{id}
    def get_list(id)
      request("GET", "/lists/#{URI.encode_www_form_component(id)}")
    end

    # Rename or describe a list made here. Scope: lists.write. PATCH /lists/{id} -- params: name, description
    def update_list(id, **params)
      request("PATCH", "/lists/#{URI.encode_www_form_component(id)}", {}, params.slice(:name, :description).transform_keys(&:to_s))
    end

    # Delete a list made here. Scope: lists.write. DELETE /lists/{id}
    def delete_list(id)
      request("DELETE", "/lists/#{URI.encode_www_form_component(id)}")
    end

    # Trips found in your history. Scope: trips. GET /trips
    def list_trips()
      request("GET", "/trips")
    end

    # Your GPS trail. Scope: location. GET /location/points -- params: from, to, limit
    def list_trail(**params)
      request("GET", "/location/points", params.slice(:from, :to, :limit).transform_keys(&:to_s))
    end

    # Every item of list_trail, following pages.
    def list_trail_all(**params, &block)
      paginate("/location/points", params.slice(:from, :to, :limit).transform_keys(&:to_s), "from", "next_from", "points", &block)
    end

    # Add points to your trail. Scope: location.write. POST /location/points -- params: points, source
    def add_trail(**params)
      request("POST", "/location/points", {}, params.slice(:points, :source).transform_keys(&:to_s))
    end

    # Every check-in, as NDJSON. Scope: checkins. GET /export/checkins.ndjson
    def export_checkins(&block)
      stream("/export/checkins.ndjson", {}, &block)
    end

    # Every place, as NDJSON. Scope: places. GET /export/places.ndjson
    def export_places(&block)
      stream("/export/places.ndjson", {}, &block)
    end

    # Your totals. Scope: stats. GET /stats -- params: privacy
    def get_stats(**params)
      request("GET", "/stats", params.slice(:privacy).transform_keys(&:to_s))
    end

    # Your haunts: most common places and when you go. Scope: stats. GET /haunts -- params: privacy, days, limit
    def get_haunts(**params)
      request("GET", "/haunts", params.slice(:privacy, :days, :limit).transform_keys(&:to_s))
    end

    # The map around a box: your layers and the community's. Scope: places. GET /map -- params: bbox, layers, privacy
    def get_map(**params)
      request("GET", "/map", params.slice(:bbox, :layers, :privacy).transform_keys(&:to_s))
    end

    # The most popular places this week, month or year. Scope: stats. GET /popular -- params: period, scope, limit, offset, privacy
    def get_popular(**params)
      request("GET", "/popular", params.slice(:period, :scope, :limit, :offset, :privacy).transform_keys(&:to_s))
    end

    # The social timeline. Scope: circles. GET /feed
    def get_feed()
      request("GET", "/feed")
    end

    # Propose a change to a check-in. Scope: proposals. POST /checkins/{id}/proposals -- params: changes, note
    def propose_checkin_change(id, **params)
      request("POST", "/checkins/#{URI.encode_www_form_component(id)}/proposals", {}, params.slice(:changes, :note).transform_keys(&:to_s))
    end

    # One place. Scope: places. GET /places/{id}
    def get_place(id)
      request("GET", "/places/#{URI.encode_www_form_component(id)}")
    end

    # Propose a correction to a place. Scope: proposals. POST /places/{id}/proposals -- params: changes, note
    def propose_place_change(id, **params)
      request("POST", "/places/#{URI.encode_www_form_component(id)}/proposals", {}, params.slice(:changes, :note).transform_keys(&:to_s))
    end

    # Your app's proposals to this member, and their answers. Scope: proposals. GET /proposals -- params: state
    def list_proposals(**params)
      request("GET", "/proposals", params.slice(:state).transform_keys(&:to_s))
    end

    # Add a place to a list. Scope: lists.write. POST /lists/{id}/places -- params: place_id, note
    def add_list_place(id, **params)
      request("POST", "/lists/#{URI.encode_www_form_component(id)}/places", {}, params.slice(:place_id, :note).transform_keys(&:to_s))
    end

    # Take a place off a list. Scope: lists.write. DELETE /lists/{id}/places/{place_id}
    def remove_list_place(id, place_id)
      request("DELETE", "/lists/#{URI.encode_www_form_component(id)}/places/#{URI.encode_www_form_component(place_id)}")
    end

    # One trip, with its check-in ids (with the checkins scope). Scope: trips. GET /trips/{id}
    def get_trip(id)
      request("GET", "/trips/#{URI.encode_www_form_component(id)}")
    end

    # Rename a trip. Scope: trips.write. PATCH /trips/{id} -- params: name
    def rename_trip(id, **params)
      request("PATCH", "/trips/#{URI.encode_www_form_component(id)}", {}, params.slice(:name).transform_keys(&:to_s))
    end

    # Days per country, year by year. Scope: stats. GET /stats/countries
    def get_country_days()
      request("GET", "/stats/countries")
    end

    # Visits found in your location history, by month. Scope: location. GET /visits -- params: month
    def list_visits(**params)
      request("GET", "/visits", params.slice(:month).transform_keys(&:to_s))
    end

    # Your circles and who is in each. Scope: circles. GET /circles
    def list_circles()
      request("GET", "/circles")
    end

    # Your privacy zones. Scope: privacy. GET /privacy-zones
    def list_privacy_zones()
      request("GET", "/privacy-zones")
    end

    # Add a privacy zone. Scope: privacy. POST /privacy-zones -- params: name, lat, lng, radius_m
    def add_privacy_zone(**params)
      request("POST", "/privacy-zones", {}, params.slice(:name, :lat, :lng, :radius_m).transform_keys(&:to_s))
    end

    # Remove a privacy zone. Scope: privacy. DELETE /privacy-zones/{id}
    def delete_privacy_zone(id)
      request("DELETE", "/privacy-zones/#{URI.encode_www_form_component(id)}")
    end

    # Your journeys and where each stands. Scope: journeys. GET /journeys
    def list_my_journeys()
      request("GET", "/journeys")
    end

  end
end
