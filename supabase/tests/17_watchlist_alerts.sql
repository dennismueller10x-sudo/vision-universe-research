-- Alarme zustellbar (supabase/prepared/watchlist_alerts.sql): E-Mail je Alarm-Art, Kursschwellen, Sammelmail-Reservierung.
begin;
select tests.create_user('alarm-a@test.invalid') as a \gset
select tests.create_user('alarm-b@test.invalid') as b \gset
insert into auth.users (email, email_confirmed_at) values ('alarm-c@test.invalid', null) returning id as c \gset

-- ---- E-Mail-Einstellung: eigener Wunsch mit Textfassung und Zeitpunkt, RLS
select tests.authenticate(:'a');
select public.watchlist_add('vu_abcdef', 'TEST');
select public.watchlist_add('vu_abc123', 'OTHER');
select tests.throws($$select public.alert_email_set('{"PRICE_MOVE":true}', null)$$, 'ALERT_CONSENT_REQUIRED');
select tests.throws($$select public.alert_email_set('{"NEWSLETTER":true}', 'vu-alarm-mail-v1')$$, 'ALERT_TYPES_INVALID');
select tests.throws($$select public.alert_email_set('{"PRICE_MOVE":"ja"}', 'vu-alarm-mail-v1')$$, 'ALERT_TYPES_INVALID');
select tests.eq((public.alert_email_set('{"PRICE_MOVE":true,"PRICE_THRESHOLD":true}', 'vu-alarm-mail-v1') ->> 'consentedAt') is not null, true, 'wunsch mit zeitpunkt');
select tests.throws($$update public.alert_email_settings set consented_at = now() - interval '1 year'$$, 'permission denied');
select tests.eq((select count(*)::int from public.alert_email_settings), 1, 'eigene zeile');
select tests.authenticate(:'b');
select tests.eq((select count(*)::int from public.alert_email_settings), 0, 'RLS: B sieht A nicht');
select tests.throws('insert into public.alert_email_settings (user_id, types, consent_version) values (''' || :'a' || ''', ''{}'', ''vu-alarm-mail-v1'')', 'ALERT_SETTINGS_NOT_OWNED');
select tests.throws($$select public.alert_email_unsubscribe(auth.uid())$$, 'permission denied');
select tests.throws($$select public.alert_email_claim_daily('[]')$$, 'permission denied');
select tests.throws($$select public.alert_thresholds_pending(current_date)$$, 'permission denied');
select tests.anon();
select tests.throws('select * from public.alert_email_settings', 'permission denied');
select tests.throws('select * from public.price_thresholds', 'permission denied');

-- ---- Kursschwellen: Eingabe, Watchlist-Zugehoerigkeit, Idempotenz, Eigentum, Grenze
select tests.authenticate(:'a');
select tests.throws($$select public.price_threshold_add('vu_abcdef', 'TEST', 'above', 0, 'USD', current_date)$$, 'THRESHOLD_INVALID');
select tests.throws($$select public.price_threshold_add('vu_abcdef', 'TEST', 'above', 1000001, 'USD', current_date)$$, 'THRESHOLD_INVALID');
select tests.throws($$select public.price_threshold_add('vu_abcdef', 'TEST', 'above', 1.23456, 'USD', current_date)$$, 'THRESHOLD_INVALID');
select tests.throws($$select public.price_threshold_add('vu_abcdef', 'TEST', 'sideways', 10, 'USD', current_date)$$, 'THRESHOLD_INVALID');
select tests.throws($$select public.price_threshold_add('vu_ffffff', 'NONE', 'above', 10, 'USD', current_date)$$, 'THRESHOLD_NOT_ON_WATCHLIST');
select tests.throws($$select public.price_threshold_add('TEST', 'TEST', 'above', 10, 'USD', current_date)$$, 'THRESHOLD_NOT_ON_WATCHLIST');
select tests.eq(public.price_threshold_add('vu_abcdef', 'TEST', 'above', 100, 'USD', current_date - 1) ->> 'state', 'ADDED', 'angelegt');
select tests.eq(public.price_threshold_add('vu_abcdef', 'TEST', 'above', 100.0000, 'USD', current_date - 1) ->> 'state', 'ALREADY_PRESENT', 'idempotent');
select tests.eq(public.price_threshold_add('vu_abcdef', 'TEST', 'below', 50, 'USD', current_date - 1) ->> 'state', 'ADDED', 'unter');
select tests.eq(public.price_threshold_add('vu_abc123', 'OTHER', 'below', 5, 'USD', current_date - 1) ->> 'state', 'ADDED', 'zweiter titel');
select id as above_id from public.price_thresholds where direction = 'above' \gset
select id as below_id from public.price_thresholds where direction = 'below' and ticker = 'TEST' \gset
select tests.throws($$update public.price_thresholds set triggered_at = now()$$, 'permission denied');
select tests.authenticate(:'b');
select tests.eq((select count(*)::int from public.price_thresholds), 0, 'RLS: B sieht keine Schwelle von A');
select tests.eq(public.price_threshold_remove(:'above_id'), 0, 'B entfernt nichts von A');
select tests.throws('select public.price_threshold_reactivate(''' || :'above_id' || ''')', 'THRESHOLD_NOT_FOUND');
select tests.throws('insert into public.price_thresholds (user_id, instrument_id, ticker, direction, threshold, currency) values (''' || :'a' || ''', ''vu_abcdef'', ''TEST'', ''above'', 7, ''USD'')', 'THRESHOLD_NOT_OWNED');
select tests.service();
update public.alert_plan_limits set price_thresholds = 3 where plan_id = 'free';
select tests.authenticate(:'a');
select tests.throws($$select public.price_threshold_add('vu_abcdef', 'TEST', 'above', 101, 'USD', current_date)$$, 'THRESHOLD_LIMIT_REACHED');

-- ---- Pruefung: ueber/unter, nur ein neuerer Schluss, einmaliges Ausloesen, Wiederaktivierung
select tests.service();
select tests.eq(jsonb_array_length(public.alert_thresholds_pending(current_date)), 3, 'drei offene schwellen, ohne konto-kennung');
select tests.eq(public.alert_thresholds_pending(current_date) -> 0 ? 'userId', false, 'keine konto-kennung');
-- Schluss vom Stichtag des Anlegens: loest nicht rueckwirkend aus.
select tests.eq((public.alert_thresholds_apply(jsonb_build_array(jsonb_build_object('id', :'above_id', 'fired', true, 'close', 120, 'date', current_date - 1)), current_date - 1) ->> 'fired')::int, 0, 'alter schluss loest nicht aus');
-- Behauptetes Ausloesen ohne Ueberschreitung: die Datenbank prueft die Richtung selbst.
select tests.eq((public.alert_thresholds_apply(jsonb_build_array(jsonb_build_object('id', :'above_id', 'fired', true, 'close', 99, 'date', current_date)), current_date) ->> 'fired')::int, 0, 'unter der schwelle: kein ausloesen');
select tests.eq((select checked_date from public.price_thresholds where id = :'above_id'), current_date, 'geprueft bis heute');
select tests.eq(jsonb_array_length(public.alert_thresholds_pending(current_date)), 2, 'geprueft: nicht mehr offen');
update public.price_thresholds set checked_date = current_date - 1 where id = :'above_id';
select tests.eq((public.alert_thresholds_apply(jsonb_build_array(
  jsonb_build_object('id', :'above_id', 'fired', true, 'close', 120.5, 'date', current_date),
  jsonb_build_object('id', :'below_id', 'fired', false, 'close', 120.5, 'date', current_date)), current_date) ->> 'fired')::int, 1, 'ueber der schwelle: ausgeloest');
select tests.eq((select active from public.price_thresholds where id = :'above_id'), false, 'ruht nach dem ausloesen');
select tests.eq((select triggered_close from public.price_thresholds where id = :'above_id'), 120.5::numeric(14,4), 'schluss festgehalten');
select tests.eq((select active from public.price_thresholds where id = :'below_id'), true, 'andere richtung bleibt aktiv');
select tests.eq((public.alert_thresholds_apply(jsonb_build_array(jsonb_build_object('id', :'above_id', 'fired', true, 'close', 130, 'date', current_date + 1)), current_date + 1) ->> 'fired')::int, 0, 'einmalig: kein zweites ausloesen');
select tests.throws($$select public.alert_thresholds_apply('[]', current_date - 60)$$, 'AS_OF_INVALID');
select tests.authenticate(:'a');
select tests.eq((public.price_threshold_reactivate(:'above_id') ->> 'active')::boolean, true, 'wieder aktiv');
select tests.service();
select tests.eq((public.alert_thresholds_apply(jsonb_build_array(jsonb_build_object('id', :'above_id', 'fired', true, 'close', 120.5, 'date', current_date)), current_date) ->> 'fired')::int, 0, 'derselbe schluss loest nach wiederaktivierung nicht aus');
select tests.eq((public.alert_thresholds_apply(jsonb_build_array(jsonb_build_object('id', :'above_id', 'fired', true, 'close', 121, 'date', current_date + 1)), current_date + 1) ->> 'fired')::int, 1, 'neuer schluss loest wieder aus');

-- ---- Sammelmail: Auswahl je Konto und Art, eine je Tag, Ereignis nur einmal, nur bestaetigte Adressen
create temp table ev on commit drop as select jsonb_build_array(
  jsonb_build_object('eventId', 'ev_00000000000000a1', 'instrumentId', 'vu_abcdef', 'type', 'PRICE_MOVE', 'occurredAt', now() - interval '1 hour'),
  jsonb_build_object('eventId', 'ev_00000000000000a2', 'instrumentId', 'vu_abcdef', 'type', 'EARNINGS', 'occurredAt', now() - interval '1 hour'),
  jsonb_build_object('eventId', 'ev_00000000000000a3', 'instrumentId', 'vu_ffffff', 'type', 'PRICE_MOVE', 'occurredAt', now() - interval '1 hour'),
  jsonb_build_object('eventId', 'ev_00000000000000a4', 'instrumentId', 'vu_abcdef', 'type', 'PRICE_MOVE', 'occurredAt', now() - interval '3 days')) as doc;
grant select on ev to service_role;
-- C: Art eingeschaltet, Titel auf der Watchlist, aber Adresse nie bestaetigt -> kein Versand.
select tests.authenticate(:'c');
select public.watchlist_add('vu_abcdef', 'TEST');
select public.alert_email_set('{"PRICE_MOVE":true}', 'vu-alarm-mail-v1');
-- B: Titel auf der Watchlist, aber E-Mail nicht gewuenscht (nur App-Einstellung) -> kein Versand.
select tests.authenticate(:'b');
select public.watchlist_add('vu_abcdef', 'TEST');
update public.user_settings set notification_settings = '{"PRICE_MOVE":true}';
select tests.service();
select tests.eq(jsonb_array_length(public.alert_email_claim_daily((select doc from ev), 10, 0)), 0, 'tagesgrenze 0: kein versand');
select public.alert_email_claim_daily((select doc from ev), 10, 250) as claim \gset
select tests.eq(jsonb_array_length(:'claim'::jsonb), 1, 'genau ein konto');
select tests.eq(:'claim'::jsonb -> 0 ->> 'email', 'alarm-a@test.invalid', 'bestaetigte adresse von A');
select tests.eq(:'claim'::jsonb -> 0 -> 'eventIds', '["ev_00000000000000a1"]'::jsonb, 'nur gewuenschte art, eigener titel, frisch');
select tests.eq(jsonb_array_length(:'claim'::jsonb -> 0 -> 'thresholds'), 1, 'ausgeloeste schwelle in derselben mail');
select tests.eq(jsonb_array_length(public.alert_email_claim_daily((select doc from ev), 10, 250)), 0, 'idempotent: zweiter lauf am selben tag');
select tests.eq(public.alert_email_result(jsonb_build_array(jsonb_build_object('userId', :'a', 'day', (now() at time zone 'UTC')::date, 'ok', true))), 1, 'versandnachweis');
select tests.eq((select status from public.alert_email_log where user_id = :'a'), 'sent', 'versendet');
select tests.eq((select mailed_at is not null from public.price_thresholds where id = :'above_id'), true, 'schwelle gemeldet');
-- Naechster Tag: dasselbe Ereignis kommt nicht noch einmal, ein neues schon.
update public.alert_email_log set day = day - 1 where user_id = :'a';
select tests.eq(jsonb_array_length(public.alert_email_claim_daily((select doc from ev), 10, 250)), 0, 'ereignis nur einmal je konto');
select tests.eq(jsonb_array_length(public.alert_email_claim_daily((select doc from ev) || jsonb_build_array(
  jsonb_build_object('eventId', 'ev_00000000000000b1', 'instrumentId', 'vu_abcdef', 'type', 'PRICE_MOVE', 'occurredAt', now() - interval '5 minutes')), 10, 250)), 1, 'neues ereignis am naechsten tag');
-- Eintrag schaltet die Art aus: gilt fuer beide Zustellwege.
delete from public.alert_email_log;
update public.watchlist_items set alerts = '{"PRICE_MOVE":false}' where user_id = :'a';
select tests.eq(jsonb_array_length(public.alert_email_claim_daily((select doc from ev), 10, 250)), 0, 'am eintrag aus: keine mail');
update public.watchlist_items set alerts = '{}' where user_id = :'a';
-- Abmeldelink: danach keine Mail mehr; die App-Einstellung bleibt unberuehrt.
select tests.eq(public.alert_email_unsubscribe(:'a'), true, 'abgemeldet');
select tests.eq((select types::text from public.alert_email_settings where user_id = :'a'), '{}', 'alle arten aus');
select tests.eq((select unsubscribed_at is not null from public.alert_email_settings where user_id = :'a'), true, 'zeitpunkt der abmeldung');
select tests.eq(jsonb_array_length(public.alert_email_claim_daily((select doc from ev), 10, 250)), 0, 'nach abmeldung: keine mail');
-- Gescheiterter Versand: kein zweiter Versuch am selben Tag, Ereignisse bleiben offen.
select tests.authenticate(:'a');
select public.alert_email_set('{"PRICE_MOVE":true}', 'vu-alarm-mail-v1');
select tests.service();
select tests.eq(jsonb_array_length(public.alert_email_claim_daily((select doc from ev), 10, 250)), 1, 'neu gewuenscht');
select public.alert_email_result(jsonb_build_array(jsonb_build_object('userId', :'a', 'day', (now() at time zone 'UTC')::date, 'ok', false)));
select tests.eq((select status || ':' || cardinality(event_ids) from public.alert_email_log where user_id = :'a'), 'failed:0', 'gescheitert, ereignisse offen');
select tests.eq(jsonb_array_length(public.alert_email_claim_daily((select doc from ev), 10, 250)), 0, 'kein zweiter versuch am selben tag');

-- ---- Titel verlaesst die Watchlist: Schwellen gehen mit; Kontoloeschung raeumt alles
select tests.authenticate(:'a');
select public.watchlist_remove('vu_abcdef');
select tests.eq((select count(*)::int from public.price_thresholds where instrument_id = 'vu_abcdef'), 0, 'schwellen folgen der watchlist');
select tests.eq((select count(*)::int from public.price_thresholds), 1, 'anderer titel bleibt');
reset role;
delete from auth.users where id = :'a';
select tests.eq((select count(*)::int from public.price_thresholds) + (select count(*)::int from public.alert_email_settings where user_id = :'a')
  + (select count(*)::int from public.alert_email_log where user_id = :'a'), 0, 'kontoloeschung: nichts bleibt');
rollback;
