-- Rollback-only functional coverage; run in a scratch database.
begin;
do $test$
declare
 questions constant jsonb:='[{"question":"one"},{"question":"two"},{"question":"three"}]';
 webp constant text:='data:image/webp;base64,UklGRjoAAABXRUJQVlA4IC4AAADQAQCdASoFAAUAAUAmJaACdLoB+AADsAD++LUX/zNDPJR5cP/SbPE2eJs+AAAA';
 ip constant text:=repeat('0',64); owner_token constant text:=repeat('1',64); user_token constant text:=repeat('2',64);
 banned_token constant text:=repeat('3',64); incomplete_token constant text:=repeat('4',64);
 owner_id uuid; user_id uuid; banned_id uuid; disabled_id uuid; incomplete_id uuid;
 team uuid; fallback uuid; hidden uuid; archived uuid; personal uuid;
 output jsonb; expected jsonb; payload jsonb; hidden_id uuid;
begin
 insert into todo_v2.accounts(username,display_name,recovery) values('public_directory_owner','Directory Owner',questions) returning id into owner_id;
 insert into todo_v2.accounts(username,display_name,recovery) values('public_directory_user','Directory User',questions) returning id into user_id;
 insert into todo_v2.accounts(username,display_name,recovery) values('public_directory_banned','Directory Banned',questions) returning id into banned_id;
 insert into todo_v2.accounts(username,display_name,recovery,disabled) values('public_directory_disabled','Directory Disabled',questions,true) returning id into disabled_id;
 insert into todo_v2.accounts(username,display_name) values('public_directory_incomplete','Directory Incomplete') returning id into incomplete_id;
 insert into todo_v2.sessions(token_hash,account_id,expires_at) values
  (todo_v2.sha(owner_token),owner_id,now()+interval '1 hour'), (todo_v2.sha(user_token),user_id,now()+interval '1 hour'),
  (todo_v2.sha(banned_token),banned_id,now()+interval '1 hour'), (todo_v2.sha(incomplete_token),incomplete_id,now()+interval '1 hour');
 insert into todo_v2.spaces(name,discoverable,team_avatar,public_join_role) values('Public Directory Logo',true,webp,'editor') returning id into team;
 insert into todo_v2.spaces(name,discoverable) values('Public Directory Fallback',true) returning id into fallback;
 insert into todo_v2.spaces(name,discoverable,team_avatar) values('Private Directory Logo',false,webp) returning id into hidden;
 insert into todo_v2.spaces(name,discoverable,team_avatar,archived_at) values('Archived Directory Logo',true,webp,now()) returning id into archived;
 personal:=todo_v2.personal(owner_id);
 update todo_v2.spaces set discoverable=true where id=personal;
 insert into todo_v2.memberships values(team,owner_id,'owner'), (team,user_id,'viewer'), (team,disabled_id,'editor');
 insert into todo_v2.team_bans(space_id,account_id,prior_role) values(team,banned_id,'viewer');

 payload:=jsonb_build_object('spaceId',team);
 output:=todo_v2.dispatch('discover','{}',user_token,ip);
 expected:=jsonb_build_object('id',team,'name','Public Directory Logo','joinRole','editor','joined',true,'memberCount',2,
  'avatar','/api/public_team_avatar?spaceId='||team::text);
 if not exists(select from jsonb_array_elements(output->'teams') x where x=expected)
  or not exists(select from jsonb_array_elements(output->'teams') x where
     x=jsonb_build_object('id',fallback,'name','Public Directory Fallback','joinRole','viewer','joined',false,'memberCount',0,'avatar','/overspill-mark.svg'))
  or exists(select from jsonb_array_elements(output->'teams') x where x->>'id'=any(array[hidden::text,archived::text,personal::text]))
  or output::text like '%Directory Owner%' or output::text like '%data:image/%'
  then raise exception 'Unexpected public directory data: %',output;end if;
 output:=todo_v2.dispatch('public_team_avatar',payload,user_token,ip);
 if output is distinct from jsonb_build_object('avatar',webp) then raise exception 'Wrong logo response: %',output;end if;
 output:=todo_v2.dispatch('discover','{}',banned_token,ip);
 if exists(select from jsonb_array_elements(output->'teams') x where x->>'id'=team::text) then raise exception 'Banned user can see team: %',output;end if;
 output:=todo_v2.dispatch('public_team_avatar',payload,banned_token,ip);
 if output->>'status' is distinct from '404' then raise exception 'Logo fetched by banned user: %',output;end if;
 output:=todo_v2.dispatch('discover','{}',null,ip);
 if output->>'status' is distinct from '401' then raise exception 'Anonymous directory user: %',output;end if;
 output:=todo_v2.dispatch('public_team_avatar',payload,null,ip);
 if output->>'status' is distinct from '401' then raise exception 'Anonymous logo fetch: %',output;end if;
 output:=todo_v2.dispatch('public_team_avatar',payload,incomplete_token,ip);
 if output->>'status' is distinct from '428' then raise exception 'Logo fetched with unfinished setup: %',output;end if;
 foreach hidden_id in array array[hidden,archived,personal,fallback,gen_random_uuid()] loop
  output:=todo_v2.dispatch('public_team_avatar',jsonb_build_object('spaceId',hidden_id),owner_token,ip);
  if output->>'status' is distinct from '404' then raise exception 'Nonpublic or missing logo fetched: %',output;end if;
 end loop;
 output:=todo_v2.dispatch('public_team_avatar','{"spaceId":"not-a-uuid"}',user_token,ip);
 if output->>'status' is distinct from '404' then raise exception 'Invalid UUID did not match missing case: %',output;end if;
 update todo_v2.spaces set discoverable=false where id=team;
 output:=todo_v2.dispatch('public_team_avatar',payload,owner_token,ip);
 if output->>'status' is distinct from '404' then raise exception 'Logo fetched after making team private: %',output;end if;
end $test$;
rollback;
