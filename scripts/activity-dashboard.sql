begin;
set local lock_timeout='2s';
-- Only closed UTC dates are cached. Never return the internal rollup to the UI.
alter table public.analytics_daily add column if not exists activity_v1 jsonb;

-- Keep the source append-only for the cache. If maintenance modifies events,
-- discard affected summaries. Late inserts also fall back to live aggregation.
create or replace function public.invalidate_activity_day()
returns trigger language plpgsql security invoker set search_path = public as $body$
begin
  update public.analytics_daily set activity_v1=null
    where day in ((old.created_at at time zone 'utc')::date,
                  (new.created_at at time zone 'utc')::date) and activity_v1 is not null;
  return null;
end;
$body$;
revoke all on function public.invalidate_activity_day() from public, anon, authenticated;
drop trigger if exists activity_day_invalidation on public.analytics_events;
create trigger activity_day_invalidation after update or delete on public.analytics_events
for each row execute function public.invalidate_activity_day();

create or replace function public.cache_closed_activity_days()
returns void language sql security invoker set search_path = public set work_mem='24MB' as $body$
  with missing as materialized (
    select dt::date as day from generate_series(
      (select min(created_at) at time zone 'utc' from public.analytics_events)::date::timestamp,
      ((now() at time zone 'utc')::date-1)::timestamp, interval '1 day') dt
    left join public.analytics_daily d on d.day=dt::date
    where d.activity_v1 is null or (d.activity_v1->>'events')::bigint <>
      (select count(*) from public.analytics_events where created_at >= dt at time zone 'utc'
         and created_at < (dt+interval '1 day') at time zone 'utc')
  ), blocks as materialized (
    select m.day,installation_id,
        case when event='azkar_item_completed' then coalesce(nullif(btrim(props->>'category'),''),'__missing__') end as category,
        count(*) events, count(*) filter(where event='app_open') opens,
        count(*) filter(where event='academy_hub_open') hubs,
        count(*) filter(where event='academy_lesson_completed') lessons,
        count(*) filter(where event='azkar_item_completed') azkar,
        count(*) filter(where event='tasbih_milestone') tasbih
    from missing m join public.analytics_events e
      on e.created_at >= m.day::timestamp at time zone 'utc'
      and e.created_at < (m.day+1)::timestamp at time zone 'utc'
    group by 1,2,3
  ), categories as (
    select day,jsonb_object_agg(category,completions) as cats from
     (select day,category,sum(azkar) completions from blocks where category is not null group by 1,2) c group by day
  ), totals as (
    select day,count(distinct installation_id) active_installs,
        sum(events)::int events,sum(opens)::int opens,sum(hubs)::int hubs,sum(azkar)::int azkar,
        sum(lessons)::int lessons,sum(tasbih)::int tasbih,
        array_agg(distinct md5(installation_id)) filter(where azkar>0) as azkar_ids,
        array_agg(distinct md5(installation_id)) filter(where lessons>0) as lesson_ids
    from blocks group by day
  ), installs as (
    select (first_seen_at at time zone 'utc')::date as day,count(*) as fresh from public.analytics_installations group by 1
  )
  insert into public.analytics_daily as d(day,active_installs,new_installs,events_total,app_open,
      academy_hub_open,academy_lesson_completed,azkar_item_completed,tasbih_milestone,activity_v1)
  select day,t.active_installs,coalesce(i.fresh,0),t.events,t.opens,t.hubs,t.lessons,t.azkar,t.tasbih,
         jsonb_strip_nulls(to_jsonb(t)||jsonb_build_object('categories',c.cats))
  from totals t left join categories c using(day) left join installs i using(day)
  on conflict(day) do update set activity_v1=excluded.activity_v1,active_installs=excluded.active_installs,
     new_installs=excluded.new_installs,events_total=excluded.events_total,app_open=excluded.app_open,
     academy_hub_open=excluded.academy_hub_open,academy_lesson_completed=excluded.academy_lesson_completed,
     azkar_item_completed=excluded.azkar_item_completed,tasbih_milestone=excluded.tasbih_milestone,updated_at=now();
$body$;
revoke all on function public.cache_closed_activity_days() from public, anon, authenticated;
commit;
-- Backfill outside the DDL transaction so inserts are never blocked during aggregation.
select public.cache_closed_activity_days();
begin;
set local lock_timeout='2s';
do $job$
begin
  if exists(select from pg_extension where extname='pg_cron') then
    perform cron.schedule('waydean-closed-activity-v1','12 0 * * *','select public.cache_closed_activity_days()');
  end if;
end;
$job$;
create or replace function public.analytics_dashboard(p_days integer default 7)
returns jsonb
language plpgsql
stable
security invoker
set search_path = public
set work_mem = '24MB'
as $$
declare
  v_days integer := greatest(coalesce(p_days, 7), 0);
  v_now timestamptz := now();
  v_from timestamptz := case when v_days = 0 then timestamptz '1970-01-01 00:00:00+00'
                            else v_now - make_interval(days => v_days) end;
  v_prev_from timestamptz := case when v_days = 0 then v_from else v_from - make_interval(days => v_days) end;
  v_today date := (v_now at time zone 'utc')::date;
  v_first date;
  v_period jsonb;
  v_prev jsonb;
  v_series jsonb;
  v_undated jsonb;
  v_platforms jsonb;
  v_lesson_courses jsonb;
  v_course_funnel jsonb;
  v_azkar_categories jsonb;
  v_all_time bigint;
  v_current_users bigint;
  v_prev_users bigint;
  v_new bigint;
  v_prev_new bigint;
begin
  -- The insert trigger and the initial backfill maintain the installation registry.
  select count(*), count(*) filter (where last_seen_at >= v_from and last_seen_at < v_now),
         count(*) filter (where last_seen_at >= v_prev_from and last_seen_at < v_from),
         count(*) filter (where first_seen_at >= v_from and first_seen_at < v_now),
         count(*) filter (where first_seen_at >= v_prev_from and first_seen_at < v_from)
    into v_all_time, v_current_users, v_prev_users, v_new, v_prev_new
    from public.analytics_installations;

  -- Keep rolling cutoffs exact. Only whole days can be read from the cache.
  -- Validate late arrivals with a cheap count on the timestamp index.
  with dates as materialized (
    select dt::date as day,dt at time zone 'utc' as lo,(dt+interval '1 day') at time zone 'utc' as hi
      from generate_series(greatest((v_prev_from at time zone 'utc')::date,
        coalesce((select (min(created_at) at time zone 'utc')::date from public.analytics_events),v_today))::timestamp,
        v_today::timestamp,interval '1 day') dt
  ), cached as materialized (
    select d.day,lo>=v_from as current_window,d.activity_v1 as a
    from dates join public.analytics_daily d using(day)
    where d.activity_v1 is not null and lo>=v_prev_from and hi<=v_now
      and (lo>=v_from or hi<=v_from)
      and (d.activity_v1->>'events')::bigint =
        (select count(*) from public.analytics_events where created_at>=lo and created_at<hi)
  ), raw as materialized (
    select dates.day,e.created_at>=v_from as current_window,e.installation_id,
      case when e.event='azkar_item_completed' then coalesce(nullif(btrim(e.props->>'category'),''),'__missing__') end as category,
      count(*) events,count(*) filter(where event='app_open') opens,
      count(*) filter(where event='academy_hub_open') hubs,count(*) filter(where event='academy_lesson_completed') lessons,
      count(*) filter(where event='azkar_item_completed') azkar,count(*) filter(where event='tasbih_milestone') tasbih
    from dates left join cached using(day)
    cross join lateral (select * from public.analytics_events
        where created_at>=greatest(lo,v_prev_from) and created_at<least(hi,v_now) offset 0) e
    where cached.day is null group by 1,2,3,4
  ), daily_totals as materialized (
    select day,current_window,(a->>'active_installs')::bigint active_installs,(a->>'events')::bigint events,
      (a->>'opens')::bigint opens,(a->>'hubs')::bigint hubs,(a->>'lessons')::bigint lessons,
      (a->>'azkar')::bigint azkar,(a->>'tasbih')::bigint tasbih from cached
    union all
    select day,current_window,count(distinct installation_id),sum(events)::bigint,sum(opens)::bigint,sum(hubs)::bigint,
           sum(lessons)::bigint,sum(azkar)::bigint,sum(tasbih)::bigint from raw group by 1,2
  ), ids as (
    select current_window,true as is_azkar,jsonb_array_elements_text(a->'azkar_ids') as id from cached
    union all select current_window,false,jsonb_array_elements_text(a->'lesson_ids') from cached
    union all select current_window,true,md5(installation_id) from raw where azkar>0
    union all select current_window,false,md5(installation_id) from raw where lessons>0
  ), users as (
    select current_window,count(distinct id) filter(where is_azkar) as azkar_users,
      count(distinct id) filter(where not is_azkar) as lesson_users from ids group by 1
  ), periods as (
    select w.current_window,
      jsonb_build_object(
        'active', case when v_days=0 then v_all_time when w.current_window then v_current_users else v_prev_users end,
        'new_installs', case when w.current_window then v_new else v_prev_new end,
        'events', coalesce(sum(events),0),'app_open',coalesce(sum(opens),0),
        'academy_hub_open',coalesce(sum(hubs),0),'lessons',coalesce(sum(lessons),0),
        'azkar',coalesce(sum(azkar),0),'azkar_users',coalesce(max(azkar_users),0),
        'lesson_users',coalesce(max(lesson_users),0),'tasbih',coalesce(sum(tasbih),0)
      ) as totals
    from (values (true),(false)) w(current_window)
    left join daily_totals using(current_window) left join users using(current_window)
    group by w.current_window
  ), categories as (
    select category,sum(n) as completions from (
      select key as category,value::bigint as n from cached,jsonb_each_text(a->'categories') where current_window
      union all select category,azkar from raw where current_window and category is not null
    ) c group by category
  ), daily as (
    select day,active_installs,events as events_total,opens as app_open,azkar,lessons from daily_totals where current_window
  ), installs as (
    select (first_seen_at at time zone 'utc')::date as day, count(*) as new_installs
      from public.analytics_installations where first_seen_at >= v_from and first_seen_at < v_now group by 1
  ), bounds as (
    -- Epoch placeholders are still counted in all-time totals, never charted as real visits.
    select case when v_days=0 then least((select min(day) from daily where day>=date '1971-01-01'),
                (select min(day) from installs where day>=date '1971-01-01'),v_today)
                else (v_from at time zone 'utc')::date end as first_day
  ), calendar as (
    select first_day + n as day from bounds cross join lateral generate_series(0,v_today-first_day) n
  )
  select (select totals from periods where current_window),
         (select totals from periods where not current_window),
         coalesce((select jsonb_agg(to_jsonb(c) order by completions desc,category) from categories c),'[]'::jsonb),
         (select first_day from bounds),
         jsonb_build_object(
           'events', coalesce((select sum(events_total) from daily,bounds where day<first_day),0),
           'new_installs', coalesce((select sum(new_installs) from installs,bounds where day<first_day),0)
         ),
         (select jsonb_agg(jsonb_build_object(
            'day', cal.day, 'active_installs', coalesce(d.active_installs,0),
            'new_installs', coalesce(i.new_installs,0), 'events_total', coalesce(d.events_total,0),
            'app_open', coalesce(d.app_open,0), 'azkar', coalesce(d.azkar,0), 'lessons', coalesce(d.lessons,0)
          ) order by cal.day)
          from calendar cal left join daily d using(day) left join installs i using(day))
    into v_period, v_prev, v_azkar_categories, v_first, v_undated, v_series;

  if v_days=0 then
    v_prev := v_period;
    v_all_time := (v_period->>'active')::bigint;
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'course_id', course_id,
        'completions', completions,
        'learners', learners
      ) order by completions desc, course_id
    ),
    '[]'::jsonb
  )
  into v_lesson_courses
  from (
    select case
             when nullif(btrim(props ->> 'course_id'), '') in ('names99', 'madina', 'tajweed')
               then btrim(props ->> 'course_id')
             else '__missing__'
           end as course_id,
           count(*)::int as completions,
           count(distinct installation_id)::int as learners
      from public.analytics_events
     where created_at >= v_from
       and created_at < v_now
       and event = 'academy_lesson_completed'
     group by 1
  ) grouped_courses;

  with course_totals(course_id, total_lessons) as (
    values ('names99'::text, 10), ('madina'::text, 23), ('tajweed'::text, 44)
  ), learner_courses as (
    select nullif(btrim(props ->> 'course_id'), '') as course_id,
           installation_id,
           count(distinct nullif(btrim(props ->> 'lesson_id'), ''))::int as lessons_completed,
           max(created_at) as last_completed_at
      from public.analytics_events
     where created_at >= v_from
       and created_at < v_now
       and event = 'academy_lesson_completed'
       and nullif(btrim(props ->> 'course_id'), '') in ('names99', 'madina', 'tajweed')
     group by 1, 2
  ), course_states as (
    select totals.course_id,
           totals.total_lessons,
           learner_courses.installation_id,
           learner_courses.lessons_completed,
           learner_courses.last_completed_at
      from course_totals totals
      left join learner_courses using (course_id)
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'course_id', course_id,
        'started', started,
        'finished', finished,
        'abandoned', abandoned,
        'studying', studying,
        'total_lessons', total_lessons
      ) order by started desc, course_id
    ) filter (where started > 0),
    '[]'::jsonb
  )
  into v_course_funnel
  from (
    select course_id,
           total_lessons,
           count(installation_id)::int as started,
           count(installation_id) filter (
             where lessons_completed >= total_lessons
           )::int as finished,
           count(installation_id) filter (
             where lessons_completed < total_lessons
               and last_completed_at < v_now - interval '14 days'
           )::int as abandoned,
           count(installation_id) filter (
             where lessons_completed < total_lessons
               and last_completed_at >= v_now - interval '14 days'
           )::int as studying
      from course_states
     group by course_id, total_lessons
  ) funnel_counts;


  select coalesce(jsonb_agg(jsonb_build_object('platform', p.platform, 'count', p.cnt) order by p.cnt desc), '[]'::jsonb)
    into v_platforms
    from (
      select coalesce(nullif(platform, ''), '—') as platform, count(*)::int as cnt
        from public.analytics_installations
       group by 1
       order by 2 desc
       limit 8
    ) p;

  return jsonb_build_object(
    'ok', true,
    'days', v_days,
    'generated_at', v_now,
    'all_time_installs', v_all_time,
    'period', v_period,
    'previous', v_prev,
    'series', v_series,
    'series_coverage', jsonb_build_object('complete',true,'undated',v_undated,'from',v_first,'to',v_today,
      'source','analytics_events','truncated',false,'timezone','UTC'),
    'platforms', v_platforms,
    'details', jsonb_build_object(
      'azkar_categories', v_azkar_categories,
      'lesson_courses', v_lesson_courses,
      'course_funnel', v_course_funnel
    ),
    'source', 'analytics_dashboard'
  );
end;
$$;


-- Fail atomically if the existing registry is missing historical devices.
do $check$
begin
  if not exists (select from pg_trigger where tgrelid='public.analytics_events'::regclass
    and tgname='analytics_events_upsert_installation_trg' and tgenabled in ('O','A'))
    or exists (select 1 from public.analytics_events e where not exists
      (select 1 from public.analytics_installations i where i.installation_id=e.installation_id))
    then raise exception 'mismatch registry'; end if;
end;
$check$;
set local role authenticated;
do $check$
declare
  result jsonb := public.analytics_dashboard(0);
begin
  if (result#>>'{period,events}')::bigint is distinct from
    (select count(*) from public.analytics_events where created_at >= '1970-01-01' and created_at < now())
    then raise exception 'mismatch events'; end if;
  if (result#>>'{period,events}')::bigint is distinct from
     (select sum((item->>'events_total')::bigint) from jsonb_array_elements(result->'series') item)
     + (result#>>'{series_coverage,undated,events}')::bigint
    then raise exception 'mismatch series'; end if;
end;
$check$;
commit;
