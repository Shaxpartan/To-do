-- Run as the database owner against a v2 installation. Only temporary fixtures are changed.
begin;
do $test$
declare
  owner_id uuid; admin_id uuid; other_admin_id uuid; editor_id uuid; viewer_id uuid;
  test_space uuid; other_space_id uuid; personal_id uuid;
  owner_tok text := repeat('1',64); admin_tok text := repeat('2',64);
  other_admin_tok text := repeat('3',64); editor_tok text := repeat('4',64); viewer_tok text := repeat('5',64);
  ip text := repeat('a',64);
  ctx jsonb; r jsonb; invited text; original_data jsonb; op text;
begin
  insert into todo_v2.accounts(username,display_name,recovery) values('teamtest_owner','Owner','["x","y","z"]') returning id into owner_id;
  insert into todo_v2.accounts(username,display_name,recovery) values('teamtest_admin','Admin','["x","y","z"]') returning id into admin_id;
  insert into todo_v2.accounts(username,display_name,recovery) values('teamtest_peer','Peer','["x","y","z"]') returning id into other_admin_id;
  insert into todo_v2.accounts(username,display_name,recovery,avatar) values('teamtest_editor','Editor','["x","y","z"]','fixture avatar') returning id into editor_id;
  insert into todo_v2.accounts(username,display_name,recovery) values('teamtest_viewer','Viewer','["x","y","z"]') returning id into viewer_id;
  personal_id:=todo_v2.personal(owner_id);
  insert into todo_v2.sessions(token_hash,account_id,expires_at) values
   (todo_v2.sha(owner_tok),owner_id,now()+interval '1 hour'),
   (todo_v2.sha(admin_tok),admin_id,now()+interval '1 hour'),
   (todo_v2.sha(other_admin_tok),other_admin_id,now()+interval '1 hour'),
   (todo_v2.sha(editor_tok),editor_id,now()+interval '1 hour'),
   (todo_v2.sha(viewer_tok),viewer_id,now()+interval '1 hour');
  test_space:=(todo_v2.dispatch('team_create','{"name":"Moderation Test","discoverable":true}',owner_tok,ip)->>'spaceId')::uuid;
  other_space_id:=(todo_v2.dispatch('team_create','{"name":"Other Test"}',owner_tok,ip)->>'spaceId')::uuid;
  ctx:=jsonb_build_object('spaceId',test_space);
  insert into todo_v2.memberships(space_id,account_id,role) values
   (test_space,admin_id,'admin'),(test_space,other_admin_id,'admin'),
   (test_space,editor_id,'editor'),(test_space,viewer_id,'viewer'),(other_space_id,editor_id,'editor');
  select data into original_data from todo_v2.spaces where id=test_space;

  if (todo_v2.dispatch('team_leave',ctx,owner_tok,ip)->>'status') is distinct from '403'
     or (todo_v2.dispatch('team_leave',ctx,admin_tok,ip)->>'status') is distinct from '403' then raise exception 'Leadership can leave';end if;
  r:=todo_v2.dispatch('team_leave',ctx,viewer_tok,ip);
  if (r ? 'error')
     or exists(select from todo_v2.memberships where account_id=viewer_id and space_id=test_space) then raise exception 'Viewer cannot leave';end if;
  foreach op in array array['member_remove','member_ban'] loop
   if (todo_v2.dispatch(op,ctx||jsonb_build_object('accountId',owner_id),admin_tok,ip)->>'status') is distinct from '403'
      or (todo_v2.dispatch(op,ctx||jsonb_build_object('accountId',other_admin_id),admin_tok,ip)->>'status') is distinct from '403'
      or (todo_v2.dispatch(op,ctx||jsonb_build_object('accountId',admin_id),admin_tok,ip)->>'status') is distinct from '403'
      then raise exception 'Leadership hierarchy not enforced for %',op;end if;
  end loop;
  invited:=todo_v2.dispatch('invite_create',ctx||'{"role":"editor","days":7,"maxUses":10}',owner_tok,ip)->>'token';
  if invited is null then raise exception 'Could not create fixture invitation';end if;
  if todo_v2.dispatch('member_remove',ctx||jsonb_build_object('accountId',editor_id),admin_tok,ip) ? 'error' then raise exception 'Admin cannot kick editor';end if;
  if (todo_v2.dispatch('invite_join',jsonb_build_object('token',invited),editor_tok,ip)->>'spaceId') is distinct from test_space::text then raise exception 'Kick incorrectly prevents rejoin';end if;
  if todo_v2.dispatch('member_ban',ctx||jsonb_build_object('accountId',editor_id),admin_tok,ip) ? 'error' then raise exception 'Admin cannot ban editor';end if;
  if (todo_v2.dispatch('ban_list',ctx,admin_tok,ip)->'bans'->0->>'id') is distinct from editor_id::text then raise exception 'Ban list missing editor';end if;
  if (todo_v2.dispatch('ban_list',ctx,editor_tok,ip)->>'status') is distinct from '403' then raise exception 'Non-leadership can inspect bans';end if;
  if exists(select from todo_v2.memberships where account_id=editor_id and space_id=test_space)
     or not exists(select from todo_v2.memberships where account_id=editor_id and space_id=other_space_id) then raise exception 'Ban did not affect only the selected team';end if;
  foreach op in array array['invite_preview','invite_join','discover_join'] loop
   if (todo_v2.dispatch(op,ctx||jsonb_build_object('token',invited),editor_tok,ip)->>'status') is distinct from '403' then
    raise exception 'Banned member could use %',op;
   end if;
  end loop;
  if exists(select from jsonb_array_elements(todo_v2.dispatch('discover','{}',editor_tok,ip)->'teams') t where t->>'id'=test_space::text) then raise exception 'Banned member can still discover team';end if;
  if todo_v2.dispatch('member_unban',ctx||jsonb_build_object('accountId',editor_id),admin_tok,ip) ? 'error' then raise exception 'Admin cannot undo editor ban';end if;
  if exists(select from todo_v2.memberships where account_id=editor_id and space_id=test_space) then raise exception 'Unban reinstates membership';end if;
  if (todo_v2.dispatch('discover_join',ctx,editor_tok,ip)->>'spaceId') is distinct from test_space::text then raise exception 'Unbanned member cannot rejoin';end if;
  r:=todo_v2.dispatch('member_ban',ctx||jsonb_build_object('accountId',other_admin_id),owner_tok,ip);
  if (r ? 'error')
     or (todo_v2.dispatch('member_unban',ctx||jsonb_build_object('accountId',other_admin_id),admin_tok,ip)->>'status') is distinct from '403' then raise exception 'Owner cannot administer peer ban or admin can undo it';end if;
  if (todo_v2.dispatch('team_delete',ctx||'{"name":"Moderation Test"}',editor_tok,ip)->>'status') is distinct from '403'
     or (todo_v2.dispatch('team_delete',ctx||'{"name":"moderation test"}',admin_tok,ip)->>'status') is distinct from '400'
     or (todo_v2.dispatch('team_delete',jsonb_build_object('spaceId',personal_id,'name','Personal'),owner_tok,ip)->>'status') is distinct from '403'
     then raise exception 'Delete authorization or exact name not enforced';end if;
  if not (todo_v2.dispatch('avatar',ctx||jsonb_build_object('accountId',editor_id),owner_tok,ip) ? 'avatar') then raise exception 'Team avatar missing before archive';end if;
  if todo_v2.dispatch('team_delete',ctx||'{"name":"Moderation Test"}',admin_tok,ip) ? 'error' then raise exception 'Admin cannot delete team';end if;
  if not exists(select from todo_v2.spaces where id=test_space and archived_at is not null and data=original_data)
     or not exists(select from todo_v2.memberships where space_id=test_space and account_id=owner_id) then raise exception 'Soft deletion failed to preserve team';end if;
  foreach op in array array['state','state_put','presence','export','invite_list','invite_create','ban_list','team_settings','team_delete','team_leave','member_remove','member_ban','member_unban','avatar','invite_preview','invite_join','discover_join'] loop
   r:=todo_v2.dispatch(op,ctx||jsonb_build_object('accountId',editor_id,'token',invited),owner_tok,ip);
   if (r->>'status') is distinct from '404' then raise exception 'Archived team accessible through %: %',op,r;end if;
  end loop;
  if exists(select from jsonb_array_elements(todo_v2.dispatch('me','{}',owner_tok,ip)->'spaces') x where x->>'id'=test_space::text)
     or exists(select from jsonb_array_elements(todo_v2.dispatch('export','{"kind":"account"}',owner_tok,ip)->'spaces') x where x->>'name'='Moderation Test')
     or exists(select from jsonb_array_elements(todo_v2.dispatch('discover','{}',viewer_tok,ip)->'teams') x where x->>'id'=test_space::text)
     or todo_v2.public_space(test_space,owner_id) is not null
     or (todo_v2.dispatch('state','{}',owner_tok,ip)->>'spaceId') is distinct from other_space_id::text
     then raise exception 'Archived team still leaks through workspace or discovery metadata';end if;
  if has_table_privilege('anon','todo_v2.team_bans','SELECT') or has_table_privilege('authenticated','todo_v2.team_bans','INSERT')
     then raise exception 'Direct ban access exposed';end if;
end
$test$;
rollback;
