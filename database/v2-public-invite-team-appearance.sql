-- Existing Todo v2 installs; apply after v2-username-policy.sql and v2-team-moderation.sql.
-- Fresh installs already include this change in database/v2-api.sql.
begin;
do $preflight$
begin
 if (select encode(sha256(convert_to(prosrc,'UTF8')),'hex') from pg_proc
     where oid='todo_v2.public_space(uuid,uuid)'::regprocedure) is distinct from '0e4d50d1bd39cf7c28410a61d7e6ba122a764ccca73810084f5211e08cb9d439' then
  raise exception 'Unexpected Todo v2 public_space definition; reconcile before applying invite and team appearance migration';
 end if;
 if (select encode(sha256(convert_to(prosrc,'UTF8')),'hex') from pg_proc
     where oid='todo_v2.dispatch(text,jsonb,text,text)'::regprocedure) is distinct from '16af938d02202a7d6077e243efc362fff5d3a89a921debb71aac160a1aa4aa29' then
  raise exception 'Unexpected Todo v2 dispatch definition; apply or reconcile username migration first';
 end if;
end
$preflight$;
-- Team avatar is deliberately public only via a live, unguessable invite token.
alter table todo_v2.spaces add column team_avatar text;
-- Keep a token hash for validation; only managers can retrieve active links from ciphertext.
alter table todo_v2.invites add column token_ciphertext bytea;
insert into todo_v2.config(key,value) values ('invite_token_encryption_key',encode(extensions.gen_random_bytes(32),'hex'));
create function todo_v2.valid_team_avatar(t text) returns boolean
language sql immutable strict set search_path='' as $$
 select case when octet_length(t) between 51 and 90000 and (length(t)-23)%4=0
   and t collate "C" ~ '^data:image/webp;base64,[A-Za-z0-9+/]+={0,2}$' then
  (select substring(b from 1 for 4)=decode('52494646','hex') and substring(b from 9 for 4)=decode('57454250','hex')
   and substring(b from 13 for 4) in (decode('56503820','hex'),decode('5650384c','hex'),decode('56503858','hex'))
   from (select decode(substring(t from 24),'base64') b) x)
  else false end
$$;
alter table todo_v2.spaces add constraint spaces_team_avatar_check
 check(team_avatar is null or (personal_owner is null and todo_v2.valid_team_avatar(team_avatar)));
create function todo_v2.team_avatar(team_name text,custom_avatar text) returns text
language sql immutable set search_path='' as $$
 select coalesce(custom_avatar,case when lower(btrim(team_name) collate "C")='overspill' then '/overspill-mark.svg' end)
$$;
create function todo_v2.invite_public_preview(token jsonb) returns jsonb
language plpgsql stable set search_path='' as $$
declare code text; result jsonb;
begin
 if jsonb_typeof(token) is distinct from 'string' then return '{"status":"expired"}'::jsonb;end if;
 code:=token #>> '{}';
 if length(code)<>48 or code collate "C" !~ '^[a-f0-9]{48}$' then return '{"status":"expired"}'::jsonb;end if;
 select jsonb_build_object('status','active','name',sp.name,'avatar',todo_v2.team_avatar(sp.name,sp.team_avatar),
  'memberCount',(select count(*) from todo_v2.memberships m join todo_v2.accounts a on a.id=m.account_id
                 where m.space_id=sp.id and not a.disabled))
 into result from todo_v2.invites inv join todo_v2.spaces sp on sp.id=inv.space_id
 where inv.token_hash=todo_v2.sha(code) and not inv.revoked and inv.expires_at>now()
   and inv.uses<inv.max_uses and sp.personal_owner is null and sp.archived_at is null;
 return coalesce(result,'{"status":"expired"}'::jsonb);
end$$;
revoke execute on function todo_v2.valid_team_avatar(text),todo_v2.team_avatar(text,text),todo_v2.invite_public_preview(jsonb) from public,anon,authenticated;

do $upgrade$
declare
 def text;
begin
 def:=pg_get_functiondef('todo_v2.public_space(uuid,uuid)'::regprocedure);
 if strpos(def,$old$'spaceName',s.name,'personal'$old$)=0 then raise exception 'Expected public_space replacement point is missing';end if;
 def:=replace(def,$old$'spaceName',s.name,'personal'$old$,$new$'spaceName',s.name,'teamAvatar',case when s.personal_owner is null then todo_v2.team_avatar(s.name,s.team_avatar) end,'personal'$new$);
 execute def;
 def:=pg_get_functiondef('todo_v2.dispatch(text,jsonb,text,text)'::regprocedure);
 if strpos(def,$old$ if op in ('login','legacy_claim','register','activate','recover_questions','recover_reset')$old$)=0 then raise exception 'Expected dispatch replacement point is missing';end if;
 def:=replace(def,$old$ if op in ('login','legacy_claim','register','activate','recover_questions','recover_reset')$old$,$new$ if op='invite_public_preview' then return todo_v2.invite_public_preview(p->'token');end if;
 if op in ('login','legacy_claim','register','activate','recover_questions','recover_reset')$new$);
 if strpos(def,$old$if op in ('team_delete','member_ban','member_unban','ban_list')$old$)=0 then raise exception 'Expected dispatch replacement point is missing';end if;
 def:=replace(def,$old$if op in ('team_delete','member_ban','member_unban','ban_list')$old$,$new$if op in ('team_settings','team_delete','member_ban','member_unban','ban_list')$new$);
 if strpos(def,$old$ n:=btrim(p->>'name');if n is null or length(n) not between 1 and 80 then return todo_v2.fail('Invalid team name');end if;
 update todo_v2.spaces set name=n,discoverable=coalesce(p->>'discoverable','false')='true',presence_enabled=coalesce((p->>'presence')::boolean,presence_enabled),data=jsonb_set(data,'{workspaces}',jsonb_build_array(jsonb_build_object('id',sid,'name',n))),revision=revision+1 where id=sid;if p->>'presence'='false' then delete from todo_v2.presence where space_id=sid;end if;return '{}'::jsonb;$old$)=0 then raise exception 'Expected dispatch replacement point is missing';end if;
 def:=replace(def,$old$ n:=btrim(p->>'name');if n is null or length(n) not between 1 and 80 then return todo_v2.fail('Invalid team name');end if;
 update todo_v2.spaces set name=n,discoverable=coalesce(p->>'discoverable','false')='true',presence_enabled=coalesce((p->>'presence')::boolean,presence_enabled),data=jsonb_set(data,'{workspaces}',jsonb_build_array(jsonb_build_object('id',sid,'name',n))),revision=revision+1 where id=sid;if p->>'presence'='false' then delete from todo_v2.presence where space_id=sid;end if;return '{}'::jsonb;$old$,$new$ n:=s.name;
 if p?'name' then
  n:=btrim(p->>'name');if jsonb_typeof(p->'name') is distinct from 'string' or length(n) not between 1 and 80 then return todo_v2.fail('Invalid team name');end if;
 end if;
 if p?'discoverable' and coalesce(p->>'discoverable','') not in ('true','false') then return todo_v2.fail('Invalid Discover setting');end if;
 if p?'presence' and coalesce(p->>'presence','') not in ('true','false') then return todo_v2.fail('Invalid presence setting');end if;
 if p?'avatar' and p->'avatar'<>'null'::jsonb and (jsonb_typeof(p->'avatar')<>'string'
  or not todo_v2.valid_team_avatar(p->>'avatar')) then return todo_v2.fail('Use an optimized WebP image');end if;
 update todo_v2.spaces set name=n,discoverable=coalesce((p->>'discoverable')::boolean,discoverable),
  presence_enabled=coalesce((p->>'presence')::boolean,presence_enabled),
  team_avatar=case when p?'avatar' then p->>'avatar' else team_avatar end,
  data=case when n is distinct from name then jsonb_set(data,'{workspaces}',jsonb_build_array(jsonb_build_object('id',sid,'name',n))) else data end,
  revision=revision+1 where id=sid returning * into s;
 if p->>'presence'='false' then delete from todo_v2.presence where space_id=sid;end if;
 return jsonb_build_object('teamAvatar',todo_v2.team_avatar(s.name,s.team_avatar));$new$);
 if strpos(def,$old$ if bid is null or bid=a.id or target_role='owner' or (v_role='admin' and target_role='admin') then return todo_v2.fail('Cannot modify this member',403);end if;$old$)=0 then raise exception 'Expected dispatch replacement point is missing';end if;
 def:=replace(def,$old$ if bid is null or bid=a.id or target_role='owner' or (v_role='admin' and target_role='admin') then return todo_v2.fail('Cannot modify this member',403);end if;$old$,$new$ if bid is null or bid=a.id or target_role='owner'
    or (op<>'member_role' and v_role='admin' and target_role='admin') then return todo_v2.fail('Cannot modify this member',403);end if;
 -- Team mutations share the space row lock. Never remove or demote the last enabled manager.
 if target_role='admin' and (op<>'member_role' or coalesce(p->>'role','') not in ('admin','owner')) and not exists(
  select 1 from todo_v2.memberships m join todo_v2.accounts ac on ac.id=m.account_id
  where m.space_id=sid and m.account_id<>bid and m.role in ('owner','admin') and not ac.disabled
 ) then return todo_v2.fail('The team must keep an active owner or administrator',403);end if;$new$);
 if strpos(def,$old$(v_role='admin' and target_role in ('owner','admin')) then return todo_v2.fail('Invalid role',403);end if;$old$)=0 then raise exception 'Expected dispatch replacement point is missing';end if;
 def:=replace(def,$old$(v_role='admin' and target_role in ('owner','admin')) then return todo_v2.fail('Invalid role',403);end if;$old$,$new$(v_role='admin' and target_role='owner') then return todo_v2.fail('Invalid role',403);end if;$new$);
 if strpos(def,$old$ if op='invite_list' then return jsonb_build_object('invites',(select coalesce(jsonb_agg(x),'[]') from (select id,role,expires_at,max_uses,uses,revoked,created_at from todo_v2.invites where space_id=sid order by created_at desc limit 100) x));end if;$old$)=0 then raise exception 'Expected dispatch replacement point is missing';end if;
 def:=replace(def,$old$ if op='invite_list' then return jsonb_build_object('invites',(select coalesce(jsonb_agg(x),'[]') from (select id,role,expires_at,max_uses,uses,revoked,created_at from todo_v2.invites where space_id=sid order by created_at desc limit 100) x));end if;$old$,$new$ if op='invite_list' then
  return jsonb_build_object('invites',(select coalesce(jsonb_agg(x),'[]') from (
   select i.id,i.role,i.expires_at,i.max_uses,i.uses,i.revoked,i.created_at,
    case when i.token_ciphertext is not null and i.expires_at>now() and i.uses<i.max_uses
         and (v_role='owner' or i.role<>'admin') then extensions.pgp_sym_decrypt(i.token_ciphertext,
          (select value from todo_v2.config where key='invite_token_encryption_key')) end as token
   from todo_v2.invites i where i.space_id=sid and not i.revoked order by i.created_at desc,i.id limit 100
  ) x));
 end if;$new$);
 if strpos(def,$old$ insert into todo_v2.invites(space_id,token_hash,role,expires_at,max_uses,created_by) values(sid,todo_v2.sha(code),target_role,now()+make_interval(days=>days),use_limit,a.id) returning * into inv;$old$)=0 then raise exception 'Expected dispatch replacement point is missing';end if;
 def:=replace(def,$old$ insert into todo_v2.invites(space_id,token_hash,role,expires_at,max_uses,created_by) values(sid,todo_v2.sha(code),target_role,now()+make_interval(days=>days),use_limit,a.id) returning * into inv;$old$,$new$ insert into todo_v2.invites(space_id,token_hash,role,expires_at,max_uses,created_by,token_ciphertext)
  values(sid,todo_v2.sha(code),target_role,now()+make_interval(days=>days),use_limit,a.id,
   extensions.pgp_sym_encrypt(code,(select value from todo_v2.config where key='invite_token_encryption_key'),'cipher-algo=aes256')) returning * into inv;$new$);
 if strpos(def,$old$ update todo_v2.invites set revoked=true where space_id=sid and id::text=p->>'inviteId' and (v_role='owner' or todo_v2.invites.role<>'admin');$old$)=0 then raise exception 'Expected dispatch replacement point is missing';end if;
 def:=replace(def,$old$ update todo_v2.invites set revoked=true where space_id=sid and id::text=p->>'inviteId' and (v_role='owner' or todo_v2.invites.role<>'admin');$old$,$new$ update todo_v2.invites set revoked=true,token_ciphertext=null where space_id=sid and id::text=p->>'inviteId' and (v_role='owner' or todo_v2.invites.role<>'admin');$new$);
 execute def;
end
$upgrade$;
commit;
