begin;
set local lock_timeout='2s';
-- Aggregate the selected and previous windows together. No refresh writes or
-- locks on the daily table during page views. Preserve rolling KPI boundaries.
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

  with blocks as materialized (
    select created_at >= v_from as current_window,
           case when created_at >= v_from then (created_at at time zone 'utc')::date end as day,
           installation_id,
           case when event='azkar_item_completed' and created_at >= v_from
             then coalesce(nullif(btrim(props->>'category'),''),'__missing__') end as category,
           count(*) as events,
           count(*) filter (where event='app_open') as opens,
           count(*) filter (where event='academy_hub_open') as hubs,
           count(*) filter (where event='academy_lesson_completed') as lessons,
           count(*) filter (where event='azkar_item_completed') as azkar,
           count(*) filter (where event='tasbih_milestone') as tasbih
      from public.analytics_events
     where created_at >= v_prev_from and created_at < v_now
     group by 1,2,3,4
  ), per_device as (
    select current_window, installation_id,
           sum(events) events, sum(opens) opens, sum(hubs) hubs, sum(lessons) lessons,
           sum(azkar) azkar, sum(tasbih) tasbih
      from blocks group by 1,2
  ), periods as (
    select w.current_window,
      jsonb_build_object(
        'active', case when v_days=0 then greatest(v_all_time,count(d.installation_id))
                       when w.current_window then v_current_users else v_prev_users end,
        'new_installs', case when w.current_window then v_new else v_prev_new end,
        'events', coalesce(sum(events),0),
        'app_open', coalesce(sum(opens),0),
        'academy_hub_open', coalesce(sum(hubs),0),
        'lessons', coalesce(sum(lessons),0),
        'azkar', coalesce(sum(azkar),0),
        'azkar_users', count(*) filter (where azkar>0),
        'lesson_users', count(*) filter (where lessons>0),
        'tasbih', coalesce(sum(tasbih),0)
      ) as totals
    from (values (true),(false)) w(current_window)
    left join per_device d using(current_window)
    group by w.current_window
  ), categories as (
    select category, sum(azkar) as completions from blocks
     where category is not null group by category
  ), daily as (
    select day, count(distinct installation_id) as active_installs,
           sum(events) as events_total, sum(opens) as app_open, sum(azkar) as azkar, sum(lessons) as lessons
      from blocks where current_window group by day
  ), installs as (
    select (first_seen_at at time zone 'utc')::date as day, count(*) as new_installs
      from public.analytics_installations where first_seen_at >= v_from and first_seen_at < v_now group by 1
  ), bounds as (
    select case when v_days=0 then least((select min(day) from daily),(select min(day) from installs),v_today)
                else (v_from at time zone 'utc')::date end as first_day
  ), calendar as (
    select first_day + n as day from bounds cross join lateral generate_series(0,v_today-first_day) n
  )
  select (select totals from periods where current_window),
         (select totals from periods where not current_window),
         coalesce((select jsonb_agg(to_jsonb(c) order by completions desc,category) from categories c),'[]'::jsonb),
         (select first_day from bounds),
         (select jsonb_agg(jsonb_build_object(
            'day', cal.day, 'active_installs', coalesce(d.active_installs,0),
            'new_installs', coalesce(i.new_installs,0), 'events_total', coalesce(d.events_total,0),
            'app_open', coalesce(d.app_open,0), 'azkar', coalesce(d.azkar,0), 'lessons', coalesce(d.lessons,0)
          ) order by cal.day)
          from calendar cal left join daily d using(day) left join installs i using(day))
    into v_period, v_prev, v_azkar_categories, v_first, v_series;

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
    'series_coverage', jsonb_build_object('complete',true,'from',v_first,'to',v_today,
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
    then raise exception 'mismatch series'; end if;
end;
$check$;
commit;
