-- Baseline: the whole schema as of migration 0021_drop_instagram (the 22 migrations before it, squashed).
-- It carries that migration's timestamp, so databases that already ran them skip it; new databases build from it.
-- The role every member statement runs as (withMember in server/db/client.ts). It can't bypass row-level
-- security, so member tables only ever show the member named by app.user_id.
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'ia_member') THEN
    CREATE ROLE ia_member NOLOGIN NOBYPASSRLS;
  END IF;
END $$;
GRANT ia_member TO CURRENT_USER;

CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public;

COMMENT ON EXTENSION pg_trgm IS 'text similarity measurement and index searching based on trigrams';

CREATE FUNCTION public.round(double precision, integer) RETURNS double precision
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    AS $_$ SELECT round($1::numeric, $2)::double precision $_$;

CREATE TABLE public.account (
    id text NOT NULL,
    account_id text NOT NULL,
    provider_id text NOT NULL,
    user_id text NOT NULL,
    access_token text,
    refresh_token text,
    id_token text,
    access_token_expires_at timestamp without time zone,
    refresh_token_expires_at timestamp without time zone,
    scope text,
    password text,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    updated_at timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.api_calls (
    user_id text DEFAULT current_setting('app.user_id'::text, true) NOT NULL,
    rid bigint NOT NULL,
    id bigint NOT NULL,
    ts double precision,
    grp text,
    method text,
    path text,
    status integer,
    remaining integer,
    lim integer
);

ALTER TABLE ONLY public.api_calls FORCE ROW LEVEL SECURITY;

ALTER TABLE public.api_calls ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.api_calls_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

ALTER TABLE public.api_calls ALTER COLUMN rid ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.api_calls_rid_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

CREATE TABLE public.app_state (
    k text NOT NULL,
    v jsonb,
    at bigint
);

CREATE TABLE public.areas (
    cc text NOT NULL,
    level text NOT NULL,
    key text NOT NULL,
    name text,
    region text,
    macro text,
    lat double precision,
    lng double precision,
    km2 double precision
);

CREATE TABLE public.atlas_countries (
    cc text NOT NULL,
    status text NOT NULL,
    at bigint NOT NULL,
    info jsonb
);

CREATE TABLE public.boundaries (
    cc text NOT NULL,
    level text NOT NULL,
    geojson jsonb NOT NULL
);

CREATE TABLE public.categories (
    user_id text DEFAULT current_setting('app.user_id'::text, true) NOT NULL,
    rid bigint NOT NULL,
    id text NOT NULL,
    name text,
    parent_id text,
    top_name text
);

ALTER TABLE ONLY public.categories FORCE ROW LEVEL SECURITY;

ALTER TABLE public.categories ALTER COLUMN rid ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.categories_rid_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

CREATE TABLE public.checkin_people (
    user_id text DEFAULT current_setting('app.user_id'::text, true) NOT NULL,
    rid bigint NOT NULL,
    checkin_id text NOT NULL,
    kind text NOT NULL,
    person_id text NOT NULL,
    first text,
    last text,
    created_at bigint,
    n integer DEFAULT 1 NOT NULL
);

ALTER TABLE ONLY public.checkin_people FORCE ROW LEVEL SECURITY;

ALTER TABLE public.checkin_people ALTER COLUMN rid ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.checkin_people_rid_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

CREATE TABLE public.checkin_stickers (
    user_id text DEFAULT current_setting('app.user_id'::text, true) NOT NULL,
    rid bigint NOT NULL,
    checkin_id text NOT NULL,
    sticker_id text NOT NULL,
    created_at bigint
);

ALTER TABLE ONLY public.checkin_stickers FORCE ROW LEVEL SECURITY;

ALTER TABLE public.checkin_stickers ALTER COLUMN rid ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.checkin_stickers_rid_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

CREATE TABLE public.checkins (
    user_id text DEFAULT current_setting('app.user_id'::text, true) NOT NULL,
    rid bigint NOT NULL,
    id text NOT NULL,
    created_at bigint,
    tz_offset integer,
    venue_id text,
    shout text,
    raw text
);

ALTER TABLE ONLY public.checkins FORCE ROW LEVEL SECURITY;

ALTER TABLE public.checkins ALTER COLUMN rid ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.checkins_rid_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

CREATE TABLE public.community_votes (
    user_id text NOT NULL,
    venue_id text NOT NULL,
    name text,
    cc text,
    state text,
    city text,
    category text,
    lat double precision,
    lng double precision,
    score double precision,
    saved integer DEFAULT 0,
    liked integer DEFAULT 0,
    visited integer DEFAULT 0,
    endorsements integer DEFAULT 0
);

CREATE TABLE public.fsq_items (
    user_id text DEFAULT current_setting('app.user_id'::text, true) NOT NULL,
    rid bigint NOT NULL,
    kind text NOT NULL,
    id text NOT NULL,
    created_at bigint,
    venue_id text,
    raw text
);

ALTER TABLE ONLY public.fsq_items FORCE ROW LEVEL SECURITY;

ALTER TABLE public.fsq_items ALTER COLUMN rid ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.fsq_items_rid_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

CREATE TABLE public.game_challenge_plays (
    id text NOT NULL,
    user_id text NOT NULL,
    score integer NOT NULL,
    detail jsonb,
    at bigint NOT NULL
);

CREATE TABLE public.game_challenges (
    id text NOT NULL,
    from_id text NOT NULL,
    game text NOT NULL,
    rounds jsonb NOT NULL,
    score integer NOT NULL,
    detail jsonb,
    created_at bigint NOT NULL
);

CREATE TABLE public.game_days (
    day text NOT NULL,
    game text NOT NULL,
    rounds jsonb NOT NULL
);

CREATE TABLE public.game_invites (
    code text NOT NULL,
    to_id text NOT NULL,
    from_id text NOT NULL,
    at bigint NOT NULL
);

CREATE TABLE public.game_players (
    code text NOT NULL,
    user_id text NOT NULL,
    score integer DEFAULT 0 NOT NULL,
    answers jsonb DEFAULT '{}'::jsonb NOT NULL,
    joined_at bigint NOT NULL,
    seen_at bigint NOT NULL
);

CREATE TABLE public.game_presence (
    user_id text NOT NULL,
    at bigint NOT NULL,
    room text
);

CREATE TABLE public.game_rooms (
    code text NOT NULL,
    host_id text NOT NULL,
    game text NOT NULL,
    rounds jsonb NOT NULL,
    state text NOT NULL,
    round integer DEFAULT 0 NOT NULL,
    round_at bigint,
    round_ms integer NOT NULL,
    created_at bigint NOT NULL
);

CREATE TABLE public.game_runs (
    id text NOT NULL,
    user_id text,
    game text NOT NULL,
    state jsonb NOT NULL,
    at bigint NOT NULL
);

CREATE TABLE public.game_scores (
    user_id text NOT NULL,
    game text NOT NULL,
    day text NOT NULL,
    score integer NOT NULL,
    detail jsonb,
    at bigint NOT NULL
);

CREATE TABLE public.gmaps_places (
    venue_id text NOT NULL,
    place_id text NOT NULL,
    at bigint NOT NULL
);

CREATE TABLE public.journal_shares (
    token text NOT NULL,
    user_id text NOT NULL,
    trip_id text NOT NULL,
    created_at bigint
);

CREATE TABLE public.kv (
    user_id text DEFAULT current_setting('app.user_id'::text, true) NOT NULL,
    rid bigint NOT NULL,
    k text NOT NULL,
    v text
);

ALTER TABLE ONLY public.kv FORCE ROW LEVEL SECURITY;

ALTER TABLE public.kv ALTER COLUMN rid ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.kv_rid_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

CREATE TABLE public.list_items (
    user_id text DEFAULT current_setting('app.user_id'::text, true) NOT NULL,
    rid bigint NOT NULL,
    list_id text NOT NULL,
    venue_id text NOT NULL,
    item_id text,
    note text,
    seen_run integer
);

ALTER TABLE ONLY public.list_items FORCE ROW LEVEL SECURITY;

ALTER TABLE public.list_items ALTER COLUMN rid ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.list_items_rid_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

CREATE TABLE public.lists (
    user_id text DEFAULT current_setting('app.user_id'::text, true) NOT NULL,
    rid bigint NOT NULL,
    id text NOT NULL,
    name text,
    description text,
    owner text,
    kind text,
    item_count integer,
    url text,
    synced_run integer,
    synced_at bigint,
    raw text
);

ALTER TABLE ONLY public.lists FORCE ROW LEVEL SECURITY;

ALTER TABLE public.lists ALTER COLUMN rid ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.lists_rid_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

CREATE TABLE public.managed_items (
    user_id text DEFAULT current_setting('app.user_id'::text, true) NOT NULL,
    rid bigint NOT NULL,
    key text NOT NULL,
    venue_id text NOT NULL,
    rank integer
);

ALTER TABLE ONLY public.managed_items FORCE ROW LEVEL SECURITY;

ALTER TABLE public.managed_items ALTER COLUMN rid ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.managed_items_rid_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

CREATE TABLE public.managed_lists (
    user_id text DEFAULT current_setting('app.user_id'::text, true) NOT NULL,
    rid bigint NOT NULL,
    key text NOT NULL,
    list_id text,
    title text,
    description text,
    kind text,
    cc text,
    region text,
    province text,
    item_count integer DEFAULT 0,
    updated_at bigint
);

ALTER TABLE ONLY public.managed_lists FORCE ROW LEVEL SECURITY;

ALTER TABLE public.managed_lists ALTER COLUMN rid ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.managed_lists_rid_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

CREATE TABLE public.media_archive (
    key text NOT NULL,
    user_id text,
    kind text NOT NULL,
    ref text NOT NULL,
    bytes integer,
    type text,
    at bigint NOT NULL
);

CREATE TABLE public.place_facts (
    venue_id text NOT NULL,
    neighborhood text,
    locality text,
    region text,
    country text,
    landmark text,
    aliases text[],
    categories text[],
    website text,
    closed text,
    sources text[] NOT NULL,
    nominatim_at bigint,
    open_at bigint,
    at bigint NOT NULL,
    search_text text
);

CREATE TABLE public.rate_hits (
    k text NOT NULL,
    win bigint NOT NULL,
    n integer NOT NULL
);

CREATE TABLE public.rate_state (
    user_id text DEFAULT current_setting('app.user_id'::text, true) NOT NULL,
    rid bigint NOT NULL,
    grp text NOT NULL,
    paused_until double precision,
    lim integer,
    remaining integer,
    updated double precision
);

ALTER TABLE ONLY public.rate_state FORCE ROW LEVEL SECURITY;

ALTER TABLE public.rate_state ALTER COLUMN rid ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.rate_state_rid_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

CREATE TABLE public.security_blocks (
    kind text NOT NULL,
    value text NOT NULL,
    until bigint,
    reason text NOT NULL,
    auto boolean DEFAULT true NOT NULL,
    created_at bigint NOT NULL,
    by text
);

CREATE TABLE public.security_events (
    id bigint NOT NULL,
    at bigint NOT NULL,
    kind text NOT NULL,
    ip text,
    user_id text,
    path text,
    detail text
);

ALTER TABLE public.security_events ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.security_events_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

CREATE TABLE public.service_quota (
    name text NOT NULL,
    period text NOT NULL,
    used integer DEFAULT 0 NOT NULL
);

CREATE TABLE public.session (
    id text NOT NULL,
    expires_at timestamp without time zone NOT NULL,
    token text NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    updated_at timestamp without time zone DEFAULT now() NOT NULL,
    ip_address text,
    user_agent text,
    impersonated_by text,
    user_id text NOT NULL
);

CREATE TABLE public.site_images (
    qid text NOT NULL,
    url text NOT NULL,
    at bigint NOT NULL
);

CREATE TABLE public.site_sources (
    source text NOT NULL,
    status text NOT NULL,
    at bigint NOT NULL,
    count integer,
    detail text
);

CREATE TABLE public.site_venues (
    collection text NOT NULL,
    site_id text NOT NULL,
    venue_id text,
    at bigint NOT NULL
);

CREATE TABLE public.sites (
    collection text NOT NULL,
    id text NOT NULL,
    source text NOT NULL,
    name text NOT NULL,
    cc text,
    state text,
    lat double precision NOT NULL,
    lng double precision NOT NULL,
    r double precision NOT NULL,
    points jsonb,
    meta jsonb
);

CREATE TABLE public.stickers (
    id text NOT NULL,
    name text,
    image text,
    type text,
    grp text,
    unlock text,
    tease text,
    bonus text,
    seen_at bigint
);

CREATE TABLE public.tasks (
    user_id text DEFAULT current_setting('app.user_id'::text, true) NOT NULL,
    rid bigint NOT NULL,
    id bigint NOT NULL,
    kind text NOT NULL,
    key text NOT NULL,
    grp text NOT NULL,
    priority integer NOT NULL,
    payload text,
    status text NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    next_at double precision DEFAULT 0 NOT NULL,
    last_error text,
    run_id integer,
    updated_at double precision
);

ALTER TABLE ONLY public.tasks FORCE ROW LEVEL SECURITY;

ALTER TABLE public.tasks ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.tasks_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

ALTER TABLE public.tasks ALTER COLUMN rid ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.tasks_rid_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

CREATE TABLE public.ui_daily (
    day text NOT NULL,
    kind text NOT NULL,
    a text NOT NULL,
    b text DEFAULT ''::text NOT NULL,
    n bigint NOT NULL
);

CREATE TABLE public.usage_daily (
    day text NOT NULL,
    metric text NOT NULL,
    n bigint NOT NULL
);

CREATE TABLE public."user" (
    id text NOT NULL,
    name text NOT NULL,
    email text NOT NULL,
    email_verified boolean DEFAULT false NOT NULL,
    image text,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    updated_at timestamp without time zone DEFAULT now() NOT NULL,
    fsq_id text,
    handle text,
    home_city text,
    is_public boolean DEFAULT true NOT NULL,
    allow_writes boolean DEFAULT false NOT NULL,
    role text DEFAULT 'pending'::text NOT NULL,
    banned boolean DEFAULT false NOT NULL,
    ban_reason text,
    ban_expires timestamp without time zone,
    decided_at bigint,
    last_seen bigint,
    last_tick bigint,
    last_daily bigint,
    sync_state text,
    sync_message text
);

CREATE TABLE public.user_cities (
    user_id text NOT NULL,
    cc text NOT NULL,
    city text NOT NULL,
    checkins integer,
    places integer,
    first_at bigint,
    last_at bigint
);

CREATE TABLE public.user_countries (
    user_id text NOT NULL,
    cc text NOT NULL,
    checkins integer,
    places integer
);

CREATE TABLE public.user_sites (
    user_id text NOT NULL,
    collection text NOT NULL,
    site_id text NOT NULL
);

CREATE TABLE public.user_stats (
    user_id text NOT NULL,
    travel_score integer,
    culture_score integer,
    interest_score integer,
    countries integer,
    regions integer,
    provinces integer,
    continents integer,
    cities integer,
    checkins integer,
    places integer,
    best_seen integer,
    best_total integer,
    km bigint,
    streak integer,
    years integer,
    first bigint,
    categories text,
    headline text,
    trips integer,
    updated_at bigint,
    checkins_year integer,
    new_places_month integer,
    category_count integer,
    us_parks integer,
    state_parks integer,
    world_parks integer,
    unesco integer,
    wonders integer,
    stickers integer
);

CREATE TABLE public.user_stickers (
    user_id text NOT NULL,
    sticker_id text NOT NULL,
    uses integer NOT NULL,
    first_at bigint,
    last_at bigint
);

CREATE TABLE public.venue_areas (
    user_id text DEFAULT current_setting('app.user_id'::text, true) NOT NULL,
    rid bigint NOT NULL,
    venue_id text NOT NULL,
    cc text,
    macro text,
    region text,
    province text
);

ALTER TABLE ONLY public.venue_areas FORCE ROW LEVEL SECURITY;

ALTER TABLE public.venue_areas ALTER COLUMN rid ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.venue_areas_rid_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

CREATE TABLE public.venues (
    user_id text DEFAULT current_setting('app.user_id'::text, true) NOT NULL,
    rid bigint NOT NULL,
    id text NOT NULL,
    name text,
    lat double precision,
    lng double precision,
    address text,
    city text,
    state text,
    state_raw text,
    state_norm_at bigint,
    postal_code text,
    cc text,
    country text,
    category_id text,
    category text,
    rating double precision,
    rating_signals integer,
    price_tier integer,
    checkins_count bigint,
    users_count bigint,
    tip_count bigint,
    url text,
    is_private integer DEFAULT 0,
    closed integer DEFAULT 0,
    raw text,
    updated_at bigint,
    score double precision
);

ALTER TABLE ONLY public.venues FORCE ROW LEVEL SECURITY;

ALTER TABLE public.venues ALTER COLUMN rid ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.venues_rid_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

CREATE TABLE public.verification (
    id text NOT NULL,
    identifier text NOT NULL,
    value text NOT NULL,
    expires_at timestamp without time zone NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    updated_at timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.writes (
    user_id text DEFAULT current_setting('app.user_id'::text, true) NOT NULL,
    rid bigint NOT NULL,
    id bigint NOT NULL,
    ts bigint,
    action text,
    list_id text,
    venue_id text,
    status text,
    detail text
);

ALTER TABLE ONLY public.writes FORCE ROW LEVEL SECURITY;

ALTER TABLE public.writes ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.writes_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

ALTER TABLE public.writes ALTER COLUMN rid ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.writes_rid_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

ALTER TABLE ONLY public.account
    ADD CONSTRAINT account_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.api_calls
    ADD CONSTRAINT api_calls_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.app_state
    ADD CONSTRAINT app_state_pkey PRIMARY KEY (k);

ALTER TABLE ONLY public.areas
    ADD CONSTRAINT areas_cc_level_key_pk PRIMARY KEY (cc, level, key);

ALTER TABLE ONLY public.atlas_countries
    ADD CONSTRAINT atlas_countries_pkey PRIMARY KEY (cc);

ALTER TABLE ONLY public.boundaries
    ADD CONSTRAINT boundaries_cc_level_pk PRIMARY KEY (cc, level);

ALTER TABLE ONLY public.categories
    ADD CONSTRAINT categories_user_id_id_pk PRIMARY KEY (user_id, id);

ALTER TABLE ONLY public.checkin_people
    ADD CONSTRAINT checkin_people_user_id_checkin_id_kind_person_id_pk PRIMARY KEY (user_id, checkin_id, kind, person_id);

ALTER TABLE ONLY public.checkin_stickers
    ADD CONSTRAINT checkin_stickers_user_id_checkin_id_pk PRIMARY KEY (user_id, checkin_id);

ALTER TABLE ONLY public.checkins
    ADD CONSTRAINT checkins_user_id_id_pk PRIMARY KEY (user_id, id);

ALTER TABLE ONLY public.community_votes
    ADD CONSTRAINT community_votes_user_id_venue_id_pk PRIMARY KEY (user_id, venue_id);

ALTER TABLE ONLY public.fsq_items
    ADD CONSTRAINT fsq_items_user_id_kind_id_pk PRIMARY KEY (user_id, kind, id);

ALTER TABLE ONLY public.game_challenge_plays
    ADD CONSTRAINT game_challenge_plays_id_user_id_pk PRIMARY KEY (id, user_id);

ALTER TABLE ONLY public.game_challenges
    ADD CONSTRAINT game_challenges_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.game_days
    ADD CONSTRAINT game_days_day_game_pk PRIMARY KEY (day, game);

ALTER TABLE ONLY public.game_invites
    ADD CONSTRAINT game_invites_code_to_id_pk PRIMARY KEY (code, to_id);

ALTER TABLE ONLY public.game_players
    ADD CONSTRAINT game_players_code_user_id_pk PRIMARY KEY (code, user_id);

ALTER TABLE ONLY public.game_presence
    ADD CONSTRAINT game_presence_pkey PRIMARY KEY (user_id);

ALTER TABLE ONLY public.game_rooms
    ADD CONSTRAINT game_rooms_pkey PRIMARY KEY (code);

ALTER TABLE ONLY public.game_runs
    ADD CONSTRAINT game_runs_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.game_scores
    ADD CONSTRAINT game_scores_user_id_game_day_pk PRIMARY KEY (user_id, game, day);

ALTER TABLE ONLY public.gmaps_places
    ADD CONSTRAINT gmaps_places_pkey PRIMARY KEY (venue_id);

ALTER TABLE ONLY public.journal_shares
    ADD CONSTRAINT journal_shares_pkey PRIMARY KEY (token);

ALTER TABLE ONLY public.journal_shares
    ADD CONSTRAINT "journal_shares_userId_tripId_unique" UNIQUE (user_id, trip_id);

ALTER TABLE ONLY public.kv
    ADD CONSTRAINT kv_user_id_k_pk PRIMARY KEY (user_id, k);

ALTER TABLE ONLY public.list_items
    ADD CONSTRAINT list_items_user_id_list_id_venue_id_pk PRIMARY KEY (user_id, list_id, venue_id);

ALTER TABLE ONLY public.lists
    ADD CONSTRAINT lists_user_id_id_pk PRIMARY KEY (user_id, id);

ALTER TABLE ONLY public.managed_items
    ADD CONSTRAINT managed_items_user_id_key_venue_id_pk PRIMARY KEY (user_id, key, venue_id);

ALTER TABLE ONLY public.managed_lists
    ADD CONSTRAINT managed_lists_user_id_key_pk PRIMARY KEY (user_id, key);

ALTER TABLE ONLY public.media_archive
    ADD CONSTRAINT media_archive_pkey PRIMARY KEY (key);

ALTER TABLE ONLY public.place_facts
    ADD CONSTRAINT place_facts_pkey PRIMARY KEY (venue_id);

ALTER TABLE ONLY public.rate_hits
    ADD CONSTRAINT rate_hits_k_win_pk PRIMARY KEY (k, win);

ALTER TABLE ONLY public.rate_state
    ADD CONSTRAINT rate_state_user_id_grp_pk PRIMARY KEY (user_id, grp);

ALTER TABLE ONLY public.security_blocks
    ADD CONSTRAINT security_blocks_kind_value_pk PRIMARY KEY (kind, value);

ALTER TABLE ONLY public.security_events
    ADD CONSTRAINT security_events_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.service_quota
    ADD CONSTRAINT service_quota_name_period_pk PRIMARY KEY (name, period);

ALTER TABLE ONLY public.session
    ADD CONSTRAINT session_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.session
    ADD CONSTRAINT session_token_unique UNIQUE (token);

ALTER TABLE ONLY public.site_images
    ADD CONSTRAINT site_images_pkey PRIMARY KEY (qid);

ALTER TABLE ONLY public.site_sources
    ADD CONSTRAINT site_sources_pkey PRIMARY KEY (source);

ALTER TABLE ONLY public.site_venues
    ADD CONSTRAINT site_venues_collection_site_id_pk PRIMARY KEY (collection, site_id);

ALTER TABLE ONLY public.sites
    ADD CONSTRAINT sites_collection_id_pk PRIMARY KEY (collection, id);

ALTER TABLE ONLY public.stickers
    ADD CONSTRAINT stickers_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.tasks
    ADD CONSTRAINT tasks_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.tasks
    ADD CONSTRAINT "tasks_userId_kind_key_unique" UNIQUE (user_id, kind, key);

ALTER TABLE ONLY public.ui_daily
    ADD CONSTRAINT ui_daily_day_kind_a_b_pk PRIMARY KEY (day, kind, a, b);

ALTER TABLE ONLY public.usage_daily
    ADD CONSTRAINT usage_daily_day_metric_pk PRIMARY KEY (day, metric);

ALTER TABLE ONLY public.user_cities
    ADD CONSTRAINT user_cities_user_id_cc_city_pk PRIMARY KEY (user_id, cc, city);

ALTER TABLE ONLY public.user_countries
    ADD CONSTRAINT user_countries_user_id_cc_pk PRIMARY KEY (user_id, cc);

ALTER TABLE ONLY public."user"
    ADD CONSTRAINT user_email_unique UNIQUE (email);

ALTER TABLE ONLY public."user"
    ADD CONSTRAINT "user_fsqId_unique" UNIQUE (fsq_id);

ALTER TABLE ONLY public."user"
    ADD CONSTRAINT user_handle_unique UNIQUE (handle);

ALTER TABLE ONLY public."user"
    ADD CONSTRAINT user_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.user_sites
    ADD CONSTRAINT user_sites_user_id_collection_site_id_pk PRIMARY KEY (user_id, collection, site_id);

ALTER TABLE ONLY public.user_stats
    ADD CONSTRAINT user_stats_pkey PRIMARY KEY (user_id);

ALTER TABLE ONLY public.user_stickers
    ADD CONSTRAINT user_stickers_user_id_sticker_id_pk PRIMARY KEY (user_id, sticker_id);

ALTER TABLE ONLY public.venue_areas
    ADD CONSTRAINT venue_areas_user_id_venue_id_pk PRIMARY KEY (user_id, venue_id);

ALTER TABLE ONLY public.venues
    ADD CONSTRAINT venues_user_id_id_pk PRIMARY KEY (user_id, id);

ALTER TABLE ONLY public.verification
    ADD CONSTRAINT verification_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.writes
    ADD CONSTRAINT writes_pkey PRIMARY KEY (id);

CREATE INDEX account_user_id_index ON public.account USING btree (user_id);

CREATE INDEX api_calls_user_id_grp_ts_index ON public.api_calls USING btree (user_id, grp, ts);

CREATE INDEX checkin_people_user_id_kind_person_id_index ON public.checkin_people USING btree (user_id, kind, person_id);

CREATE INDEX checkin_stickers_user_id_sticker_id_index ON public.checkin_stickers USING btree (user_id, sticker_id);

CREATE INDEX checkins_user_id_created_at_index ON public.checkins USING btree (user_id, created_at);

CREATE INDEX checkins_user_id_venue_id_index ON public.checkins USING btree (user_id, venue_id);

CREATE INDEX community_votes_cc_state_index ON public.community_votes USING btree (cc, state);

CREATE INDEX community_votes_venue_id_index ON public.community_votes USING btree (venue_id);

CREATE INDEX fsq_items_user_id_kind_created_at_index ON public.fsq_items USING btree (user_id, kind, created_at);

CREATE INDEX game_rooms_created_at_index ON public.game_rooms USING btree (created_at);

CREATE INDEX game_runs_at_index ON public.game_runs USING btree (at);

CREATE INDEX game_scores_game_day_score_index ON public.game_scores USING btree (game, day, score);

CREATE INDEX list_items_user_id_venue_id_index ON public.list_items USING btree (user_id, venue_id);

CREATE INDEX lists_name_trgm ON public.lists USING gin (name public.gin_trgm_ops);

CREATE INDEX media_archive_kind_ref_index ON public.media_archive USING btree (kind, ref);

CREATE INDEX place_facts_fts ON public.place_facts USING gin (to_tsvector('simple'::regconfig, COALESCE(search_text, ''::text)));

CREATE INDEX rate_hits_win_index ON public.rate_hits USING btree (win);

CREATE INDEX security_events_at_index ON public.security_events USING btree (at);

CREATE INDEX security_events_ip_at_index ON public.security_events USING btree (ip, at);

CREATE INDEX session_user_id_index ON public.session USING btree (user_id);

CREATE INDEX sites_collection_cc_state_index ON public.sites USING btree (collection, cc, state);

CREATE INDEX sites_name_trgm ON public.sites USING gin (name public.gin_trgm_ops);

CREATE INDEX sites_source_index ON public.sites USING btree (source);

CREATE INDEX tasks_user_id_status_priority_next_at_index ON public.tasks USING btree (user_id, status, priority, next_at);

CREATE INDEX user_cities_cc_city_index ON public.user_cities USING btree (cc, city);

CREATE INDEX user_handle_trgm ON public."user" USING gin (handle public.gin_trgm_ops);

CREATE INDEX user_name_trgm ON public."user" USING gin (name public.gin_trgm_ops);

CREATE INDEX user_sites_collection_site_id_index ON public.user_sites USING btree (collection, site_id);

CREATE INDEX user_stickers_sticker_id_index ON public.user_stickers USING btree (sticker_id);

CREATE INDEX venue_areas_user_id_cc_region_province_index ON public.venue_areas USING btree (user_id, cc, region, province);

CREATE INDEX venues_name_trgm ON public.venues USING gin (name public.gin_trgm_ops);

CREATE INDEX venues_user_id_cc_index ON public.venues USING btree (user_id, cc);

CREATE INDEX venues_user_id_rating_index ON public.venues USING btree (user_id, rating);

CREATE INDEX verification_identifier_index ON public.verification USING btree (identifier);

CREATE INDEX writes_user_id_id_index ON public.writes USING btree (user_id, id);

ALTER TABLE ONLY public.account
    ADD CONSTRAINT account_user_id_user_id_fk FOREIGN KEY (user_id) REFERENCES public."user"(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.api_calls
    ADD CONSTRAINT api_calls_user_id_user_id_fk FOREIGN KEY (user_id) REFERENCES public."user"(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.categories
    ADD CONSTRAINT categories_user_id_user_id_fk FOREIGN KEY (user_id) REFERENCES public."user"(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.checkin_people
    ADD CONSTRAINT checkin_people_user_id_user_id_fk FOREIGN KEY (user_id) REFERENCES public."user"(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.checkin_stickers
    ADD CONSTRAINT checkin_stickers_user_id_user_id_fk FOREIGN KEY (user_id) REFERENCES public."user"(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.checkins
    ADD CONSTRAINT checkins_user_id_user_id_fk FOREIGN KEY (user_id) REFERENCES public."user"(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.community_votes
    ADD CONSTRAINT community_votes_user_id_user_id_fk FOREIGN KEY (user_id) REFERENCES public."user"(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.fsq_items
    ADD CONSTRAINT fsq_items_user_id_user_id_fk FOREIGN KEY (user_id) REFERENCES public."user"(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.game_challenge_plays
    ADD CONSTRAINT game_challenge_plays_id_game_challenges_id_fk FOREIGN KEY (id) REFERENCES public.game_challenges(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.game_challenge_plays
    ADD CONSTRAINT game_challenge_plays_user_id_user_id_fk FOREIGN KEY (user_id) REFERENCES public."user"(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.game_challenges
    ADD CONSTRAINT game_challenges_from_id_user_id_fk FOREIGN KEY (from_id) REFERENCES public."user"(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.game_invites
    ADD CONSTRAINT game_invites_code_game_rooms_code_fk FOREIGN KEY (code) REFERENCES public.game_rooms(code) ON DELETE CASCADE;

ALTER TABLE ONLY public.game_invites
    ADD CONSTRAINT game_invites_from_id_user_id_fk FOREIGN KEY (from_id) REFERENCES public."user"(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.game_invites
    ADD CONSTRAINT game_invites_to_id_user_id_fk FOREIGN KEY (to_id) REFERENCES public."user"(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.game_players
    ADD CONSTRAINT game_players_code_game_rooms_code_fk FOREIGN KEY (code) REFERENCES public.game_rooms(code) ON DELETE CASCADE;

ALTER TABLE ONLY public.game_players
    ADD CONSTRAINT game_players_user_id_user_id_fk FOREIGN KEY (user_id) REFERENCES public."user"(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.game_presence
    ADD CONSTRAINT game_presence_user_id_user_id_fk FOREIGN KEY (user_id) REFERENCES public."user"(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.game_rooms
    ADD CONSTRAINT game_rooms_host_id_user_id_fk FOREIGN KEY (host_id) REFERENCES public."user"(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.game_runs
    ADD CONSTRAINT game_runs_user_id_user_id_fk FOREIGN KEY (user_id) REFERENCES public."user"(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.game_scores
    ADD CONSTRAINT game_scores_user_id_user_id_fk FOREIGN KEY (user_id) REFERENCES public."user"(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.journal_shares
    ADD CONSTRAINT journal_shares_user_id_user_id_fk FOREIGN KEY (user_id) REFERENCES public."user"(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.kv
    ADD CONSTRAINT kv_user_id_user_id_fk FOREIGN KEY (user_id) REFERENCES public."user"(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.list_items
    ADD CONSTRAINT list_items_user_id_user_id_fk FOREIGN KEY (user_id) REFERENCES public."user"(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.lists
    ADD CONSTRAINT lists_user_id_user_id_fk FOREIGN KEY (user_id) REFERENCES public."user"(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.managed_items
    ADD CONSTRAINT managed_items_user_id_user_id_fk FOREIGN KEY (user_id) REFERENCES public."user"(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.managed_lists
    ADD CONSTRAINT managed_lists_user_id_user_id_fk FOREIGN KEY (user_id) REFERENCES public."user"(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.rate_state
    ADD CONSTRAINT rate_state_user_id_user_id_fk FOREIGN KEY (user_id) REFERENCES public."user"(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.session
    ADD CONSTRAINT session_user_id_user_id_fk FOREIGN KEY (user_id) REFERENCES public."user"(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.tasks
    ADD CONSTRAINT tasks_user_id_user_id_fk FOREIGN KEY (user_id) REFERENCES public."user"(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.user_cities
    ADD CONSTRAINT user_cities_user_id_user_id_fk FOREIGN KEY (user_id) REFERENCES public."user"(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.user_countries
    ADD CONSTRAINT user_countries_user_id_user_id_fk FOREIGN KEY (user_id) REFERENCES public."user"(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.user_sites
    ADD CONSTRAINT user_sites_user_id_user_id_fk FOREIGN KEY (user_id) REFERENCES public."user"(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.user_stats
    ADD CONSTRAINT user_stats_user_id_user_id_fk FOREIGN KEY (user_id) REFERENCES public."user"(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.user_stickers
    ADD CONSTRAINT user_stickers_user_id_user_id_fk FOREIGN KEY (user_id) REFERENCES public."user"(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.venue_areas
    ADD CONSTRAINT venue_areas_user_id_user_id_fk FOREIGN KEY (user_id) REFERENCES public."user"(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.venues
    ADD CONSTRAINT venues_user_id_user_id_fk FOREIGN KEY (user_id) REFERENCES public."user"(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.writes
    ADD CONSTRAINT writes_user_id_user_id_fk FOREIGN KEY (user_id) REFERENCES public."user"(id) ON DELETE CASCADE;

ALTER TABLE public.api_calls ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.checkin_people ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.checkin_stickers ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.checkins ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.fsq_items ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.kv ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.list_items ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.lists ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.managed_items ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.managed_lists ENABLE ROW LEVEL SECURITY;

CREATE POLICY member_rows ON public.api_calls TO ia_member USING ((user_id = current_setting('app.user_id'::text, true))) WITH CHECK ((user_id = current_setting('app.user_id'::text, true)));

CREATE POLICY member_rows ON public.categories TO ia_member USING ((user_id = current_setting('app.user_id'::text, true))) WITH CHECK ((user_id = current_setting('app.user_id'::text, true)));

CREATE POLICY member_rows ON public.checkin_people TO ia_member USING ((user_id = current_setting('app.user_id'::text, true))) WITH CHECK ((user_id = current_setting('app.user_id'::text, true)));

CREATE POLICY member_rows ON public.checkin_stickers TO ia_member USING ((user_id = current_setting('app.user_id'::text, true))) WITH CHECK ((user_id = current_setting('app.user_id'::text, true)));

CREATE POLICY member_rows ON public.checkins TO ia_member USING ((user_id = current_setting('app.user_id'::text, true))) WITH CHECK ((user_id = current_setting('app.user_id'::text, true)));

CREATE POLICY member_rows ON public.fsq_items TO ia_member USING ((user_id = current_setting('app.user_id'::text, true))) WITH CHECK ((user_id = current_setting('app.user_id'::text, true)));

CREATE POLICY member_rows ON public.kv TO ia_member USING ((user_id = current_setting('app.user_id'::text, true))) WITH CHECK ((user_id = current_setting('app.user_id'::text, true)));

CREATE POLICY member_rows ON public.list_items TO ia_member USING ((user_id = current_setting('app.user_id'::text, true))) WITH CHECK ((user_id = current_setting('app.user_id'::text, true)));

CREATE POLICY member_rows ON public.lists TO ia_member USING ((user_id = current_setting('app.user_id'::text, true))) WITH CHECK ((user_id = current_setting('app.user_id'::text, true)));

CREATE POLICY member_rows ON public.managed_items TO ia_member USING ((user_id = current_setting('app.user_id'::text, true))) WITH CHECK ((user_id = current_setting('app.user_id'::text, true)));

CREATE POLICY member_rows ON public.managed_lists TO ia_member USING ((user_id = current_setting('app.user_id'::text, true))) WITH CHECK ((user_id = current_setting('app.user_id'::text, true)));

CREATE POLICY member_rows ON public.rate_state TO ia_member USING ((user_id = current_setting('app.user_id'::text, true))) WITH CHECK ((user_id = current_setting('app.user_id'::text, true)));

CREATE POLICY member_rows ON public.tasks TO ia_member USING ((user_id = current_setting('app.user_id'::text, true))) WITH CHECK ((user_id = current_setting('app.user_id'::text, true)));

CREATE POLICY member_rows ON public.venue_areas TO ia_member USING ((user_id = current_setting('app.user_id'::text, true))) WITH CHECK ((user_id = current_setting('app.user_id'::text, true)));

CREATE POLICY member_rows ON public.venues TO ia_member USING ((user_id = current_setting('app.user_id'::text, true))) WITH CHECK ((user_id = current_setting('app.user_id'::text, true)));

CREATE POLICY member_rows ON public.writes TO ia_member USING ((user_id = current_setting('app.user_id'::text, true))) WITH CHECK ((user_id = current_setting('app.user_id'::text, true)));

ALTER TABLE public.rate_state ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.venue_areas ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.venues ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.writes ENABLE ROW LEVEL SECURITY;

GRANT USAGE ON SCHEMA public TO ia_member;

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.api_calls TO ia_member;

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.areas TO ia_member;

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.atlas_countries TO ia_member;

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.boundaries TO ia_member;

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.categories TO ia_member;

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.checkin_people TO ia_member;

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.checkin_stickers TO ia_member;

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.checkins TO ia_member;

GRANT SELECT ON TABLE public.community_votes TO ia_member;

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.fsq_items TO ia_member;

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.kv TO ia_member;

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.list_items TO ia_member;

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.lists TO ia_member;

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.managed_items TO ia_member;

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.managed_lists TO ia_member;

GRANT SELECT ON TABLE public.place_facts TO ia_member;

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.rate_state TO ia_member;

GRANT SELECT,INSERT,UPDATE ON TABLE public.service_quota TO ia_member;

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.site_sources TO ia_member;

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.site_venues TO ia_member;

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.sites TO ia_member;

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.stickers TO ia_member;

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.tasks TO ia_member;

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.venue_areas TO ia_member;

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.venues TO ia_member;

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.writes TO ia_member;
