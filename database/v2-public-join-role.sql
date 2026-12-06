-- Install after v2-project-import. Existing teams and memberships keep their access.
begin;
do $preflight$
begin
 if (select encode(sha256(convert_to(prosrc,'UTF8')),'hex') from pg_proc
     where oid='todo_v2.public_space(uuid,uuid)'::regprocedure) is distinct from 'f7d961c3491043b9fbf9882e00e211cc8a4c542dc7e8aef2da78fff3e0293c6a' then
  raise exception 'Unexpected Todo v2 public_space definition; reconcile before enabling public join roles';
 end if;
 if (select encode(sha256(convert_to(prosrc,'UTF8')),'hex') from pg_proc
     where oid='todo_v2.dispatch(text,jsonb,text,text)'::regprocedure) is distinct from '2113aa9b5812964abba9d67cc3bc22cd058e4e3b3259a281ba705df5df8cb298' then
  raise exception 'Unexpected Todo v2 dispatch definition; reconcile before enabling public join roles';
 end if;
end $preflight$;
alter table todo_v2.spaces add column public_join_role text not null default 'viewer' check(public_join_role in ('viewer','editor'));
do $upgrade$
declare body text;
begin
 body:=pg_get_functiondef('todo_v2.public_space(uuid,uuid)'::regprocedure);
 if strpos(body,$old$'discoverable',s.discoverable,'presenceEnabled'$old$)=0 then raise exception 'Missing Todo public_space replacement point'; end if;
 body:=replace(body,$old$'discoverable',s.discoverable,'presenceEnabled'$old$,$new$'discoverable',s.discoverable,'publicJoinRole',s.public_join_role,'presenceEnabled'$new$);
 execute body;
 body:=pg_get_functiondef('todo_v2.dispatch(text,jsonb,text,text)'::regprocedure);
 if strpos(body,$old$select sp.id,sp.name from todo_v2.spaces sp where sp.personal_owner is null and sp.archived_at is null and sp.discoverable$old$)=0 then raise exception 'Missing Todo dispatch replacement point'; end if;
 body:=replace(body,$old$select sp.id,sp.name from todo_v2.spaces sp where sp.personal_owner is null and sp.archived_at is null and sp.discoverable$old$,$new$select sp.id,sp.name,sp.public_join_role as "joinRole" from todo_v2.spaces sp where sp.personal_owner is null and sp.archived_at is null and sp.discoverable$new$);
 if strpos(body,$old$if s.id is null then return todo_v2.fail('Team not available',404);end if;target_role:='viewer';$old$)=0 then raise exception 'Missing Todo dispatch replacement point'; end if;
 body:=replace(body,$old$if s.id is null then return todo_v2.fail('Team not available',404);end if;target_role:='viewer';$old$,$new$if s.id is null then return todo_v2.fail('Team not available',404);end if;target_role:=s.public_join_role;$new$);
 if strpos(body,$old$ insert into todo_v2.memberships values(s.id,a.id,target_role);$old$)=0 then raise exception 'Missing Todo dispatch replacement point'; end if;
 body:=replace(body,$old$ insert into todo_v2.memberships values(s.id,a.id,target_role);$old$,$new$ if op='discover_join' then
  if p?'expectedRole' then
   if jsonb_typeof(p->'expectedRole') is distinct from 'string'
      or p->>'expectedRole' not in ('viewer','editor') then return todo_v2.fail('Choose Viewer or Editor',400);end if;
   if p->>'expectedRole' is distinct from target_role then
    return todo_v2.fail('How people join this team changed. Refresh and try again.',409);
   end if;
  elsif target_role is distinct from 'viewer' then
   return todo_v2.fail('How people join this team changed. Refresh and try again.',409);
  end if;
 end if;
 insert into todo_v2.memberships values(s.id,a.id,target_role);$new$);
 if strpos(body,$old$ if p?'presence' and coalesce(p->>'presence','') not in ('true','false') then return todo_v2.fail('Invalid presence setting');end if;$old$)=0 then raise exception 'Missing Todo dispatch replacement point'; end if;
 body:=replace(body,$old$ if p?'presence' and coalesce(p->>'presence','') not in ('true','false') then return todo_v2.fail('Invalid presence setting');end if;$old$,$new$ if p?'presence' and coalesce(p->>'presence','') not in ('true','false') then return todo_v2.fail('Invalid presence setting');end if;
 if p?'publicJoinRole' and (jsonb_typeof(p->'publicJoinRole') is distinct from 'string'
    or p->>'publicJoinRole' not in ('viewer','editor')) then return todo_v2.fail('Choose Viewer or Editor',400);end if;$new$);
 if strpos(body,$old$  presence_enabled=coalesce((p->>'presence')::boolean,presence_enabled),$old$)=0 then raise exception 'Missing Todo dispatch replacement point'; end if;
 body:=replace(body,$old$  presence_enabled=coalesce((p->>'presence')::boolean,presence_enabled),$old$,$new$  presence_enabled=coalesce((p->>'presence')::boolean,presence_enabled),
  public_join_role=coalesce(p->>'publicJoinRole',public_join_role),$new$);
 if strpos(body,$old$ return jsonb_build_object('teamAvatar',todo_v2.team_avatar(s.name,s.team_avatar));$old$)=0 then raise exception 'Missing Todo dispatch replacement point'; end if;
 body:=replace(body,$old$ return jsonb_build_object('teamAvatar',todo_v2.team_avatar(s.name,s.team_avatar));$old$,$new$ return jsonb_build_object('teamAvatar',todo_v2.team_avatar(s.name,s.team_avatar),'publicJoinRole',s.public_join_role,'discoverable',s.discoverable);$new$);
 execute body;
end $upgrade$;
commit;
