-- Rollback-only regressions. Use an isolated Todo v2 test installation.
begin;
do $tests$
declare
 ip text:=repeat('a',64);
 owner_token text:=repeat('b',64);
 admin_token text:=repeat('c',64);
 peer_token text:=repeat('d',64);
 viewer_token text:=repeat('e',64);
 owner_id uuid; admin_id uuid; peer_id uuid; viewer_id uuid; disabled_id uuid;
 team_id uuid; other_id uuid; invite_id uuid; admin_invite_id uuid;
 code text; admin_code text; r jsonb; settings jsonb; role_args jsonb; p jsonb;
 expired constant jsonb:='{"status":"expired"}';
 webp constant text:='data:image/webp;base64,UklGRjoAAABXRUJQVlA4IC4AAADQAQCdASoFAAUAAUAmJaACdLoB+AADsAD++LUX/zNDPJR5cP/SbPE2eJs+AAAA';
 questions constant jsonb:='[{"question":"One"},{"question":"Two"},{"question":"Three"}]';
begin
 insert into todo_v2.accounts(username,display_name,recovery) values('preview_owner','Owner',questions) returning id into owner_id;
 insert into todo_v2.accounts(username,display_name,recovery) values('preview_admin','Admin',questions) returning id into admin_id;
 insert into todo_v2.accounts(username,display_name,recovery) values('preview_peer','Peer',questions) returning id into peer_id;
 insert into todo_v2.accounts(username,display_name,recovery) values('preview_viewer','Viewer',questions) returning id into viewer_id;
 insert into todo_v2.accounts(username,display_name,recovery,disabled) values('preview_disabled','Disabled',questions,true) returning id into disabled_id;
 insert into todo_v2.sessions(token_hash,account_id,expires_at) values
  (todo_v2.sha(owner_token),owner_id,now()+interval '1 hour'),(todo_v2.sha(admin_token),admin_id,now()+interval '1 hour'),
  (todo_v2.sha(peer_token),peer_id,now()+interval '1 hour'),(todo_v2.sha(viewer_token),viewer_id,now()+interval '1 hour');
 r:=todo_v2.dispatch('team_create','{"name":"Overspill", "discoverable":true}',owner_token,ip);
 if r?'error' then raise exception 'Team creation: %',r;end if;
 team_id:=(r->>'spaceId')::uuid;
 r:=todo_v2.dispatch('team_create','{"name":"Overspill Studios"}',owner_token,ip);
 other_id:=(r->>'spaceId')::uuid;
 if (todo_v2.dispatch('state',jsonb_build_object('spaceId',other_id),owner_token,ip)->'teamAvatar') is distinct from 'null'::jsonb then
  raise exception 'Ordinary team receives logo fallback';
 end if;
 insert into todo_v2.memberships values(team_id,admin_id,'admin'),(team_id,peer_id,'admin'),(team_id,viewer_id,'viewer'),(team_id,disabled_id,'editor');
 p:=jsonb_build_object('spaceId',team_id);
 r:=todo_v2.dispatch('invite_create',p||'{"role":"editor","maxUses":5,"days":7}',owner_token,ip);
 if r?'error' then raise exception 'Invite creation: %',r;end if;
 code:=r->>'token'; invite_id:=(r->>'id')::uuid;
 r:=todo_v2.dispatch('invite_public_preview',jsonb_build_object('token',code),null,ip);
 if r is distinct from '{"status":"active","name":"Overspill","avatar":"/overspill-mark.svg","memberCount":4}'::jsonb then
  raise exception 'Public preview leaked data or returned incorrect preview %',r;
 end if;
 r:=todo_v2.dispatch('invite_preview',jsonb_build_object('token',code),null,ip);
 if r->>'status' is distinct from '401' then raise exception 'Existing private preview loosened: %',r;end if;
 if exists(select 1 from todo_v2.invites where id=invite_id and uses<>0) then raise exception 'Preview consumed invite';end if;
 r:=todo_v2.dispatch('invite_create',p||'{"role":"admin","maxUses":5,"days":7}',owner_token,ip);
 if r?'error' then raise exception 'Admin invite creation: %',r;end if;
 admin_invite_id:=(r->>'id')::uuid; admin_code:=r->>'token';
 if not exists(select 1 from todo_v2.invites where id=invite_id and token_ciphertext is not null and token_hash=todo_v2.sha(code)) then raise exception 'Link not recoverably encrypted';end if;
 r:=todo_v2.dispatch('invite_list',p,owner_token,ip);
 if not exists(select from jsonb_array_elements(r->'invites') v where v->>'id'=admin_invite_id::text and v->>'token'=admin_code) then raise exception 'Owner could not recover admin link';end if;
 r:=todo_v2.dispatch('invite_list',p,admin_token,ip);
 if not exists(select from jsonb_array_elements(r->'invites') v where v->>'id'=invite_id::text and v->>'token'=code)
 or exists(select from jsonb_array_elements(r->'invites') v where v->>'id'=admin_invite_id::text and v->>'token' is not null)
 then raise exception 'Admin invite link visibility violated';end if;
 r:=todo_v2.dispatch('invite_list',p,viewer_token,ip);
 if r->>'status' is distinct from '403' then raise exception 'Viewer could list invite links';end if;
 r:=todo_v2.dispatch('invite_revoke',p||jsonb_build_object('inviteId',admin_invite_id),owner_token,ip);
 if r?'error' or exists(select from todo_v2.invites where id=admin_invite_id and (not revoked or token_ciphertext is not null)) then raise exception 'Revoke did not remove ciphertext';end if;
 r:=todo_v2.dispatch('invite_list',p,owner_token,ip);
 if exists(select from jsonb_array_elements(r->'invites') v where v->>'id'=admin_invite_id::text) then raise exception 'Revoked invite still listed';end if;

 if has_function_privilege('anon','todo_v2.invite_public_preview(jsonb)','EXECUTE') then raise exception 'Helper is not internal';end if;
 r:=todo_v2.dispatch('team_settings',p||jsonb_build_object('avatar',webp),viewer_token,ip);
 if r->>'status' is distinct from '403' then raise exception 'Viewer could change image: %',r;end if;
 r:=todo_v2.dispatch('team_settings',p||'{"avatar":"https://attacker.example/image"}',admin_token,ip);
 if r->>'status' is distinct from '400' then raise exception 'Remote image allowed: %',r;end if;
 r:=todo_v2.dispatch('team_settings',p||'{"avatar":"data:image/webp;base64,AAAAAAAAAAAAAAAAAAAAAAAAAAAA"}',admin_token,ip);
 if r->>'status' is distinct from '400' then raise exception 'Fake WebP accepted: %',r;end if;
 r:=todo_v2.dispatch('team_settings',p||jsonb_build_object('avatar',webp),admin_token,ip);
 if r->>'teamAvatar' is distinct from webp then raise exception 'Admin photo upload: %',r;end if;
 r:=todo_v2.dispatch('state',p,viewer_token,ip);
 if r->>'teamAvatar' is distinct from webp or r->>'discoverable' is distinct from 'true'
  or r->>'presenceEnabled' is distinct from 'true' or r->>'spaceName' is distinct from 'Overspill' then raise exception 'Partial settings mutated other fields: %',r;end if;
 r:=todo_v2.dispatch('invite_public_preview',jsonb_build_object('token',code),null,ip);
 if r->>'avatar' is distinct from webp then raise exception 'Public custom avatar: %',r;end if;
 r:=todo_v2.dispatch('team_settings',p||'{"name":"Overspill","presence":false}',owner_token,ip);
 if r->>'teamAvatar' is distinct from webp then raise exception 'General settings removed image: %',r;end if;
 r:=todo_v2.dispatch('team_settings',p||'{"avatar":null}',admin_token,ip);
 if r->>'teamAvatar' is distinct from '/overspill-mark.svg' then raise exception 'Avatar removal did not restore brand default: %',r;end if;
 r:=todo_v2.dispatch('team_settings','{"avatar":null}',admin_token,ip);
 if r->>'status' is distinct from '400' then raise exception 'Implicit wrong-team mutation: %',r;end if;
 role_args:=p||jsonb_build_object('accountId',peer_id);
 r:=todo_v2.dispatch('member_remove',role_args,admin_token,ip);
 if r->>'status' is distinct from '403' then raise exception 'Admin can kick peer: %',r;end if;
 r:=todo_v2.dispatch('member_ban',role_args,admin_token,ip);
 if r->>'status' is distinct from '403' then raise exception 'Admin can ban peer: %',r;end if;
 r:=todo_v2.dispatch('member_role',role_args||'{"role":"editor"}',admin_token,ip);
 if r->>'status' is distinct from '403' then raise exception 'Admin demoted peer: %',r;end if;
 r:=todo_v2.dispatch('member_role',role_args||'{"role":"editor"}',owner_token,ip);
 if r?'error' or (select role from todo_v2.memberships where space_id=team_id and account_id=peer_id)<>'editor' then raise exception 'Creator could not demote peer: %',r;end if;
 r:=todo_v2.dispatch('member_role',role_args||'{"role":"admin"}',admin_token,ip);
 if r?'error' or (select role from todo_v2.memberships where space_id=team_id and account_id=peer_id)<>'admin' then raise exception 'Admin could not promote other member: %',r;end if;
 r:=todo_v2.dispatch('member_role',p||jsonb_build_object('accountId',owner_id,'role','viewer'),admin_token,ip);
 if r->>'status' is distinct from '403' then raise exception 'Owner demotion allowed: %',r;end if;
 r:=todo_v2.dispatch('member_role',role_args||'{"role":"owner"}',admin_token,ip);
 if r->>'status' is distinct from '403' then raise exception 'Admin handed out ownership: %',r;end if;
 r:=todo_v2.dispatch('member_role',p||jsonb_build_object('accountId',admin_id,'role','viewer'),admin_token,ip);
 if r->>'status' is distinct from '403' then raise exception 'Self-demotion allowed: %',r;end if;
 update todo_v2.invites set revoked=true where id=invite_id;
 if todo_v2.dispatch('invite_public_preview',jsonb_build_object('token',code),null,ip) is distinct from expired then raise exception 'Revoked link leaked data';end if;
 update todo_v2.invites set revoked=false, expires_at=now()-interval '1 second' where id=invite_id;
 if todo_v2.dispatch('invite_public_preview',jsonb_build_object('token',code),null,ip) is distinct from expired then raise exception 'Expired link leaked data';end if;
 update todo_v2.invites set expires_at=now()+interval '1 hour', uses=max_uses where id=invite_id;
 if todo_v2.dispatch('invite_public_preview',jsonb_build_object('token',code),null,ip) is distinct from expired then raise exception 'Exhausted link leaked data';end if;
 update todo_v2.invites set uses=0 where id=invite_id;
 update todo_v2.spaces set archived_at=now() where id=team_id;
 if todo_v2.dispatch('invite_public_preview',jsonb_build_object('token',code),null,ip) is distinct from expired then raise exception 'Archived team leaked data';end if;
 foreach settings in array array['{}'::jsonb,'{"token":[]}'::jsonb,jsonb_build_object('token',repeat('f',48)),jsonb_build_object('token',' '||code)] loop
  if todo_v2.dispatch('invite_public_preview',settings,null,ip) is distinct from expired then raise exception 'Malformed or absent token leaked data';end if;
 end loop;
end
$tests$;
rollback;
