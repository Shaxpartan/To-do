begin;
do $test$
declare pair record; expected jsonb; first jsonb; same jsonb; changed jsonb; unknown jsonb; tested integer:=0; full_bytes bigint:=0; small_bytes bigint:=0;
begin
 for pair in select m.space_id,m.account_id from todo_v2.memberships m join todo_v2.accounts a on a.id=m.account_id join todo_v2.spaces s on s.id=m.space_id where not a.disabled and s.archived_at is null loop
  select todo_v2.public_space(pair.space_id,pair.account_id)||jsonb_build_object('user',a.display_name,'platformAdmin',a.platform_admin,'spaces',todo_v2.account_spaces(a.id)) into expected from todo_v2.accounts a where a.id=pair.account_id;
  first:=todo_v2.state_snapshot(pair.space_id,pair.account_id,null);
  if first is null or first-'syncVersion' is distinct from expected or coalesce(first->>'syncVersion','') !~ '^[a-f0-9]{64}$' then raise exception 'Full snapshot mismatch';end if;
  same:=todo_v2.state_snapshot(pair.space_id,pair.account_id,first->>'syncVersion');
  if same->'unchanged' is distinct from 'true'::jsonb or same?'data' or same->'revision' is distinct from first->'revision' then raise exception 'Conditional snapshot mismatch';end if;
  changed:=todo_v2.state_snapshot(pair.space_id,pair.account_id,repeat('0',64));
  if changed is distinct from first then raise exception 'Stale token must return full snapshot';end if;
  unknown:=todo_v2.state_snapshot(pair.space_id,gen_random_uuid(),first->>'syncVersion');
  if unknown is not null then raise exception 'Nonmember snapshot exposed';end if;
  full_bytes:=full_bytes+octet_length(first::text);small_bytes:=small_bytes+octet_length(same::text);tested:=tested+1;
 end loop;
 if tested=0 or small_bytes>=full_bytes then raise exception 'Snapshot savings not verified';end if;
end $test$;
rollback;
