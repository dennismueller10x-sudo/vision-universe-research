-- =============================================================================
-- VISION UNIVERSE — Analysten-Ratings (Benzinga ueber Firecrawl Alexandria, Owner-Freigabe 22.12.2026)
--
-- Benzinga Schedule C-1.1.0: Ratings nur im eingeloggten Produkt, kein KI-Training, keine Rohdaten sammeln oder
-- weitergeben, nur speichern, was das Produkt braucht. Deshalb:
--   * Die Tabelle ist fuer Browser-Rollen gesperrt (anon und authenticated haben KEIN Recht auf die Tabelle).
--   * Angemeldete lesen nur ueber analyst_ratings_for(<Ticker>): ein Titel, hoechstens 12 Monate, nur die Felder der
--     Anzeige. Der Worker (workers/vu-account/src/analysts.mjs) ruft sie mit dem Nutzer-JWT auf.
--   * Schreiben nur der Betrieb (service_role) ueber analyst_ratings_ingest; der Abgleich liefert ueber den Worker an
--     (scripts/firecrawl/benzinga-ratings-sync.mjs, Workflow benzinga-ratings.yml).
--   * Gespeichert werden nur Felder der Anzeige (Bank, Aktion, Einstufung alt/neu, Kursziel alt/neu, Datum); keine
--     Analystennamen, Notizen, Links oder Trefferquoten. Aelter als 400 Tage wird beim Anliefern geloescht.
--   * analyst_sync_log haelt nur Zaehlungen (Credits, Zeilen) fuer den Monatsdeckel.
-- Nur neue Objekte; keine bestehende Tabelle, Funktion oder Zeile aendert sich.
-- =============================================================================

create table public.analyst_ratings (
  id              text primary key check (id ~ '^[A-Za-z0-9_-]{1,64}$'),
  ticker          text not null check (ticker ~ '^[A-Z0-9][A-Z0-9.\-]{0,11}$'),
  exchange        text check (exchange is null or length(exchange) <= 16),
  rating_date     date not null,
  rating_time     text check (rating_time is null or rating_time ~ '^[0-9]{2}:[0-9]{2}(:[0-9]{2})?$'),
  firm            text check (firm is null or length(firm) <= 120),
  firm_id         text check (firm_id is null or length(firm_id) <= 64),
  action_company  text check (action_company is null or length(action_company) <= 40),
  action_pt       text check (action_pt is null or length(action_pt) <= 40),
  rating_prior    text check (rating_prior is null or length(rating_prior) <= 40),
  rating_current  text check (rating_current is null or length(rating_current) <= 40),
  pt_prior        numeric(14, 4) check (pt_prior is null or pt_prior > 0),
  pt_current      numeric(14, 4) check (pt_current is null or pt_current > 0),
  currency        text check (currency is null or currency ~ '^[A-Z]{3}$'),
  updated_unix    bigint not null default 0,
  fetched_at      timestamptz not null default now()
);
create index analyst_ratings_ticker_date on public.analyst_ratings (ticker, rating_date desc);
create index analyst_ratings_updated on public.analyst_ratings (updated_unix);

alter table public.analyst_ratings enable row level security;
revoke all on public.analyst_ratings from anon, authenticated;
grant all on public.analyst_ratings to service_role;

create table public.analyst_sync_log (
  id           bigint generated always as identity primary key,
  kind         text not null check (kind in ('delta', 'fill')),
  credits      integer not null check (credits >= 0 and credits <= 5000),
  rows_in      integer not null default 0 check (rows_in >= 0),
  max_updated  bigint,
  created_at   timestamptz not null default now()
);
alter table public.analyst_sync_log enable row level security;
revoke all on public.analyst_sync_log from anon, authenticated;
grant all on public.analyst_sync_log to service_role;

-- ---------------------------------------------------------------------------
-- Anliefern (Betrieb): Upsert je Benzinga-id, danach Aufbewahrung 400 Tage.
-- p_rows: [{id, ticker, exchange, date, time, firm, firm_id, action_company, action_pt, rating_prior, rating_current,
--          pt_prior, pt_current, currency, updated}]; Kursziele kommen als Text und werden hier zu Zahlen.
-- ---------------------------------------------------------------------------
create function public.analyst_num(p text)
returns numeric language sql immutable set search_path = '' as $$
  select case when p ~ '^\s*[0-9]+(\.[0-9]+)?\s*$' and p::numeric > 0 and p::numeric < 1e9 then round(p::numeric, 4) end
$$;

create function public.analyst_ratings_ingest(p_rows jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 2000 then
    raise exception 'ANALYST_ROWS_INVALID' using errcode = 'P0001';
  end if;
  insert into public.analyst_ratings as t (id, ticker, exchange, rating_date, rating_time, firm, firm_id, action_company, action_pt,
    rating_prior, rating_current, pt_prior, pt_current, currency, updated_unix, fetched_at)
  select r.id, upper(r.ticker), nullif(r.exchange, ''), r.date::date, nullif(r.time, ''), nullif(r.firm, ''), nullif(r.firm_id, ''),
         nullif(r.action_company, ''), nullif(r.action_pt, ''), nullif(r.rating_prior, ''), nullif(r.rating_current, ''),
         public.analyst_num(r.pt_prior), public.analyst_num(r.pt_current), nullif(upper(r.currency), ''), coalesce(r.updated, 0), now()
    from jsonb_to_recordset(p_rows) as r(id text, ticker text, exchange text, date text, time text, firm text, firm_id text,
         action_company text, action_pt text, rating_prior text, rating_current text, pt_prior text, pt_current text,
         currency text, updated bigint)
   where r.id is not null and r.ticker is not null and r.date ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
     and r.date::date >= current_date - 400
  on conflict (id) do update set ticker = excluded.ticker, exchange = excluded.exchange, rating_date = excluded.rating_date,
    rating_time = excluded.rating_time, firm = excluded.firm, firm_id = excluded.firm_id, action_company = excluded.action_company,
    action_pt = excluded.action_pt, rating_prior = excluded.rating_prior, rating_current = excluded.rating_current,
    pt_prior = excluded.pt_prior, pt_current = excluded.pt_current, currency = excluded.currency,
    updated_unix = excluded.updated_unix, fetched_at = excluded.fetched_at
   where t.updated_unix <= excluded.updated_unix;
  get diagnostics n = row_count;
  delete from public.analyst_ratings where rating_date < current_date - 400;
  return n;
end $$;

-- Lauf verbuchen (Credits je Lauf, fuer den Monatsdeckel) und Zustand lesen.
create function public.analyst_sync_state()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'monthDelta', coalesce((select sum(credits) from public.analyst_sync_log where kind = 'delta' and created_at >= date_trunc('month', now())), 0),
    'monthFill', coalesce((select sum(credits) from public.analyst_sync_log where kind = 'fill' and created_at >= date_trunc('month', now())), 0),
    'fillTotal', coalesce((select sum(credits) from public.analyst_sync_log where kind = 'fill'), 0),
    'maxUpdated', (select max(max_updated) from public.analyst_sync_log),
    'rows', (select count(*) from public.analyst_ratings),
    'tickers', (select count(distinct ticker) from public.analyst_ratings),
    'lastRunAt', (select max(created_at) from public.analyst_sync_log))
$$;

create function public.analyst_sync_record(p_kind text, p_credits integer, p_rows integer, p_max_updated bigint)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  insert into public.analyst_sync_log (kind, credits, rows_in, max_updated) values (p_kind, p_credits, coalesce(p_rows, 0), p_max_updated);
  return public.analyst_sync_state();
end $$;

-- Abdeckung: wie viele der genannten Titel haben in 12 Monaten mindestens ein Rating (nur Zahl).
create function public.analyst_coverage(p_tickers text[])
returns integer language sql stable security definer set search_path = '' as $$
  select count(distinct r.ticker)::int from public.analyst_ratings r
   where r.ticker = any (p_tickers) and r.rating_date >= current_date - 365
$$;

-- ---------------------------------------------------------------------------
-- Lesen (angemeldet): ein Titel, 12 Monate, nur Felder der Anzeige, hoechstens 300 Meldungen.
-- ---------------------------------------------------------------------------
create function public.analyst_ratings_for(p_ticker text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then raise exception 'ANALYSTS_LOGIN_REQUIRED' using errcode = 'P0001'; end if;
  if p_ticker is null or p_ticker !~ '^[A-Z0-9][A-Z0-9.\-]{0,11}$' then raise exception 'TICKER_INVALID' using errcode = 'P0001'; end if;
  return coalesce((select jsonb_agg(x.j order by x.d desc, x.t desc nulls last) from (
    select r.rating_date as d, r.rating_time as t, jsonb_build_object('date', r.rating_date, 'firm', r.firm, 'firmId', r.firm_id,
      'action', r.action_company, 'actionPt', r.action_pt, 'ratingPrior', r.rating_prior, 'rating', r.rating_current,
      'ptPrior', r.pt_prior, 'pt', r.pt_current, 'currency', r.currency) as j
      from public.analyst_ratings r
     where r.ticker = p_ticker and r.rating_date >= current_date - 365
     order by r.rating_date desc, r.rating_time desc nulls last limit 300) x), '[]'::jsonb);
end $$;

revoke all on function public.analyst_num(text), public.analyst_ratings_ingest(jsonb), public.analyst_sync_state(),
  public.analyst_sync_record(text, integer, integer, bigint), public.analyst_coverage(text[]), public.analyst_ratings_for(text)
  from public, anon, authenticated;
grant execute on function public.analyst_num(text), public.analyst_ratings_ingest(jsonb), public.analyst_sync_state(),
  public.analyst_sync_record(text, integer, integer, bigint), public.analyst_coverage(text[]) to service_role;
grant execute on function public.analyst_ratings_for(text) to authenticated, service_role;
