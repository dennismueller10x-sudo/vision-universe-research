-- Analysten-Ratings (Benzinga): Tabelle fuer Browser gesperrt, Lesen nur angemeldet ueber analyst_ratings_for,
-- Anliefern nur Betrieb, Upsert je id (neuere Fassung gewinnt), Aufbewahrung 400 Tage, Monatszaehler.
-- Synthetische Fixture (TI-1): erfundene Banken und Kursziele.
begin;
select tests.create_user('an-mia@example.test') as mia \gset

select tests.service();
select tests.eq(public.analyst_ratings_ingest(jsonb_build_array(
  jsonb_build_object('id','x1','ticker','aaa','exchange','NASDAQ','date',(current_date - 3)::text,'time','08:00:00','firm','Beispielbank Eins',
    'action_company','Upgrades','action_pt','Raises','rating_prior','Hold','rating_current','Buy','pt_prior','100','pt_current','120.5','currency','USD','updated',100),
  jsonb_build_object('id','x2','ticker','AAA','date',(current_date - 30)::text,'firm','Beispielbank Zwei','action_company','Maintains','pt_current','','updated',100),
  jsonb_build_object('id','x3','ticker','AAA','date',(current_date - 500)::text,'firm','Alt','updated',100),
  jsonb_build_object('id','x4','ticker','BBB','date',(current_date - 2)::text,'firm','Beispielbank Eins','pt_current','45','updated',100))), 3, 'drei angeliefert, zu alt verworfen');
select tests.eq((select ticker from public.analyst_ratings where id = 'x1'), 'AAA', 'Ticker gross');
select tests.eq((select pt_current from public.analyst_ratings where id = 'x1'), 120.5::numeric, 'Kursziel als Zahl');
select tests.eq((select pt_current is null from public.analyst_ratings where id = 'x2'), true, 'leeres Kursziel bleibt leer');
-- aeltere Fassung ueberschreibt nicht, neuere schon
select public.analyst_ratings_ingest('[{"id":"x1","ticker":"AAA","date":"2000-01-01","updated":50}]'::jsonb);
select public.analyst_ratings_ingest(jsonb_build_array(jsonb_build_object('id','x1','ticker','AAA','date',(current_date - 3)::text,'firm','Beispielbank Eins','action_company','Downgrades','updated',200)));
select tests.eq((select action_company from public.analyst_ratings where id = 'x1'), 'Downgrades', 'neuere Fassung gewinnt');
select tests.throws($$select public.analyst_ratings_ingest('{}'::jsonb)$$, 'ANALYST_ROWS_INVALID');
select tests.eq((public.analyst_sync_record('delta', 30, 3, 200)->>'monthDelta')::int, 30, 'Monatszaehler');
select public.analyst_sync_record('fill', 60, 3, 200);
select tests.eq((public.analyst_sync_state()->>'monthDelta')::int, 30, 'Delta getrennt von Fill');
select tests.eq((public.analyst_sync_state()->>'tickers')::int, 2, 'zwei Titel');
select tests.eq(public.analyst_coverage(array['AAA','BBB','CCC']), 2, 'Abdeckung');

select tests.authenticate(:'mia');
select tests.eq(jsonb_array_length(public.analyst_ratings_for('AAA')), 2, 'angemeldet: ein Titel, 12 Monate');
select tests.eq((public.analyst_ratings_for('AAA')->0->>'firm'), 'Beispielbank Eins', 'neueste zuerst');
select tests.eq((public.analyst_ratings_for('AAA')->0) ? 'id', false, 'keine Benzinga-id in der Anzeige');
select tests.throws($$select public.analyst_ratings_for('aaa; drop')$$, 'TICKER_INVALID');
select tests.throws($$select * from public.analyst_ratings$$, 'permission denied');
select tests.throws($$select public.analyst_ratings_ingest('[]'::jsonb)$$, 'permission denied');
select tests.throws($$select public.analyst_sync_state()$$, 'permission denied');

select tests.anon();
select tests.throws($$select public.analyst_ratings_for('AAA')$$, 'permission denied');
select tests.throws($$select * from public.analyst_ratings$$, 'permission denied');
rollback;
