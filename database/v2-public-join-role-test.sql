-- Rollback-only functional coverage; run in a scratch database.
begin;
do $test$
declare
 questions constant jsonb:='[{"question":"one"},{"question":"two"},{"question":"three"}]';
 ip constant text:=repeat('0',64); owner_token constant text:=repeat('1',64); admin_token constant text:=repeat('2',64);
 entrant_token constant text:=repeat('3',64); next_token constant text:=repeat('4',64); banned_token constant text:=repeat('5',64);
 owner_id uuid; admin_id uuid; entrant_id uuid; next_id uuid; banned_id uuid;
 team uuid; private_team uuid; payload jsonb; output jsonb; expected jsonb;
begin
 insert into todo_v2.accounts(username,display_name,recovery) values('public_join_owner','Join Owner',questions) returning id into owner_id;
 insert into todo_v2.accounts(username,display_name,recovery) values('public_join_admin','Join Admin',questions) returning id into admin_id;
 insert into todo_v2.accounts(username,display_name,recovery) values('public_join_entrant','Join Entrant',questions) returning id into entrant_id;
 insert into todo_v2.accounts(username,display_name,recovery) values('public_join_next','Join Next',questions) returning id into next_id;
 insert into todo_v2.accounts(username,display_name,recovery) values('public_join_banned','Join Banned',questions) returning id into banned_id;
 insert into todo_v2.sessions(token_hash,account_id,expires_at) values
  (todo_v2.sha(owner_token),owner_id,now()+interval '1 hour'), (todo_v2.sha(admin_token),admin_id,now()+interval '1 hour'),
  (todo_v2.sha(entrant_token),entrant_id,now()+interval '1 hour'), (todo_v2.sha(next_token),next_id,now()+interval '1 hour'),
  (todo_v2.sha(banned_token),banned_id,now()+interval '1 hour');
 output:=todo_v2.dispatch('team_create','{"name":"Public Team Test","discoverable":true}',owner_token,ip);
 team:=(output->>'spaceId')::uuid;
 output:=todo_v2.dispatch('team_create','{"name":"Private Team Test"}',owner_token,ip);
 private_team:=(output->>'spaceId')::uuid;
 payload:=jsonb_build_object('spaceId',team);
 insert into todo_v2.memberships values(team,admin_id,'admin');
 output:=todo_v2.dispatch('state',payload,owner_token,ip);
 if output->>'publicJoinRole' is distinct from 'viewer' then raise exception 'Default not Viewer: %',output;end if;
 output:=todo_v2.dispatch('discover','{}',entrant_token,ip);
 expected:=jsonb_build_object('id',team,'name','Public Team Test','joinRole','viewer','joined',false,'memberCount',2,'avatar','/overspill-mark.svg');
 if not output->'teams' @> jsonb_build_array(expected)
  or exists(select from jsonb_array_elements(output->'teams') x where x->>'id'=private_team::text)
  or not exists(select from jsonb_array_elements(output->'teams') x where x=expected) then
  raise exception 'Wrong directory in Viewer mode: %',output;
 end if;
 output:=todo_v2.dispatch('discover_join',payload||'{"expectedRole":"editor"}',entrant_token,ip);
 if output->>'status' is distinct from '409' then raise exception 'Stale as Editor succeeded in Viewer mode: %',output;end if;
 output:=todo_v2.dispatch('discover_join',payload,entrant_token,ip);
 if output?'error' or (select role from todo_v2.memberships where space_id=team and account_id=entrant_id) is distinct from 'viewer' then
  raise exception 'Legacy join did not grant Viewer: %',output;
 end if;
 output:=todo_v2.dispatch('team_settings',payload||'{"publicJoinRole":"editor"}',entrant_token,ip);
 if output->>'status' is distinct from '403' then raise exception 'Viewer could change public join role: %',output;end if;
 output:=todo_v2.dispatch('team_settings',payload||'{"publicJoinRole":"admin"}',admin_token,ip);
 if output->>'status' is distinct from '400' then raise exception 'Invalid role allowed: %',output;end if;
 output:=todo_v2.dispatch('team_settings',payload||'{"publicJoinRole":null}',admin_token,ip);
 if output->>'status' is distinct from '400' then raise exception 'Null role allowed: %',output;end if;
 output:=todo_v2.dispatch('team_settings',payload||'{"publicJoinRole":"editor"}',admin_token,ip);
 if output->>'publicJoinRole' is distinct from 'editor' then raise exception 'Admin cannot choose Editor: %',output;end if;
 output:=todo_v2.dispatch('team_settings',payload||'{"presence":true}',admin_token,ip);
 if output->>'publicJoinRole' is distinct from 'editor' then raise exception 'Unrelated change reset Editor: %',output;end if;
 output:=todo_v2.dispatch('discover','{}',next_token,ip);
 if not output->'teams' @> jsonb_build_array(expected||'{"joinRole":"editor","memberCount":3}') then raise exception 'Editor missing in directory: %',output;end if;
 output:=todo_v2.dispatch('discover_join',payload,next_token,ip);
 if output->>'status' is distinct from '409' then raise exception 'Legacy join grants Editor without confirming: %',output;end if;
 output:=todo_v2.dispatch('discover_join',payload||'{"expectedRole":"viewer"}',next_token,ip);
 if output->>'status' is distinct from '409' then raise exception 'Stale Viewer join grants Editor: %',output;end if;
 output:=todo_v2.dispatch('discover_join',payload||'{"expectedRole":"editor"}',next_token,ip);
 if output?'error' or (select role from todo_v2.memberships where space_id=team and account_id=next_id) is distinct from 'editor'
  or (select role from todo_v2.memberships where space_id=team and account_id=entrant_id) is distinct from 'viewer' then
  raise exception 'Confirmed Editor failed or existing Viewer was changed: %',output;
 end if;
 output:=todo_v2.dispatch('team_settings',payload||'{"publicJoinRole":"viewer"}',next_token,ip);
 if output->>'status' is distinct from '403' then raise exception 'Editor could change team settings: %',output;end if;
 insert into todo_v2.team_bans(space_id,account_id,prior_role) values(team,banned_id,'editor');
 output:=todo_v2.dispatch('discover','{}',banned_token,ip);
 if exists(select from jsonb_array_elements(output->'teams') x where x->>'id'=team::text) then raise exception 'Banned user can list team: %',output;end if;
 output:=todo_v2.dispatch('discover_join',payload||'{"expectedRole":"editor"}',banned_token,ip);
 if output->>'status' is distinct from '403' then raise exception 'Banned user can join: %',output;end if;
 output:=todo_v2.dispatch('discover_join',jsonb_build_object('spaceId',private_team,'expectedRole','editor'),banned_token,ip);
 if output->>'status' is distinct from '404' then raise exception 'Private team can be joined publicly: %',output;end if;
 output:=todo_v2.dispatch('team_settings',payload||'{"discoverable":false}',owner_token,ip);
 if output->>'publicJoinRole' is distinct from 'editor' or output->'discoverable' is distinct from 'false' then
  raise exception 'Making private reset Editor: %',output;
 end if;
end $test$;
rollback;
