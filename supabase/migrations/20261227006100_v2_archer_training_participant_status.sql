-- Archery Manager V2
-- Let the owner of a collective training update attendance and completion status.
begin;
create function public.update_my_archer_training_participant_status(
 p_participant_id uuid,
 p_status text
)
returns void
language plpgsql
security definer
set search_path=''
as $$
declare v_actor uuid:=auth.uid();
begin
 if v_actor is null or not exists(
  select 1 from public.user_accounts u where u.id=v_actor and u.status='active'
 ) then
  raise exception 'An active personal account is required' using errcode='42501';
 end if;
 if p_status not in ('present','withdrawn','completed') then
  raise exception 'Invalid participant status' using errcode='22023';
 end if;
 update public.archer_training_participants
 set status=p_status
 where id=p_participant_id and owner_account_id=v_actor;
 if not found then
  raise exception 'Training participant not found' using errcode='42501';
 end if;
end;
$$;
revoke all on function public.update_my_archer_training_participant_status(uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.update_my_archer_training_participant_status(uuid,text) to authenticated;
comment on function public.update_my_archer_training_participant_status(uuid,text) is
 'Updates attendance status only for a participant in a session owned by the active authenticated Archer.';
commit;
