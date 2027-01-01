-- Keep duplicated fixed courses aligned with their declared target count.
begin;

create or replace function public.duplicate_my_archer_training_course(p_course_id uuid,p_course_name text default null)
returns uuid language plpgsql security definer set search_path=''
as $$
declare
 v_actor uuid:=auth.uid();
 v_status public.user_account_status;
 v_source public.archer_training_courses%rowtype;
 v_next_order integer;
 v_name text;
 v_snapshot jsonb;
 v_map jsonb:='{}'::jsonb;
 v_old_id text;
 v_new_id uuid;
 v_targets jsonb;
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
 select ua.status into v_status from public.user_accounts ua where ua.id=v_actor;
 if not found or v_status<>'active' then
  raise exception 'An active personal account is required' using errcode='42501';
 end if;
 select c.* into v_source
 from public.archer_training_courses c
 where c.id=p_course_id and c.account_id=v_actor
 for update;
 if not found then raise exception 'Training course not found' using errcode='42501'; end if;

 perform 1 from public.archer_training_sessions s
 where s.id=v_source.session_id and s.account_id=v_actor
 for update;
 if not found then raise exception 'Training session not found' using errcode='42501'; end if;
 select coalesce(max(c.course_order),0)+1 into v_next_order
 from public.archer_training_courses c
 where c.session_id=v_source.session_id and c.account_id=v_actor;
 if v_next_order>100 then raise exception 'The session already contains the maximum number of courses' using errcode='22023'; end if;
 v_name:=pg_catalog.btrim(coalesce(nullif(p_course_name,''),v_source.course_name||' (copie)'));
 if pg_catalog.char_length(v_name) not between 1 and 160 then
  raise exception 'Course name must contain between 1 and 160 characters' using errcode='22023';
 end if;

 for v_old_id in
  select distinct value from (
   select v_source.configuration_snapshot->>'id' as value
   union all select v_source.configuration_snapshot->'course'->>'id'
   union all select v_source.configuration_snapshot->'rulesetSnapshot'->>'id'
   union all
   select t->'target'->>'id'
   from pg_catalog.jsonb_array_elements(v_source.configuration_snapshot->'targets') t
   union all
   select c->'component'->>'id'
   from pg_catalog.jsonb_array_elements(v_source.configuration_snapshot->'targets') t
   cross join lateral pg_catalog.jsonb_array_elements(coalesce(t->'components','[]'::jsonb)) c
   union all
   select p->>'id'
   from pg_catalog.jsonb_array_elements(v_source.configuration_snapshot->'targets') t
   cross join lateral pg_catalog.jsonb_array_elements(coalesce(t->'positions','[]'::jsonb)) p
   union all
   select a->>'id'
   from pg_catalog.jsonb_array_elements(v_source.configuration_snapshot->'targets') t
   cross join lateral pg_catalog.jsonb_array_elements(coalesce(t->'componentPositions','[]'::jsonb)) a
   union all
   select sc->'configuration'->>'id'
   from pg_catalog.jsonb_array_elements(v_source.configuration_snapshot->'targets') t
   cross join lateral pg_catalog.jsonb_array_elements(coalesce(t->'shootingConfigurations','[]'::jsonb)) sc
  ) ids where value is not null and value<>''
 loop
  if not (v_map ? v_old_id) then
   v_new_id:=pg_catalog.gen_random_uuid();
   v_map:=v_map||pg_catalog.jsonb_build_object(v_old_id,v_new_id::text);
  end if;
 end loop;

 v_snapshot:=app_private.remap_training_course_snapshot_ids(v_source.configuration_snapshot,v_map);
 -- Fixed target count is the authoritative boundary for the duplicate.
 -- This removes only stale trailing rows beyond the declared course length.
 if v_snapshot->'course'->>'targetMode'='fixed'
    and (v_snapshot->'course'->>'targetCount') ~ '^[0-9]+$' then
  select coalesce(pg_catalog.jsonb_agg(item order by ordinal),'[]'::jsonb)
  into v_targets
  from pg_catalog.jsonb_array_elements(v_snapshot->'targets') with ordinality as target_rows(item,ordinal)
  where ordinal <= (v_snapshot->'course'->>'targetCount')::integer;
  v_snapshot:=pg_catalog.jsonb_set(v_snapshot,'{targets}',v_targets,true);
 end if;
 v_snapshot:=pg_catalog.jsonb_set(v_snapshot,'{capturedAt}',pg_catalog.to_jsonb(pg_catalog.clock_timestamp()),true);
 v_snapshot:=pg_catalog.jsonb_set(v_snapshot,'{createdAt}',pg_catalog.to_jsonb(pg_catalog.clock_timestamp()),true);
 v_snapshot:=pg_catalog.jsonb_set(v_snapshot,'{course,name}',pg_catalog.to_jsonb(v_name),true);
 v_snapshot:=pg_catalog.jsonb_set(v_snapshot,'{course,order}',pg_catalog.to_jsonb(v_next_order),true);
 v_snapshot:=pg_catalog.jsonb_set(v_snapshot,'{course,createdAt}',pg_catalog.to_jsonb(pg_catalog.clock_timestamp()),true);
 if v_snapshot ? 'rulesetSnapshot' then
  v_snapshot:=pg_catalog.jsonb_set(v_snapshot,'{rulesetSnapshot,capturedAt}',pg_catalog.to_jsonb(pg_catalog.clock_timestamp()),true);
  v_snapshot:=pg_catalog.jsonb_set(v_snapshot,'{rulesetSnapshot,createdAt}',pg_catalog.to_jsonb(pg_catalog.clock_timestamp()),true);
 end if;
 if pg_catalog.pg_column_size(v_snapshot)>1048576 then
  raise exception 'The duplicated course snapshot exceeds the permitted size' using errcode='22023';
 end if;

 insert into public.archer_training_courses(account_id,session_id,course_order,course_name,configuration_snapshot)
 values(v_actor,v_source.session_id,v_next_order,v_name,v_snapshot)
 returning id into v_new_id;
 return v_new_id;
end;
$$;

revoke all on function public.duplicate_my_archer_training_course(uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.duplicate_my_archer_training_course(uuid,text) to authenticated;
commit;
