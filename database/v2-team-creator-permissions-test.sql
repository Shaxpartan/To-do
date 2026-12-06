-- Rollback-only integration regression; use an isolated installed Todo v2.
begin;
do $test$
declare
 mk constant jsonb:='[{"question":"one"},{"question":"two"},{"question":"three"}]';
 ip constant text:=repeat('a',64);
 original_token constant text:=repeat('b',64);
 other_owner_token constant text:=repeat('c',64);
 admin_token constant text:=repeat('d',64);
 creator_id uuid; other_owner_id uuid; admin_id uuid; member_id uuid; personal_id uuid;
 team_id uuid; legacy_id uuid; imported_id uuid;
 args jsonb; result jsonb; action text;
begin
 insert into todo_v2.accounts(username,display_name,recovery) values('creator_test_first','First',mk) returning id into creator_id;
 insert into todo_v2.accounts(username,display_name,recovery) values('creator_test_second','Second',mk) returning id into other_owner_id;
 insert into todo_v2.accounts(username,display_name,recovery) values('creator_test_admin','Admin',mk) returning id into admin_id;
 insert into todo_v2.accounts(username,display_name,recovery) values('creator_test_member','Member',mk) returning id into member_id;
 insert into todo_v2.sessions(token_hash,account_id,expires_at) values
  (todo_v2.sha(original_token),creator_id,now()+interval '1 hour'),(todo_v2.sha(other_owner_token),other_owner_id,now()+interval '1 hour'),
  (todo_v2.sha(admin_token),admin_id,now()+interval '1 hour');
 result:=todo_v2.dispatch('team_create','{"name":"Created Team"}',original_token,ip);
 team_id:=(result->>'spaceId')::uuid;
 if team_id is null or (select creator_account_id from todo_v2.spaces where id=team_id) is distinct from creator_id then
  raise exception 'New team creator is missing: %',result;
 end if;
 insert into todo_v2.memberships values(team_id,other_owner_id,'owner'),(team_id,admin_id,'admin'),(team_id,member_id,'editor');
 select todo_v2.personal(creator_id) into personal_id;
 if (todo_v2.dispatch('state',jsonb_build_object('spaceId',team_id),original_token,ip)->'canManageAdmin') is distinct from 'true'::jsonb
 or (todo_v2.dispatch('state',jsonb_build_object('spaceId',team_id),other_owner_token,ip)->'canManageAdmin') is distinct from 'false'::jsonb
 or (todo_v2.dispatch('state',jsonb_build_object('spaceId',team_id),admin_token,ip)->'canManageAdmin') is distinct from 'false'::jsonb
 or (todo_v2.dispatch('state',jsonb_build_object('spaceId',personal_id),original_token,ip)->'canManageAdmin') is distinct from 'false'::jsonb then
  raise exception 'Bad canManageAdmin projection';
 end if;
 args:=jsonb_build_object('spaceId',team_id,'accountId',member_id);
 result:=todo_v2.dispatch('member_role',args||'{"role":"admin"}',admin_token,ip);
 if result?'error' or (select role from todo_v2.memberships where space_id=team_id and account_id=member_id) is distinct from 'admin' then
  raise exception 'Admin could not promote another member: %',result;
 end if;
 foreach action in array array['member_remove','member_ban','member_role'] loop
  if (todo_v2.dispatch(action,args||'{"role":"viewer"}',other_owner_token,ip)->>'status') is distinct from '403'
  or (todo_v2.dispatch(action,args||'{"role":"editor"}',admin_token,ip)->>'status') is distinct from '403' then
   raise exception 'Non-creator bypassed admin protection through %',action;
  end if;
 end loop;
 if (todo_v2.dispatch('member_role',args||'{"role":"owner"}',other_owner_token,ip)->>'status') is distinct from '403' then
  raise exception 'Non-creator owner can remove protections by assigning admin to owner';
 end if;
 if (todo_v2.dispatch('member_role',jsonb_build_object('spaceId',team_id,'accountId',other_owner_id,'role','admin'),original_token,ip)->>'status') is distinct from '403' then
  raise exception 'Creator can demote another owner';
 end if;
 if (todo_v2.dispatch('team_leave',jsonb_build_object('spaceId',team_id),admin_token,ip)->>'status') is distinct from '403' then
  raise exception 'Admin can bypass moderation via leave';
 end if;
 result:=todo_v2.dispatch('member_role',args||'{"role":"viewer"}',original_token,ip);
 if result ? 'error' or (select role from todo_v2.memberships where space_id=team_id and account_id=member_id) is distinct from 'viewer' then
  raise exception 'Original creator cannot demote administrator';
 end if;
 result:=todo_v2.dispatch('member_role',args||'{"role":"admin"}',other_owner_token,ip);
 if result ? 'error' then raise exception 'Non-creator owner cannot promote administrator: %',result;end if;
 result:=todo_v2.dispatch('member_remove',args,original_token,ip);
 if result ? 'error' or exists(select from todo_v2.memberships where space_id=team_id and account_id=member_id) then
  raise exception 'Non-creator owner cannot promote or creator cannot remove administrator';
 end if;
 result:=todo_v2.dispatch('member_ban',jsonb_build_object('spaceId',team_id,'accountId',admin_id),original_token,ip);
 if result ? 'error' or not exists(select from todo_v2.team_bans where space_id=team_id and account_id=admin_id and prior_role='admin') then
  raise exception 'Original creator cannot ban administrator';
 end if;
 -- Legacy teams fail closed even if they appear to have precisely one owner.
 insert into todo_v2.spaces(name) values('Legacy Team') returning id into legacy_id;
 insert into todo_v2.memberships values(legacy_id,creator_id,'owner'),(legacy_id,member_id,'admin');
 args:=jsonb_build_object('spaceId',legacy_id,'accountId',member_id);
 if (todo_v2.dispatch('state',args,original_token,ip)->'canManageAdmin') is distinct from 'false'::jsonb
 or (todo_v2.dispatch('member_role',args||'{"role":"viewer"}',original_token,ip)->>'status') is distinct from '403'
 or (todo_v2.dispatch('member_remove',args,original_token,ip)->>'status') is distinct from '403' then
  raise exception 'Unverified legacy owner was granted creator privileges';
 end if;
 update todo_v2.spaces set creator_account_id=creator_id where id=legacy_id; -- Simulate separately proven external record.
 update todo_v2.memberships set role='admin' where space_id=legacy_id and account_id=creator_id; -- Deliberately simulate abnormal data.
 if (todo_v2.dispatch('state',args,original_token,ip)->'canManageAdmin') is distinct from 'false'::jsonb
 or (todo_v2.dispatch('member_role',args||'{"role":"viewer"}',original_token,ip)->>'status') is distinct from '403' then
  raise exception 'Creator without current ownership granted moderation';
 end if;
 result:=todo_v2.dispatch('import','{"backup":{"format":"overspill-todo","version":2,"kind":"account","spaces":[{"name":"Test Copy","personal":false,"data":{"tasks":[],"projects":[],"activity":[],"workspaces":[]}}]}}',original_token,ip);
 select id into imported_id from todo_v2.spaces where name='Test Copy (imported)' and creator_account_id=creator_id;
 if result?'error' or imported_id is null then raise exception 'New private imported team has no creator: %',result;end if;
end
$test$;
rollback;
