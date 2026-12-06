-- =============================================================================
-- VISION UNIVERSE — Alarme zustellbar: E-Mail-Sammelmail und Kursschwellen (Owner 29.11.2026)
--
-- VORBEREITET, NICHT AUSGEROLLT. Diese Datei liegt bewusst NICHT in supabase/migrations/: dort spielt
-- account-production-auto.yml jede neue Datei nach dem Merge automatisch in die Produktion ein. Die E-Mail-Abnahme
-- (docs/accounts/BREVO.md, Abschnitt C) steht aus. Einschalten in EINEM PR nach der Abnahme: diese Datei als
-- supabase/migrations/<Zeitstempel nach der letzten Migration>_watchlist_alerts.sql verschieben,
-- VU_WATCHLIST_ALERTS_ENABLED = "true" (workers/vu-account/wrangler.toml) und ALARME_KONTO = true (konto/alarme.js).
-- Die SQL-Tests (scripts/account/sql-tests.mjs) spielen supabase/prepared/ nach den Migrationen in die Testdatenbank ein.
--
-- Inhalt (nur neue Objekte; keine bestehende Tabelle, Funktion oder Zeile aendert sich, push_claim_daily bleibt):
--   alert_email_settings  je Konto: welche Alarm-Arten per E-Mail kommen (ausdruecklicher Wunsch mit Zeitpunkt und
--                         Textfassung; getrennt vom Newsletter billing.marketing_consents). Vorgabe: nichts.
--   alert_email_log       Versandnachweis je Konto und Tag (hoechstens eine Sammelmail je UTC-Tag; Reservierung VOR
--                         dem Versand, kein Wiederholen bei unklarem Stand). Keine Adresse, kein Inhalt; 90 Tage.
--   price_thresholds      frei waehlbare Kursschwellen je Watchlist-Titel („Kurs ueber X“ / „Kurs unter X“ zum
--                         veroeffentlichten Tagesschluss). Loest einmal aus und ruht, bis das Konto sie wieder aktiviert.
--   alert_plan_limits     Grenze der Kursschwellen je Tarif (Early Access: free = plus = pro, wie 20261028000200).
-- Der Worker (src/alerts.mjs) entscheidet, ob eine Schwelle erreicht ist (veroeffentlichter Schluss aus der
-- Watchlist-Uebersicht, ADR-002); die Datenbank haelt nur den Zustand und schuetzt ihn (aktiv, Stichtag, Eigentum).
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Zustellweg E-Mail je Alarm-Art
-- ---------------------------------------------------------------------------
create function public.alert_email_types_valid(p jsonb)
returns boolean language sql immutable set search_path = '' as $$
  select jsonb_typeof(p) = 'object'
     and not exists (
       select 1 from jsonb_each(p) e
        where e.key not in ('PRICE_EVENT', 'PRICE_MOVE', 'EARNINGS', 'FUND_13F', 'ELLIOTT_CHANGE', 'SUPERTRADER_SIGNAL',
                            'QUANT_CHANGE', 'PRICE_THRESHOLD')
           or jsonb_typeof(e.value) <> 'boolean')
$$;
create function public.alert_email_any(p jsonb)
returns boolean language sql immutable set search_path = '' as $$
  select exists (select 1 from jsonb_each(p) e where e.value = 'true'::jsonb)
$$;

create table public.alert_email_settings (
  user_id         uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  types           jsonb not null default '{}'::jsonb,
  consent_version text check (consent_version is null or consent_version ~ '^vu-alarm-mail-v[0-9]{1,3}$'),
  consented_at    timestamptz,
  unsubscribed_at timestamptz,
  updated_at      timestamptz not null default now(),
  constraint alert_email_settings_types_valid check (public.alert_email_types_valid(types))
);

-- Zeitpunkte setzt die Datenbank, nicht der Client: Der Wunsch (consented_at) gilt ab dem Einschalten der ersten Art
-- bzw. einer neuen Textfassung; ohne Textfassung kann keine Art eingeschaltet werden.
create function public.alert_email_settings_stamp()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.updated_at := now();
  if (select auth.uid()) is null then return new; end if;  -- Betrieb (Abmeldelink): setzt seine Felder selbst
  if new.user_id is distinct from (select auth.uid()) then
    raise exception 'ALERT_SETTINGS_NOT_OWNED' using errcode = 'P0001';
  end if;
  if public.alert_email_any(new.types) then
    if new.consent_version is null then raise exception 'ALERT_CONSENT_REQUIRED' using errcode = 'P0001'; end if;
    if tg_op = 'INSERT' or not public.alert_email_any(old.types) or old.consent_version is distinct from new.consent_version
       or old.consented_at is null then
      new.consented_at := now();
    else
      new.consented_at := old.consented_at;
    end if;
    new.unsubscribed_at := null;
  else
    new.consented_at := case when tg_op = 'UPDATE' then old.consented_at end;
    new.unsubscribed_at := case when tg_op = 'UPDATE' then old.unsubscribed_at end;
  end if;
  return new;
end $$;
create trigger alert_email_settings_stamp before insert or update on public.alert_email_settings
  for each row execute function public.alert_email_settings_stamp();

alter table public.alert_email_settings enable row level security;
revoke all on public.alert_email_settings from anon, authenticated;
grant select on public.alert_email_settings to authenticated;
grant insert (user_id, types, consent_version), update (types, consent_version) on public.alert_email_settings to authenticated;
grant all on public.alert_email_settings to service_role;
create policy alert_email_settings_select_own on public.alert_email_settings for select to authenticated
  using ((select auth.uid()) = user_id);
create policy alert_email_settings_insert_own on public.alert_email_settings for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy alert_email_settings_update_own on public.alert_email_settings for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create function public.alert_email_set(p_types jsonb, p_version text)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare v_user uuid := (select auth.uid()); v_row public.alert_email_settings;
begin
  if v_user is null then raise exception 'NOT_AUTHENTICATED' using errcode = '42501'; end if;
  if p_types is null or not public.alert_email_types_valid(p_types) then raise exception 'ALERT_TYPES_INVALID' using errcode = '22023'; end if;
  insert into public.alert_email_settings (user_id, types, consent_version) values (v_user, p_types, p_version)
  on conflict (user_id) do update set types = excluded.types, consent_version = excluded.consent_version
  returning * into v_row;
  return jsonb_build_object('types', v_row.types, 'consentVersion', v_row.consent_version, 'consentedAt', v_row.consented_at,
    'unsubscribedAt', v_row.unsubscribed_at);
end $$;

-- Abmeldelink in der Mail (ohne Anmeldung): nur der Worker, nachdem er die Signatur des Links geprueft hat.
create function public.alert_email_unsubscribe(p_user uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_count integer;
begin
  update public.alert_email_settings set types = '{}'::jsonb, unsubscribed_at = now() where user_id = p_user;
  get diagnostics v_count = row_count;
  return v_count = 1;
end $$;

revoke all on function public.alert_email_types_valid(jsonb), public.alert_email_any(jsonb), public.alert_email_settings_stamp(),
  public.alert_email_set(jsonb, text), public.alert_email_unsubscribe(uuid) from public, anon;
revoke all on function public.alert_email_settings_stamp(), public.alert_email_unsubscribe(uuid) from authenticated;
grant execute on function public.alert_email_types_valid(jsonb), public.alert_email_any(jsonb) to authenticated, service_role;
grant execute on function public.alert_email_set(jsonb, text) to authenticated, service_role;
grant execute on function public.alert_email_unsubscribe(uuid) to service_role;

-- ---------------------------------------------------------------------------
-- Kursschwellen je Watchlist-Titel
-- ---------------------------------------------------------------------------
create table public.alert_plan_limits (
  plan_id          text primary key references public.plans (id) on delete cascade,
  price_thresholds integer not null check (price_thresholds >= 0)
);
alter table public.alert_plan_limits enable row level security;
revoke all on public.alert_plan_limits from anon, authenticated;
grant select on public.alert_plan_limits to authenticated;
grant all on public.alert_plan_limits to service_role;
create policy alert_plan_limits_read on public.alert_plan_limits for select to authenticated using (true);
-- Early Access: derselbe Umfang in allen Tarifen (20261028000200_free_pro.sql). Spaetere Varianten aendern nur diese Zeilen.
insert into public.alert_plan_limits (plan_id, price_thresholds)
select p.id, 100 from public.plans p where p.id in ('free', 'plus', 'pro');

create table public.price_thresholds (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null default auth.uid() references auth.users (id) on delete cascade,
  instrument_id   text not null check (instrument_id ~ '^vu_[a-f0-9]{6,32}$'),
  ticker          text not null check (ticker ~ '^[A-Z0-9.\-]{1,24}$'),
  direction       text not null check (direction in ('above', 'below')),
  threshold       numeric(12, 4) not null check (threshold > 0 and threshold <= 1000000),
  currency        text not null check (currency ~ '^[A-Z]{3}$'),
  active          boolean not null default true,
  -- Stichtag des letzten Schlusses, gegen den schon geprueft wurde: nur ein spaeterer Schluss kann ausloesen.
  checked_date    date,
  triggered_at    timestamptz,
  triggered_close numeric(14, 4),
  triggered_date  date,
  mailed_at       timestamptz,
  created_at      timestamptz not null default now(),
  unique (user_id, instrument_id, direction, threshold)
);
create index price_thresholds_user on public.price_thresholds (user_id, created_at desc);
create index price_thresholds_active on public.price_thresholds (ticker, instrument_id) where active;

-- Eigentum, Watchlist-Zugehoerigkeit und Tarifgrenze ohne Wettlauf (Sperre je Konto, dann zaehlen).
create function public.enforce_price_threshold_limits()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_plan text; v_max integer;
begin
  if (select auth.uid()) is not null and new.user_id is distinct from (select auth.uid()) then
    raise exception 'THRESHOLD_NOT_OWNED' using errcode = 'P0001';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('price_thresholds:' || new.user_id::text, 0));
  if not exists (select 1 from public.watchlist_items w where w.user_id = new.user_id and w.instrument_id = new.instrument_id) then
    raise exception 'THRESHOLD_NOT_ON_WATCHLIST' using errcode = 'P0001';
  end if;
  v_plan := coalesce(public.effective_entitlements(new.user_id, now()) ->> 'plan_id', 'free');
  select l.price_thresholds into v_max from public.alert_plan_limits l where l.plan_id = v_plan;
  if v_max is null then raise exception 'FEATURE_NOT_IN_PLAN' using errcode = 'P0001'; end if;
  if (select count(*) from public.price_thresholds t where t.user_id = new.user_id) >= v_max then
    raise exception 'THRESHOLD_LIMIT_REACHED' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger price_thresholds_limit before insert on public.price_thresholds
  for each row execute function public.enforce_price_threshold_limits();

-- Verlaesst ein Titel die Watchlist ganz, gehen seine Schwellen mit (keine Alarme zu nicht beobachteten Titeln).
create function public.price_thresholds_follow_watchlist()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.price_thresholds t
   where t.user_id = old.user_id and t.instrument_id = old.instrument_id
     and not exists (select 1 from public.watchlist_items w where w.user_id = old.user_id and w.instrument_id = old.instrument_id);
  return old;
end $$;
create trigger watchlist_items_thresholds after delete on public.watchlist_items
  for each row execute function public.price_thresholds_follow_watchlist();

alter table public.price_thresholds enable row level security;
revoke all on public.price_thresholds from anon, authenticated;
grant select, delete on public.price_thresholds to authenticated;
grant insert (user_id, instrument_id, ticker, direction, threshold, currency, checked_date) on public.price_thresholds to authenticated;
grant all on public.price_thresholds to service_role;
create policy price_thresholds_select_own on public.price_thresholds for select to authenticated
  using ((select auth.uid()) = user_id);
create policy price_thresholds_insert_own on public.price_thresholds for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy price_thresholds_delete_own on public.price_thresholds for delete to authenticated
  using ((select auth.uid()) = user_id);

create function public.price_threshold_json(t public.price_thresholds)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', t.id, 'instrumentId', t.instrument_id, 'ticker', t.ticker, 'direction', t.direction,
    'threshold', t.threshold, 'currency', t.currency, 'active', t.active, 'checkedDate', t.checked_date,
    'triggeredAt', t.triggered_at, 'triggeredClose', t.triggered_close, 'triggeredDate', t.triggered_date, 'createdAt', t.created_at)
$$;

-- Anlegen (idempotent je Titel, Richtung und Wert). p_close_date: Stichtag des Schlusses, den der Worker beim Anlegen
-- in der Uebersicht gesehen hat - ein schon erreichter Stand loest nicht rueckwirkend aus.
create function public.price_threshold_add(p_instrument text, p_ticker text, p_direction text, p_threshold numeric,
  p_currency text, p_close_date date)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare v_user uuid := (select auth.uid()); v_row public.price_thresholds; v_value numeric(12, 4);
begin
  if v_user is null then raise exception 'NOT_AUTHENTICATED' using errcode = '42501'; end if;
  if p_threshold is null or p_threshold <= 0 or p_threshold > 1000000 or p_threshold <> round(p_threshold, 4)
     or p_direction is null or p_direction not in ('above', 'below') then
    raise exception 'THRESHOLD_INVALID' using errcode = '22023';
  end if;
  v_value := p_threshold;
  select * into v_row from public.price_thresholds t
   where t.user_id = v_user and t.instrument_id = p_instrument and t.direction = p_direction and t.threshold = v_value;
  if found then return jsonb_build_object('state', 'ALREADY_PRESENT', 'threshold', public.price_threshold_json(v_row)); end if;
  insert into public.price_thresholds (user_id, instrument_id, ticker, direction, threshold, currency, checked_date)
  values (v_user, p_instrument, p_ticker, p_direction, v_value, p_currency, p_close_date)
  returning * into v_row;
  return jsonb_build_object('state', 'ADDED', 'threshold', public.price_threshold_json(v_row));
end $$;

create function public.price_threshold_remove(p_id uuid)
returns integer language plpgsql security invoker set search_path = '' as $$
declare v_count integer;
begin
  delete from public.price_thresholds t where t.id = p_id and t.user_id = (select auth.uid());
  get diagnostics v_count = row_count;
  return v_count;
end $$;

-- Wiederaktivierung nur durch das Konto selbst. checked_date bleibt: derselbe Schluss loest nicht noch einmal aus.
create function public.price_threshold_reactivate(p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_user uuid := (select auth.uid()); v_row public.price_thresholds;
begin
  if v_user is null then raise exception 'NOT_AUTHENTICATED' using errcode = '42501'; end if;
  update public.price_thresholds t set active = true, triggered_at = null, triggered_close = null, triggered_date = null, mailed_at = null
   where t.id = p_id and t.user_id = v_user
  returning * into v_row;
  if not found then raise exception 'THRESHOLD_NOT_FOUND' using errcode = 'P0001'; end if;
  return public.price_threshold_json(v_row);
end $$;

revoke all on function public.enforce_price_threshold_limits(), public.price_thresholds_follow_watchlist(),
  public.price_threshold_json(public.price_thresholds), public.price_threshold_add(text, text, text, numeric, text, date),
  public.price_threshold_remove(uuid), public.price_threshold_reactivate(uuid) from public, anon;
revoke all on function public.enforce_price_threshold_limits(), public.price_thresholds_follow_watchlist() from authenticated;
grant execute on function public.price_threshold_json(public.price_thresholds), public.price_threshold_add(text, text, text, numeric, text, date),
  public.price_threshold_remove(uuid), public.price_threshold_reactivate(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Pruefung der Schwellen (nur der Worker): offene Schwellen lesen, Entscheidungen festhalten
-- ---------------------------------------------------------------------------
-- Aktive Schwellen, die noch nicht gegen den Kursstand p_as_of geprueft sind. Ohne Konto-Kennung.
create function public.alert_thresholds_pending(p_as_of date, p_limit integer default 300)
returns jsonb language sql security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'instrumentId', x.instrument_id, 'ticker', x.ticker,
      'direction', x.direction, 'threshold', x.threshold, 'currency', x.currency, 'checkedDate', x.checked_date)
      order by x.ticker, x.instrument_id, x.id), '[]'::jsonb)
    from (select t.* from public.price_thresholds t
           where t.active and (t.checked_date is null or t.checked_date < p_as_of)
           order by t.ticker, t.instrument_id, t.id limit greatest(0, least(coalesce(p_limit, 300), 1000))) x
$$;

-- p_decisions: [{id, fired, close, date}]. fired = der Worker hat den veroeffentlichten Schluss (date) jenseits der
-- Schwelle gesehen. Die Datenbank laesst jede Schwelle nur einmal und nur fuer einen neueren Schluss ausloesen.
create function public.alert_thresholds_apply(p_decisions jsonb, p_as_of date)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_fired integer; v_checked integer;
begin
  if jsonb_typeof(p_decisions) <> 'array' or jsonb_array_length(p_decisions) > 1000 then raise exception 'DECISIONS_INVALID' using errcode = '22023'; end if;
  if p_as_of is null or p_as_of > (now() at time zone 'UTC')::date + 1 or p_as_of < (now() at time zone 'UTC')::date - 14 then
    raise exception 'AS_OF_INVALID' using errcode = '22023';
  end if;
  update public.price_thresholds t
     set active = false, triggered_at = now(), triggered_close = d.close, triggered_date = d.day, checked_date = d.day, mailed_at = null
    from (select (e ->> 'id')::uuid as id, (e ->> 'close')::numeric as close, (e ->> 'date')::date as day
            from jsonb_array_elements(p_decisions) e
           where jsonb_typeof(e) = 'object' and e ->> 'fired' = 'true') d
   where t.id = d.id and t.active and d.close > 0 and d.day is not null and d.day <= p_as_of
     and d.day > coalesce(t.checked_date, date '1900-01-01')
     and ((t.direction = 'above' and d.close > t.threshold) or (t.direction = 'below' and d.close < t.threshold));
  get diagnostics v_fired = row_count;
  update public.price_thresholds t set checked_date = p_as_of
    from (select (e ->> 'id')::uuid as id from jsonb_array_elements(p_decisions) e where jsonb_typeof(e) = 'object') d
   where t.id = d.id and t.active and coalesce(t.checked_date, date '1900-01-01') < p_as_of;
  get diagnostics v_checked = row_count;
  return jsonb_build_object('fired', v_fired, 'checked', v_checked);
end $$;

-- ---------------------------------------------------------------------------
-- Sammelmail: Versandnachweis und Reservierung
-- ---------------------------------------------------------------------------
create table public.alert_email_log (
  user_id       uuid not null references auth.users (id) on delete cascade,
  day           date not null,
  status        text not null default 'claimed' check (status in ('claimed', 'sent', 'failed')),
  event_ids     text[] not null default '{}',
  threshold_ids uuid[] not null default '{}',
  claimed_at    timestamptz not null default now(),
  finished_at   timestamptz,
  primary key (user_id, day)
);
alter table public.alert_email_log enable row level security;
revoke all on public.alert_email_log from anon, authenticated;
grant all on public.alert_email_log to service_role;

-- Je Konto hoechstens eine Sammelmail je UTC-Tag. Geliefert werden nur validierte Ereignisse des bestehenden Erzeugers
-- (p_events, wie push_claim_daily) fuer Titel der eigenen Watchlist und nur fuer Arten, die das Konto per E-Mail
-- wuenscht (alert_email_settings) und am Eintrag nicht ausgeschaltet hat (watchlist_items.alerts), dazu ausgeloeste
-- Kursschwellen. Ein Ereignis kommt je Konto nur einmal (event_ids der letzten Tage). Nur bestaetigte Adressen.
-- Die Adresse verlaesst die Datenbank nur in dieser Antwort an den Worker; p_daily_cap begrenzt den Tagesversand.
create function public.alert_email_claim_daily(p_events jsonb, p_limit integer default 10, p_daily_cap integer default 250)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r record; v_day date := (now() at time zone 'UTC')::date; v_today integer; v_claimed uuid; result jsonb := '[]'::jsonb;
begin
  if jsonb_typeof(p_events) <> 'array' or jsonb_array_length(p_events) > 5000 then raise exception 'EVENTS_INVALID' using errcode = '22023'; end if;
  delete from public.alert_email_log where day < v_day - 90;
  select count(*) into v_today from public.alert_email_log where day = v_day;
  for r in
    with ev as (
      select e ->> 'eventId' as id, e ->> 'instrumentId' as instrument_id, e ->> 'type' as type
        from jsonb_array_elements(p_events) e
       where jsonb_typeof(e) = 'object'
         and (e ->> 'occurredAt')::timestamptz > now() - interval '48 hours'
         and (e ->> 'occurredAt')::timestamptz <= now()
    ), hits as (
      select distinct s.user_id, ev.id
        from public.alert_email_settings s
        join public.watchlist_items w on w.user_id = s.user_id
        join ev on ev.instrument_id = w.instrument_id
       where s.types ->> ev.type = 'true'
         and coalesce(w.alerts ->> ev.type, 'true') <> 'false'
         and not exists (select 1 from public.alert_email_log l
                          where l.user_id = s.user_id and l.day >= v_day - 3 and ev.id = any (l.event_ids))
    ), th as (
      select t.user_id, t.id
        from public.price_thresholds t join public.alert_email_settings s on s.user_id = t.user_id
       where t.triggered_at is not null and t.mailed_at is null and t.triggered_at > now() - interval '7 days'
         and s.types ->> 'PRICE_THRESHOLD' = 'true'
    )
    select u.id as user_id, u.email,
           coalesce((select array_agg(h.id order by h.id) from hits h where h.user_id = u.id), '{}'::text[]) as event_ids,
           coalesce((select array_agg(t.id order by t.id) from th t where t.user_id = u.id), '{}'::uuid[]) as threshold_ids
      from auth.users u join public.alert_email_settings s on s.user_id = u.id
     where u.email is not null and u.email_confirmed_at is not null
       and s.consented_at is not null and public.alert_email_any(s.types)
       and not exists (select 1 from public.alert_email_log l where l.user_id = u.id and l.day = v_day)
       and (exists (select 1 from hits h where h.user_id = u.id) or exists (select 1 from th t where t.user_id = u.id))
     order by u.id limit greatest(0, least(coalesce(p_limit, 10), 50))
  loop
    exit when v_today >= coalesce(p_daily_cap, 250);
    v_claimed := null;
    insert into public.alert_email_log (user_id, day, event_ids, threshold_ids)
    values (r.user_id, v_day, r.event_ids[1:200], r.threshold_ids[1:100])
    on conflict (user_id, day) do nothing returning user_id into v_claimed;
    if v_claimed is not null then
      v_today := v_today + 1;
      result := result || jsonb_build_array(jsonb_build_object('userId', r.user_id, 'day', v_day, 'email', r.email,
        'eventIds', to_jsonb(r.event_ids[1:200]),
        'thresholds', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'ticker', t.ticker, 'direction', t.direction,
            'threshold', t.threshold, 'currency', t.currency, 'close', t.triggered_close, 'date', t.triggered_date) order by t.ticker, t.id)
          from public.price_thresholds t where t.id = any (r.threshold_ids[1:100])), '[]'::jsonb)));
    end if;
  end loop;
  return result;
end $$;

-- p_results: [{userId, day, ok}]. Versendet: Schwellen gelten als gemeldet. Gescheitert: kein zweiter Versuch am selben Tag;
-- die Ereignisse bleiben offen und kommen, solange sie im Fenster liegen, in die naechste Sammelmail.
create function public.alert_email_result(p_results jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare e jsonb; v_row public.alert_email_log; v_count integer := 0;
begin
  if jsonb_typeof(p_results) <> 'array' or jsonb_array_length(p_results) > 50 then raise exception 'RESULTS_INVALID' using errcode = '22023'; end if;
  for e in select * from jsonb_array_elements(p_results) loop
    update public.alert_email_log l
       set status = case when e ->> 'ok' = 'true' then 'sent' else 'failed' end, finished_at = now(),
           event_ids = case when e ->> 'ok' = 'true' then l.event_ids else '{}'::text[] end
     where l.user_id = (e ->> 'userId')::uuid and l.day = (e ->> 'day')::date and l.status = 'claimed'
    returning * into v_row;
    if found then
      v_count := v_count + 1;
      if v_row.status = 'sent' then
        update public.price_thresholds t set mailed_at = now() where t.id = any (v_row.threshold_ids) and t.user_id = v_row.user_id;
      end if;
    end if;
  end loop;
  return v_count;
end $$;

revoke all on function public.alert_thresholds_pending(date, integer), public.alert_thresholds_apply(jsonb, date),
  public.alert_email_claim_daily(jsonb, integer, integer), public.alert_email_result(jsonb) from public, anon, authenticated;
grant execute on function public.alert_thresholds_pending(date, integer), public.alert_thresholds_apply(jsonb, date),
  public.alert_email_claim_daily(jsonb, integer, integer), public.alert_email_result(jsonb) to service_role;
