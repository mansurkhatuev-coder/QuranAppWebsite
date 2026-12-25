-- Compare the RPC to independent source counts for the same database snapshot.
-- Only timings and a boolean are returned to deployment logs.
with timer as materialized (select clock_timestamp() as start_at),
run as materialized (
  select start_at,public.analytics_dashboard(/*DAYS*/) as r from timer
), measured as materialized (
  select r,round(extract(epoch from clock_timestamp()-start_at)*1000) as rpc_ms from run
), bounds as (
  select case when /*DAYS*/=0 then timestamptz '1970-01-01 00:00:00Z'
              else now()-make_interval(days=>/*DAYS*/) end as since
), counts as (
  select count(*) as events,
    count(*) filter(where event='app_open') as opens,
    count(*) filter(where event='academy_hub_open') as hubs,
    count(*) filter(where event='academy_lesson_completed') as lessons,
    count(*) filter(where event='azkar_item_completed') as azkar,
    count(*) filter(where event='tasbih_milestone') as tasbih,
    count(distinct installation_id) filter(where event='azkar_item_completed') as azkar_users,
    count(distinct installation_id) filter(where event='academy_lesson_completed') as lesson_users
  from public.analytics_events, bounds where created_at>=since and created_at<now()
), devices as (
  select count(*) as installs, count(*) filter(where first_seen_at>=since and first_seen_at<now()) as fresh,
    count(*) filter(where last_seen_at>=since and last_seen_at<now()) as active
  from public.analytics_installations, bounds
)
select rpc_ms, (r#>>'{series_coverage,from}')::date >= date '1971-01-01' and
  (r#>>'{period,events}')::bigint = events and (r#>>'{period,app_open}')::bigint = opens
  and (r#>>'{period,academy_hub_open}')::bigint = hubs
  and (r#>>'{period,lessons}')::bigint = lessons and (r#>>'{period,azkar}')::bigint = azkar
  and (r#>>'{period,azkar_users}')::bigint = azkar_users
  and (r#>>'{period,lesson_users}')::bigint = lesson_users
  and (r#>>'{period,tasbih}')::bigint = tasbih
  and (r->>'all_time_installs')::bigint = installs
  and (r#>>'{period,new_installs}')::bigint = fresh
  and (r#>>'{period,active}')::bigint = (case when /*DAYS*/=0 then installs else active end)
  and (select sum((a->>'events_total')::bigint) from jsonb_array_elements(r->'series') a)
      + (r#>>'{series_coverage,undated,events}')::bigint=events
  and (select sum((a->>'new_installs')::bigint) from jsonb_array_elements(r->'series') a)
      + (r#>>'{series_coverage,undated,new_installs}')::bigint=fresh
  and (select coalesce(sum((a->>'completions')::bigint),0) from jsonb_array_elements(r#>'{details,lesson_courses}') a)=lessons
  and (select coalesce(sum((a->>'completions')::bigint),0) from jsonb_array_elements(r#>'{details,azkar_categories}') a)=azkar
  and not exists(select from jsonb_array_elements(r#>'{details,course_funnel}') a
     where (a->>'started')::int <> (a->>'studying')::int + (a->>'finished')::int + (a->>'abandoned')::int)
  as verified
from measured,counts,devices;
