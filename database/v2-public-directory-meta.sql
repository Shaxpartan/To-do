-- Install after v2-public-join-role.
begin;
do $upgrade$
declare body text;
begin
 if (select encode(sha256(convert_to(prosrc,'UTF8')),'hex') from pg_proc
     where oid='todo_v2.dispatch(text,jsonb,text,text)'::regprocedure) is distinct from '70add93082dd4e23e672bf29585afd1a30c772051a3ade476db2159f4e257baf' then
  raise exception 'Unexpected Todo v2 dispatch definition; reconcile before updating the team directory';
 end if;
 body:=pg_get_functiondef('todo_v2.dispatch(text,jsonb,text,text)'::regprocedure);
 if strpos(body,$old$ if op='discover' then
 return jsonb_build_object('teams',(select coalesce(jsonb_agg(x),'[]') from (select sp.id,sp.name,sp.public_join_role as "joinRole" from todo_v2.spaces sp where sp.personal_owner is null and sp.archived_at is null and sp.discoverable and not exists(select 1 from todo_v2.memberships m where m.space_id=sp.id and m.account_id=a.id) and not exists(select 1 from todo_v2.team_bans ban where ban.space_id=sp.id and ban.account_id=a.id) order by sp.name limit 100) x));
 end if;
$old$)=0 or strpos(body,$old$ if op<>'presence' and not todo_v2.rate('user:'||a.id::text,180,60) then return todo_v2.fail('Too many requests',429);end if;
$old$)=0 then
  raise exception 'Missing Todo dispatch replacement point for the team directory';
 end if;
 body:=replace(body,$old$ if op='discover' then
 return jsonb_build_object('teams',(select coalesce(jsonb_agg(x),'[]') from (select sp.id,sp.name,sp.public_join_role as "joinRole" from todo_v2.spaces sp where sp.personal_owner is null and sp.archived_at is null and sp.discoverable and not exists(select 1 from todo_v2.memberships m where m.space_id=sp.id and m.account_id=a.id) and not exists(select 1 from todo_v2.team_bans ban where ban.space_id=sp.id and ban.account_id=a.id) order by sp.name limit 100) x));
 end if;
$old$,$new$ if op='discover' then
 return jsonb_build_object('teams',(
  select coalesce(jsonb_agg(directory_row order by directory_row.name,directory_row.id),'[]'::jsonb)
  from (
   select sp.id,sp.name,sp.public_join_role as "joinRole",
    exists(select 1 from todo_v2.memberships mine where mine.space_id=sp.id and mine.account_id=a.id) as joined,
    (select count(*) from todo_v2.memberships member_row join todo_v2.accounts member_account on member_account.id=member_row.account_id
      where member_row.space_id=sp.id and not member_account.disabled) as "memberCount",
    case when sp.has_avatar then '/api/public_team_avatar?spaceId='||sp.id::text else '/overspill-mark.svg' end as avatar
   from (
    select pub.id,pub.name,pub.public_join_role,(pub.team_avatar is not null) as has_avatar
    from todo_v2.spaces pub where pub.personal_owner is null and pub.archived_at is null and pub.discoverable
     and not exists(select 1 from todo_v2.team_bans ban where ban.space_id=pub.id and ban.account_id=a.id)
    order by pub.name,pub.id limit 100
   ) sp
  ) directory_row
 ));
 end if;
 if op='public_team_avatar' then
 if jsonb_typeof(p->'spaceId') is distinct from 'string' or
    p->>'spaceId' collate "C" !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
   then return todo_v2.fail('Team avatar not available',404);end if;
 select jsonb_build_object('avatar',sp.team_avatar) into result from todo_v2.spaces sp
 where sp.id=(p->>'spaceId')::uuid and sp.personal_owner is null and sp.archived_at is null and sp.discoverable
  and sp.team_avatar is not null
  and not exists(select 1 from todo_v2.team_bans ban where ban.space_id=sp.id and ban.account_id=a.id);
 return coalesce(result,todo_v2.fail('Team avatar not available',404));
 end if;
$new$);
 body:=replace(body,$old$ if op<>'presence' and not todo_v2.rate('user:'||a.id::text,180,60) then return todo_v2.fail('Too many requests',429);end if;
$old$,$new$ if op='public_team_avatar' then
  if not todo_v2.rate('team-logo:'||a.id::text,240,60) then return todo_v2.fail('Too many requests',429);end if;
 elsif op<>'presence' and not todo_v2.rate('user:'||a.id::text,180,60) then return todo_v2.fail('Too many requests',429);end if;
$new$);
 execute body;
end $upgrade$;
commit;
