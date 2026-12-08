-- Expanded logical ceilings; retain anti-abuse safeguards.
begin;
create or replace function todo_v2.valid_data(d jsonb) returns boolean language plpgsql set search_path='' as $$
declare t jsonb;p jsonb;c jsonb;parent jsonb;task_index jsonb;pids text[]:='{}';visited text[];depth int;tid text;
begin
 if jsonb_typeof(d) is distinct from 'object' or octet_length(d::text)>24000000 then return false;end if;
 if jsonb_typeof(d->'tasks') is distinct from 'array' or jsonb_typeof(d->'projects') is distinct from 'array' or jsonb_typeof(d->'activity') is distinct from 'array' then return false;end if;
 if jsonb_array_length(d->'tasks')>50000 or jsonb_array_length(d->'projects')>1000 or jsonb_array_length(d->'activity')>300 then return false;end if;
 for p in select value from jsonb_array_elements(d->'projects') loop
 if jsonb_typeof(p)<>'object' or coalesce(p->>'id','') !~ '^[A-Za-z0-9_-]{1,80}$' or p->>'id'=any(pids) or coalesce(length(p->>'name'),0) not between 1 and 80 or coalesce(length(p->>'description'),0)>2000 or coalesce(p->>'color','') !~ '^#[0-9A-Fa-f]{6}$' then return false;end if;
 if p- array['id','name','description','color','workspace']<>'{}' then return false;end if;
 pids:=array_append(pids,p->>'id');
 end loop;
 for t in select value from jsonb_array_elements(d->'tasks') loop
 if jsonb_typeof(t)<>'object' or coalesce(t->>'id','') !~ '^[A-Za-z0-9_-]{1,80}$' or coalesce(length(t->>'title'),0) not between 1 and 160 or coalesce(length(t->>'description'),0)>10000 or coalesce(length(t->>'labels'),0)>500 or coalesce(length(t->>'assignee'),0)>32 or coalesce(t->>'status','') not in ('To do','In progress','Done') or coalesce(t->>'priority','') not in ('Low','Medium','High') or coalesce(t->>'due','') !~ '^([0-9]{4}-[0-9]{2}-[0-9]{2})?$' then return false;end if;
 if t-array['id','title','parentId','description','project','assignee','assignees','status','priority','due','labels','checklist','comments','created']<>'{}' then return false;end if;
 if t?'assignees' then
  if jsonb_typeof(t->'assignees') is distinct from 'array' then return false;end if;
  if jsonb_array_length(t->'assignees')>1000 then return false;end if;
  if exists(select 1 from jsonb_array_elements(t->'assignees') x where jsonb_typeof(x) is distinct from 'string' or length(x#>>'{}') not between 1 and 32) then return false;end if;
 end if;
 if coalesce(t->>'project','')<>'' and not(t->>'project'=any(pids)) then return false;end if;
 if coalesce(jsonb_typeof(t->'checklist'),'array')<>'array' or coalesce(jsonb_typeof(t->'comments'),'array')<>'array' then return false;end if;
 if coalesce(jsonb_array_length(t->'checklist'),0)>100 or coalesce(jsonb_array_length(t->'comments'),0)>200 then return false;end if;
 for c in select value from jsonb_array_elements(coalesce(t->'checklist','[]')) loop
 if jsonb_typeof(c)<>'object' or coalesce(length(c->>'title'),0) not between 1 and 500 or jsonb_typeof(c->'done') is distinct from 'boolean' or c-array['title','done']<>'{}' then return false;end if;
 end loop;
 for c in select value from jsonb_array_elements(coalesce(t->'comments','[]')) loop
 if jsonb_typeof(c)<>'object' or coalesce(length(c->>'text'),0) not between 1 and 4000 or coalesce(length(c->>'user'),0)>32 or coalesce(length(c->>'time'),0)>80 or c-array['user','text','time']<>'{}' then return false;end if;
 end loop;
 end loop;
 select coalesce(jsonb_object_agg(value->>'id',jsonb_build_object('project',value->>'project','parentId',value->>'parentId')),'{}'::jsonb) into task_index from jsonb_array_elements(d->'tasks');
 if (select count(*) from jsonb_object_keys(task_index))<>jsonb_array_length(d->'tasks') then return false;end if;
 for t in select value from jsonb_array_elements(d->'tasks') where value->>'parentId' is not null loop
 visited:=array[t->>'id'];tid:=t->>'parentId';depth:=0;
 while tid is not null loop
 depth:=depth+1;if depth>12 or tid=any(visited) or not task_index?tid then return false;end if;
 parent:=task_index->tid;
 if coalesce(parent->>'project','')<>coalesce(t->>'project','') then return false;end if;
 visited:=array_append(visited,tid);tid:=parent->>'parentId';
 end loop;end loop;
 return true;
exception when others then return false;
end$$;
create or replace function todo_v2.sanitize_task(t jsonb,before jsonb,actor text,member_names text[]) returns jsonb language plpgsql set search_path='' as $$
declare c jsonb;old_comments jsonb;new_comments jsonb;i int;assigned jsonb;chosen jsonb;
begin
 if jsonb_typeof(t->'id')<>'string' or jsonb_typeof(t->'title')<>'string' then return null;end if;
 -- Preserve all assignees when a cached single-assignee client edits another field.
 if t?'assignees' and not coalesce(before?'assignees' and t->'assignees'=before->'assignees' and coalesce(t->>'assignee','')<>coalesce(before->>'assignee',''),false) then
  chosen:=t->'assignees';
 elsif before?'assignees' and coalesce(t->>'assignee','')=coalesce(before->>'assignee','') then
  chosen:=before->'assignees';
 else
  chosen:=case when coalesce(t->>'assignee','')='' then '[]'::jsonb else jsonb_build_array(t->>'assignee') end;
 end if;
 select coalesce(jsonb_agg(name order by first_pos),'[]'::jsonb) into assigned
 from (select name,min(pos) as first_pos from jsonb_array_elements_text(chosen) with ordinality x(name,pos) where name=any(member_names) group by name) names;
 if t?'assignees' or before?'assignees' then t:=t||jsonb_build_object('assignees',assigned);end if;
 t:=t||jsonb_build_object('assignee',coalesce(assigned->>0,''));
 old_comments:=coalesce(before->'comments','[]');new_comments:=coalesce(t->'comments','[]');
 if jsonb_array_length(new_comments)<jsonb_array_length(old_comments) then return null;end if;
 for i in 0..jsonb_array_length(old_comments)-1 loop
 if new_comments->i is distinct from old_comments->i then return null;end if;
 end loop;
 for i in jsonb_array_length(old_comments)..jsonb_array_length(new_comments)-1 loop
 c:=new_comments->i;
 old_comments:=old_comments||jsonb_build_array(jsonb_build_object('user',actor,'text',c->>'text','time',now()));
 end loop;
 t:=t||jsonb_build_object('comments',old_comments,'created',coalesce(before->>'created',now()::text));

 return t;
end$$;
create or replace function todo_v2.sanitize_state(d jsonb,old jsonb,sid uuid,actor text,member_names text[]) returns jsonb language plpgsql set search_path='' as $$
declare out_tasks jsonb;out_projects jsonb;bad int;
begin
 if not todo_v2.valid_data(d) then return null;end if;
 if exists(select 1 from jsonb_array_elements(d->'projects') p where jsonb_typeof(p->'id') is distinct from 'string' or jsonb_typeof(p->'name') is distinct from 'string') then return null;end if;
 select coalesce(jsonb_agg(p||jsonb_build_object('workspace',sid::text) order by pos),'[]'::jsonb) into out_projects from jsonb_array_elements(d->'projects') with ordinality x(p,pos);
 with prior as materialized (select value->>'id' as id,value from jsonb_array_elements(old->'tasks')),
 transformed as materialized (select pos,todo_v2.sanitize_task(t,prior.value,actor,member_names) as task from jsonb_array_elements(d->'tasks') with ordinality x(t,pos) left join prior on prior.id=t->>'id')
 select coalesce(jsonb_agg(task order by pos),'[]'::jsonb),count(*) filter(where task is null) into out_tasks,bad from transformed;
 if bad>0 then return null;end if;
 return jsonb_build_object('workspaces',old->'workspaces','projects',out_projects,'tasks',out_tasks,'activity',old->'activity');
end$$;
create or replace function todo_v2.auth(op text,p jsonb,tok text,ip text) returns jsonb language plpgsql set search_path='' as $$
declare a todo_v2.accounts%rowtype;n text;pw text;q jsonb;code text;days int;
begin
 n:=lower(todo_v2.trim_username(p->>'username'));pw:=p->>'password';
 if not todo_v2.rate('auth-global',120,60) or not todo_v2.rate('auth-ip:'||ip,25,600) then return todo_v2.fail('Too many attempts. Try again later.',429);end if;
 if op='register' and (jsonb_typeof(p->'username') is distinct from 'string' or not todo_v2.valid_new_username(todo_v2.trim_username(p->>'username'))) then
  return todo_v2.fail('Username must have at least 3 letters and use only letters, numbers, and spaces (15 characters max)');
 end if;
 if n is null or (n !~ '^[a-z0-9_][a-z0-9_-]{2,31}$' and not todo_v2.valid_new_username(n)) or coalesce(length(pw),0)>128 then return todo_v2.fail('Invalid username or credentials');end if;
 if not todo_v2.rate('auth-name:'||n,8,900) then return todo_v2.fail('Too many attempts. Try again later.',429);end if;
 select * into a from todo_v2.accounts where username=n for update;
 if op in ('recover_questions','recover_reset') then
 if a.id is null or a.disabled or a.recovery_hash is null or a.recovery_hash is distinct from todo_v2.sha(lower(btrim(p->>'code'))) then return todo_v2.fail('Incorrect recovery information');end if;
 if op='recover_questions' then return jsonb_build_object('questions',(select jsonb_agg(x->>'question' order by ord) from jsonb_array_elements(a.recovery) with ordinality z(x,ord)));end if;
 if not todo_v2.valid_password(pw) or not todo_v2.check_questions(a.recovery,p->'answers') then return todo_v2.fail('Incorrect recovery information or password too short');end if;
 code:=encode(extensions.gen_random_bytes(24),'hex');
 update todo_v2.accounts set password_hash=todo_v2.hash_password(pw),recovery_hash=todo_v2.sha(code),legacy_password=false,activation_hash=null,activation_until=null where id=a.id;
 delete from todo_v2.sessions where account_id=a.id;
 return jsonb_build_object('recoveryCode',code);
 end if;
 if tok is null or tok !~ '^[a-f0-9]{64}$' then return todo_v2.fail('Invalid session');end if;
 if op='register' then
 if not todo_v2.rate('register-ip:'||ip,5,3600) or not todo_v2.rate('register-global',60,3600) then return todo_v2.fail('Registration limit reached',429);end if;
 if a.id is not null or todo_v2.username_reserved(n) then return todo_v2.fail('Username unavailable',409);end if;
 if (select count(*) from todo_v2.accounts)>=1000000 then return todo_v2.fail('Registration capacity reached',429);end if;
 if not todo_v2.valid_password(pw) then return todo_v2.fail('Password must be 8–128 characters');end if;
 q:=todo_v2.setup_questions(p->'questions');if q is null then return todo_v2.fail('Provide 3–5 different questions and answers');end if;
 code:=encode(extensions.gen_random_bytes(24),'hex');
 insert into todo_v2.accounts(username,display_name,password_hash,recovery,recovery_hash) values(n,todo_v2.trim_username(p->>'username'),todo_v2.hash_password(pw),q,todo_v2.sha(code)) on conflict(username) do nothing returning * into a;
 if a.id is null then return todo_v2.fail('Username unavailable',409);end if;
 perform todo_v2.personal(a.id);
 elsif op='activate' then
 if a.id is null or a.disabled or a.activation_until is null or a.activation_until<=now() or a.activation_hash is null or a.activation_hash is distinct from todo_v2.sha(p->>'activation') or not todo_v2.valid_password(pw) then return todo_v2.fail('Invalid or expired activation');end if;
 q:=todo_v2.setup_questions(p->'questions');if q is null then return todo_v2.fail('Provide 3–5 different questions and answers');end if;
 code:=encode(extensions.gen_random_bytes(24),'hex');
 update todo_v2.accounts set password_hash=todo_v2.hash_password(pw),recovery=q,recovery_hash=todo_v2.sha(code),activation_hash=null,activation_until=null,legacy_password=false where id=a.id returning * into a;
 delete from todo_v2.sessions where account_id=a.id;
 perform todo_v2.personal(a.id);
 elsif op in ('login','legacy_claim') then
 -- legacy_claim is internal-only: the Worker must first verify the old credential.
 if op='legacy_claim' and a.id is not null and a.legacy_password and a.password_hash is null and not a.disabled and length(pw) between 1 and 128 then
 update todo_v2.accounts set password_hash=todo_v2.hash_password(pw) where id=a.id returning * into a;
 end if;
 if a.id is null or a.password_hash is null or a.disabled or pw is null then return todo_v2.fail('Incorrect username or password',401);end if;
 if not todo_v2.check_password(pw,a.password_hash) then
 if not(a.legacy_password and (todo_v2.check_password(pw||',',a.password_hash) or (right(pw,1)=',' and todo_v2.check_password(left(pw,-1),a.password_hash)))) then return todo_v2.fail('Incorrect username or password',401);end if;
 end if;
 else return todo_v2.fail('Unknown authentication operation',404);
 end if;
 days:=case when p->>'remember'='true' then 30 else 1 end;
 delete from todo_v2.sessions where account_id=a.id and expires_at<=now();
 if (select count(*) from todo_v2.sessions where account_id=a.id)>=100 then return todo_v2.fail('Session limit reached. Sign out of another device.',429);end if;
 insert into todo_v2.sessions(token_hash,account_id,expires_at) values(todo_v2.sha(tok),a.id,now()+make_interval(days=>days));
 return jsonb_build_object('user',a.display_name,'needsSetup',jsonb_array_length(a.recovery)<3,'recoveryCode',code);
end$$;
create or replace function todo_v2.dispatch(op text,p jsonb,tok text,ip text) returns jsonb language plpgsql set search_path='' as $$
declare a todo_v2.accounts%rowtype;b todo_v2.accounts%rowtype;s todo_v2.spaces%rowtype;inv todo_v2.invites%rowtype;
 v_role text;target_role text;n text;pw text;q jsonb;code text;sid uuid;bid uuid;result jsonb;d jsonb;source jsonb;item jsonb;entries jsonb;tmp jsonb;member_names text[];dest_project text;
 nt int;np int;total_tasks int:=0;total_projects int:=0;total_teams int:=0;use_limit int;days int;new_space boolean;affected int;
begin
 if ip is null or ip !~ '^[a-f0-9]{64}$' or jsonb_typeof(p) is distinct from 'object' or octet_length(p::text)>28000000 then return todo_v2.fail('Invalid request');end if;
 if op='invite_public_preview' then return todo_v2.invite_public_preview(p->'token');end if;
 if op in ('login','legacy_claim','register','activate','recover_questions','recover_reset') then return todo_v2.auth(op,p,tok,ip);end if;
 if tok is null or tok !~ '^[a-f0-9]{64}$' then return todo_v2.fail('Sign in required',401);end if;
 select ac.* into a from todo_v2.sessions se join todo_v2.accounts ac on ac.id=se.account_id where se.token_hash=todo_v2.sha(tok) and se.expires_at>now() and not ac.disabled;
 if a.id is null then return todo_v2.fail('Sign in required',401);end if;
 if op='public_team_avatar' then
  if not todo_v2.rate('team-logo:'||a.id::text,240,60) then return todo_v2.fail('Too many requests',429);end if;
 elsif op<>'presence' and not todo_v2.rate('user:'||a.id::text,180,60) then return todo_v2.fail('Too many requests',429);end if;
 if random()<0.01 then
 delete from todo_v2.rate_limits where key in (select key from todo_v2.rate_limits where window_start<now()-interval '2 days' limit 200);
 delete from todo_v2.sessions where token_hash in (select token_hash from todo_v2.sessions where expires_at<now() limit 100);
 end if;
 if op='logout' then delete from todo_v2.sessions where token_hash=todo_v2.sha(tok);return '{}'::jsonb;end if;
 if op='me' then return jsonb_build_object('user',a.display_name,'platformAdmin',a.platform_admin,'needsSetup',jsonb_array_length(a.recovery)<3,'avatar',case when a.avatar is not null then '/api/avatar?accountId='||a.id::text||'&v='||a.avatar_version::text else null end,'spaces',todo_v2.account_spaces(a.id));end if;
 if op='setup' then
 if not todo_v2.rate('setup:'||a.id::text,5,900) then return todo_v2.fail('Too many attempts',429);end if;
 select * into a from todo_v2.accounts where id=a.id for update;
 pw:=p->>'currentPassword';
 if not todo_v2.check_password(pw,a.password_hash) and not(a.legacy_password and (todo_v2.check_password(pw||',',a.password_hash) or (right(pw,1)=',' and todo_v2.check_password(left(pw,-1),a.password_hash)))) then return todo_v2.fail('Incorrect current password');end if;
 if not todo_v2.valid_password(p->>'password') then return todo_v2.fail('Password must be 8–128 characters');end if;
 q:=todo_v2.setup_questions(p->'questions');if q is null then return todo_v2.fail('Provide 3–5 different questions and answers');end if;
 code:=encode(extensions.gen_random_bytes(24),'hex');
 update todo_v2.accounts set password_hash=todo_v2.hash_password(p->>'password'),recovery=q,recovery_hash=todo_v2.sha(code),legacy_password=false,activation_hash=null,activation_until=null where id=a.id;
 delete from todo_v2.sessions where account_id=a.id and token_hash<>todo_v2.sha(tok);
 perform todo_v2.personal(a.id);
 return jsonb_build_object('recoveryCode',code);
 end if;
 if jsonb_array_length(a.recovery)<3 then return todo_v2.fail('Complete account setup first',428);end if;
 if op='profile' then
 if not todo_v2.rate('profile:'||a.id::text,10,3600) then return todo_v2.fail('Too many profile updates',429);end if;
 if p->>'avatar' is not null and (length(p->>'avatar')>90000 or p->>'avatar' !~ '^data:image/webp;base64,[A-Za-z0-9+/]+={0,2}$') then return todo_v2.fail('Use an optimized WebP image');end if;
 update todo_v2.accounts set avatar=p->>'avatar',avatar_version=gen_random_uuid() where id=a.id;return '{}'::jsonb;
 end if;
 if op='avatar' then
 select * into b from todo_v2.accounts where id::text=p->>'accountId' and not disabled;
 if b.id is null or (coalesce(p->>'spaceId','')='' and b.id<>a.id)
   or (coalesce(p->>'spaceId','')<>'' and not exists(
    select 1 from todo_v2.memberships ma join todo_v2.memberships mb on mb.space_id=ma.space_id
    join todo_v2.spaces sp on sp.id=ma.space_id
    where ma.account_id=a.id and mb.account_id=b.id and sp.archived_at is null
      and (sp.personal_owner is null or (sp.personal_owner=a.id and b.id=a.id))
      and sp.id::text=p->>'spaceId'
   )) then return todo_v2.fail('Profile not found',404);end if;
 if b.avatar is null then return todo_v2.fail('Profile picture not found',404);end if;
 return jsonb_build_object('avatar',b.avatar,'version',b.avatar_version);
 end if;
 if op='admin_list' then
 if not a.platform_admin then return todo_v2.fail('Forbidden',403);end if;
 return jsonb_build_object('accounts',(select coalesce(jsonb_agg(x),'[]') from (select id,display_name as username,disabled,platform_admin as admin,(password_hash is not null) as active from todo_v2.accounts where username>coalesce(p->>'after','') order by username limit 100) x));
 end if;
 if op='admin_create' then
 if not a.platform_admin then return todo_v2.fail('Forbidden',403);end if;
 if not todo_v2.rate('admin-create:'||a.id::text,20,86400) or not todo_v2.rate('register-global',60,3600) then return todo_v2.fail('Account creation limit reached',429);end if;
 n:=lower(todo_v2.trim_username(p->>'username'));pw:=p->>'password';
 if jsonb_typeof(p->'username') is distinct from 'string' or not todo_v2.valid_new_username(todo_v2.trim_username(p->>'username')) then
  return todo_v2.fail('Username must have at least 3 letters and use only letters, numbers, and spaces (15 characters max)');
 end if;
 if todo_v2.username_reserved(n) then return todo_v2.fail('Username unavailable',409);end if;
 if coalesce(pw,'')<>'' and not todo_v2.valid_password(pw) then return todo_v2.fail('Invalid username or password');end if;
 if (select count(*) from todo_v2.accounts)>=1000000 then return todo_v2.fail('Account capacity reached',429);end if;
 code:=encode(extensions.gen_random_bytes(24),'hex');
 insert into todo_v2.accounts(username,display_name,password_hash,activation_hash,activation_until) values(n,todo_v2.trim_username(p->>'username'),case when coalesce(pw,'')='' then null else todo_v2.hash_password(pw) end,todo_v2.sha(code),now()+interval '7 days') on conflict(username) do nothing returning id into bid;
 if bid is null then return todo_v2.fail('Username unavailable',409);end if;
 return jsonb_build_object('username',todo_v2.trim_username(p->>'username'),'activation',code);
 end if;
 if op='admin_disable' then
 if not a.platform_admin then return todo_v2.fail('Forbidden',403);end if;
 select * into b from todo_v2.accounts where id::text=p->>'accountId' for update;
 if b.id is null or b.platform_admin then return todo_v2.fail('Cannot modify this account',403);end if;
 update todo_v2.accounts set disabled=coalesce(p->>'disabled','true')='true' where id=b.id;
 if coalesce(p->>'disabled','true')='true' then delete from todo_v2.sessions where account_id=b.id;end if;
 return '{}'::jsonb;
 end if;
 if op='discover' then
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
 if op='team_create' then
 if not todo_v2.rate('team-create:'||a.id::text,5,86400) then return todo_v2.fail('Team creation limit reached',429);end if;
 perform 1 from todo_v2.accounts where id=a.id for update;
 n:=btrim(p->>'name');
 if n is null or length(n) not between 1 and 80 then return todo_v2.fail('Team name must be 1–80 characters');end if;
 if (select count(*) from todo_v2.memberships m join todo_v2.spaces sp on sp.id=m.space_id where m.account_id=a.id and m.role='owner' and sp.personal_owner is null and sp.archived_at is null)>=100 or (select count(*) from todo_v2.memberships m join todo_v2.spaces sp on sp.id=m.space_id where m.account_id=a.id and sp.archived_at is null)>=501 then return todo_v2.fail('Team limit reached',429);end if;
 insert into todo_v2.spaces(name,discoverable,creator_account_id) values(n,coalesce(p->>'discoverable','false')='true',a.id) returning id into sid;
 update todo_v2.spaces set data=todo_v2.empty_space(n,sid) where id=sid;
 insert into todo_v2.memberships values(sid,a.id,'owner');
 return jsonb_build_object('spaceId',sid);
 end if;
 if op in ('invite_preview','invite_join','discover_join') then
 if not todo_v2.rate('join:'||a.id::text,20,3600) then return todo_v2.fail('Too many join requests',429);end if;
 if op='discover_join' then
 select * into s from todo_v2.spaces where id::text=p->>'spaceId' and discoverable and personal_owner is null and archived_at is null for update;
 if s.id is null then return todo_v2.fail('Team not available',404);end if;target_role:=s.public_join_role;
 else
 code:=p->>'token';if code is null or code !~ '^[a-f0-9]{48}$' then return todo_v2.fail('Invalid or expired invitation',404);end if;
 select * into inv from todo_v2.invites where token_hash=todo_v2.sha(code);
 if inv.id is null then return todo_v2.fail('Invalid or expired invitation',404);end if;
 select * into s from todo_v2.spaces where id=inv.space_id and personal_owner is null and archived_at is null for update;
 select * into inv from todo_v2.invites where id=inv.id for update;
 if s.id is null or inv.id is null or inv.revoked or inv.expires_at<=now() or inv.uses>=inv.max_uses then return todo_v2.fail('Invalid or expired invitation',404);end if;
 target_role:=inv.role;
 end if;
 -- Both join routes and moderation lock the same space row before checking the ban or membership.
 if exists(select 1 from todo_v2.team_bans ban where ban.space_id=s.id and ban.account_id=a.id) then return todo_v2.fail('You are banned from this team',403);end if;
 if op='invite_preview' then return jsonb_build_object('spaceId',s.id,'name',s.name,'role',target_role,'expiresAt',inv.expires_at);end if;
 perform 1 from todo_v2.accounts where id=a.id for update;
 if exists(select 1 from todo_v2.memberships where space_id=s.id and account_id=a.id) then return jsonb_build_object('spaceId',s.id,'alreadyMember',true);end if;
 if (select count(*) from todo_v2.memberships m join todo_v2.spaces sp on sp.id=m.space_id where m.account_id=a.id and sp.archived_at is null)>=501 or (select count(*) from todo_v2.memberships where space_id=s.id)>=1000 then return todo_v2.fail('Membership limit reached',429);end if;
 if op='discover_join' then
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
 insert into todo_v2.memberships values(s.id,a.id,target_role);
 if op='invite_join' then update todo_v2.invites set uses=uses+1 where id=inv.id;end if;
 return jsonb_build_object('spaceId',s.id);
 end if;
 -- Account export includes only memberships held by this account. No credential, token or avatar fields.
 if op='export' and p->>'kind'='account' then
 if not todo_v2.rate('export:'||a.id::text,10,3600) then return todo_v2.fail('Export limit reached',429);end if;
 if (select coalesce(sum(octet_length(sp.data::text)),0) from todo_v2.memberships m join todo_v2.spaces sp on sp.id=m.space_id where m.account_id=a.id and sp.archived_at is null)>5000000 then return todo_v2.fail('Account export too large. Export individual workspaces.',413);end if;
 return jsonb_build_object('format','overspill-todo','version',2,'kind','account','username',a.display_name,'spaces',(select coalesce(jsonb_agg(jsonb_build_object('name',sp.name,'personal',sp.personal_owner is not null,'data',sp.data-'avatars')),'[]') from todo_v2.memberships m join todo_v2.spaces sp on sp.id=m.space_id where m.account_id=a.id and sp.archived_at is null));
 end if;
 -- Account restore deliberately creates private copies; it never restores roles, credentials or invite tokens.
 if op='import' and p->'backup'->>'kind'='account' then
 if p?'projectId' or p?'revision' then return todo_v2.fail('Restore an account backup separately. It cannot target an existing workspace or project');end if;
 if not todo_v2.rate('import:'||a.id::text,5,3600) then return todo_v2.fail('Import limit reached',429);end if;
 source:=p->'backup';entries:=source->'spaces';
 if source->>'format' is distinct from 'overspill-todo' or source->>'version' is distinct from '2' or jsonb_typeof(entries) is distinct from 'array' then return todo_v2.fail('Invalid backup');end if;
 if jsonb_array_length(entries) not between 1 and 101 or octet_length(source::text)>1800000 then return todo_v2.fail('Backup exceeds import limit',413);end if;
 perform 1 from todo_v2.accounts where id=a.id for update;
 for item in select value from jsonb_array_elements(entries) loop
 d:=item->'data';if not todo_v2.valid_data(d) or coalesce(length(item->>'name'),0) not between 1 and 80 then return todo_v2.fail('Invalid workspace in backup');end if;
 total_tasks:=total_tasks+jsonb_array_length(d->'tasks');total_projects:=total_projects+jsonb_array_length(d->'projects');
 if item->>'personal'<>'true' or item->>'personal' is null then total_teams:=total_teams+1;end if;
 end loop;
 if total_teams>0 and not todo_v2.rate('team-create:'||a.id::text,5,86400,total_teams) then return todo_v2.fail('Daily team creation limit reached',429);end if;
 if total_tasks>500 or total_projects>50 or total_teams+(select count(*) from todo_v2.memberships m join todo_v2.spaces sp on sp.id=m.space_id where m.account_id=a.id and m.role='owner' and sp.personal_owner is null and sp.archived_at is null)>100 or total_teams+(select count(*) from todo_v2.memberships m join todo_v2.spaces sp on sp.id=m.space_id where m.account_id=a.id and sp.archived_at is null)>501 then return todo_v2.fail('Backup exceeds import or team limits',429);end if;
 if total_tasks>0 and not todo_v2.rate('tasks-new:'||a.id::text,1000,86400,total_tasks) then return todo_v2.fail('Daily task creation limit reached',429);end if;
 if total_projects>0 and not todo_v2.rate('projects-new:'||a.id::text,100,86400,total_projects) then return todo_v2.fail('Daily project creation limit reached',429);end if;
 begin
 for item in select value from jsonb_array_elements(entries) loop
 if item->>'personal'='true' then sid:=todo_v2.personal(a.id);
 else insert into todo_v2.spaces(name,discoverable,creator_account_id) values(left(item->>'name'||' (imported)',80),false,a.id) returning id into sid;update todo_v2.spaces set data=todo_v2.empty_space(left(item->>'name'||' (imported)',80),sid) where id=sid;insert into todo_v2.memberships values(sid,a.id,'owner');end if;
 select * into s from todo_v2.spaces where id=sid for update;
 d:=todo_v2.append_backup(s.data,item->'data',sid,a.display_name);
 if d is null then raise exception 'import rejected' using errcode='P0001';end if;
 update todo_v2.spaces set data=todo_v2.audit(d,a.display_name,'imported backup',sid),revision=revision+1 where id=sid;
 end loop;
 exception when raise_exception then return todo_v2.fail('Import exceeds workspace capacity or is invalid',400);end;
 return jsonb_build_object('importedTasks',total_tasks,'importedProjects',total_projects,'spaces',todo_v2.account_spaces(a.id));
 end if;
 -- All following operations require a membership. Do not grant platform admins a content bypass.
 if op='import' and (p?'projectId' or p?'revision')
    and (jsonb_typeof(p->'spaceId') is distinct from 'string' or coalesce(p->>'spaceId','')='') then
  return todo_v2.fail('Select a destination workspace');
 end if;
 if op in ('team_settings','team_delete','member_ban','member_unban','ban_list') and coalesce(p->>'spaceId','')='' then
  return todo_v2.fail('Select a team first');
 end if;
 if coalesce(p->>'spaceId','')='' then
 select sp.id into sid from todo_v2.memberships m join todo_v2.spaces sp on sp.id=m.space_id where m.account_id=a.id and sp.archived_at is null order by (sp.personal_owner is not null),sp.created_at,sp.id limit 1;
 else select id into sid from todo_v2.spaces where id::text=p->>'spaceId' and archived_at is null;end if;
 if sid is null then return todo_v2.fail('Workspace not found',404);end if;
 if op in ('presence','state','export','invite_list','ban_list') then
  select * into s from todo_v2.spaces where id=sid and archived_at is null for share;
 else
  select * into s from todo_v2.spaces where id=sid and archived_at is null for update;
 end if;
 if s.id is null then return todo_v2.fail('Workspace not found',404);end if;
 select m.role into v_role from todo_v2.memberships m where m.space_id=sid and m.account_id=a.id;
 if v_role is null or (s.personal_owner is not null and s.personal_owner<>a.id) then return todo_v2.fail('Forbidden',403);end if;
 if op='presence' then
 if s.personal_owner is not null or not s.presence_enabled then return jsonb_build_object('active','[]'::jsonb);end if;
 if not todo_v2.rate('presence:'||a.id::text,180,60) then return todo_v2.fail('Too many presence updates',429);end if;
 insert into todo_v2.presence values(sid,a.id,now()) on conflict(space_id,account_id) do update set last_seen=excluded.last_seen;
 delete from todo_v2.presence where space_id=sid and last_seen<now()-interval '2 minutes';
 return jsonb_build_object('active',(select coalesce(jsonb_agg(ac.display_name order by ac.username),'[]') from todo_v2.presence pr join todo_v2.accounts ac on ac.id=pr.account_id where pr.space_id=sid and pr.account_id<>a.id and pr.last_seen>now()-interval '3 seconds' and not ac.disabled));
 end if;
 if op='state' then return todo_v2.state_snapshot(sid,a.id,p->>'knownVersion');end if;
 if op='export' then
 if not todo_v2.rate('export:'||a.id::text,10,3600) then return todo_v2.fail('Export limit reached',429);end if;
 d:=s.data-'avatars';
 if p->>'kind'='project' then
 if not exists(select 1 from jsonb_array_elements(d->'projects') where value->>'id'=p->>'projectId') then return todo_v2.fail('Project not found',404);end if;
 d:=d||jsonb_build_object('projects',(select jsonb_agg(value) from jsonb_array_elements(d->'projects') where value->>'id'=p->>'projectId'),'tasks',(select coalesce(jsonb_agg(value order by ord),'[]') from jsonb_array_elements(d->'tasks') with ordinality x(value,ord) where value->>'project'=p->>'projectId'),'activity','[]'::jsonb);
 end if;
 return jsonb_build_object('format','overspill-todo','version',2,'kind',case when p->>'kind'='project' then 'project' else 'workspace' end,'name',s.name,'data',d);
 end if;
 if op in ('state_put','import') then
 if v_role='viewer' then return todo_v2.fail('Viewer access is read-only',403);end if;
 if not todo_v2.rate('write-user:'||a.id::text,90,60) or not todo_v2.rate('write-space:'||sid::text,300,60) then return todo_v2.fail('Too many changes',429);end if;
 if op='state_put' then
 if p->>'revision' is distinct from s.revision::text then return todo_v2.fail('Workspace changed. Refresh and retry.',409);end if;
 if jsonb_typeof(p->'data') is distinct from 'object' then return todo_v2.fail('Invalid workspace');end if;
 select coalesce(array_agg(ac.display_name),'{}') into member_names from todo_v2.memberships m join todo_v2.accounts ac on ac.id=m.account_id where m.space_id=sid and not ac.disabled;
 d:=todo_v2.sanitize_state((p->'data')-'avatars',s.data,sid,a.display_name,member_names);
 if d is null then return todo_v2.fail('Invalid workspace data or limits exceeded');end if;
 select count(*) into nt from (select value->>'id' as id from jsonb_array_elements(d->'tasks') except select value->>'id' from jsonb_array_elements(s.data->'tasks')) added;
 select count(*) into np from (select value->>'id' as id from jsonb_array_elements(d->'projects') except select value->>'id' from jsonb_array_elements(s.data->'projects')) added;
 if nt>100 or np>20 then return todo_v2.fail('Too many items in one change; use Import',429);end if;
 else
 if p?'projectId' then
  if jsonb_typeof(p->'projectId') is distinct from 'string' or coalesce(p->>'projectId','') collate "C" !~ '^[A-Za-z0-9_-]{1,80}$' then
   return todo_v2.fail('Select a destination project');
  end if;
  if not (p?'revision') then return todo_v2.fail('Refresh the destination before importing',409);end if;
  dest_project:=p->>'projectId';
 end if;
 if p?'revision' and p->>'revision' is distinct from s.revision::text then return todo_v2.fail('Workspace changed. Refresh and retry.',409);end if;
 if dest_project is not null and not exists(
  select from jsonb_array_elements(s.data->'projects') as target_project(item) where target_project.item->>'id'=dest_project
 ) then return todo_v2.fail('Project not found in the destination workspace',404);end if;
 if not todo_v2.rate('import:'||a.id::text,5,3600) then return todo_v2.fail('Import limit reached',429);end if;
 source:=p->'backup';if source->>'format'='overspill-todo' then if source->>'version' is distinct from '2' then return todo_v2.fail('Unsupported backup version');end if;source:=source->'data';end if;
 if not todo_v2.valid_data(source) then return todo_v2.fail('Invalid backup');end if;
 nt:=jsonb_array_length(source->'tasks');np:=jsonb_array_length(source->'projects');
 if nt>500 or np>50 then return todo_v2.fail('Import maximum is 500 tasks and 50 projects',413);end if;
 if dest_project is not null then
  if nt=0 then return todo_v2.fail('No tasks to import into this project');end if;
  np:=0;
 end if;
 d:=todo_v2.append_backup_into(s.data,source,sid,a.display_name,dest_project);
 if d is null then return todo_v2.fail('Import exceeds workspace capacity or is invalid');end if;
 end if;
 if nt>0 and not todo_v2.rate('tasks-new:'||a.id::text,1000,86400,nt) then return todo_v2.fail('Daily task creation limit reached',429);end if;
 if np>0 and not todo_v2.rate('projects-new:'||a.id::text,100,86400,np) then return todo_v2.fail('Daily project creation limit reached',429);end if;
 d:=todo_v2.audit(d,a.display_name,case when op='import' then 'imported backup' else 'updated tasks or projects' end,sid);
 if not todo_v2.valid_data(d) then return todo_v2.fail('Workspace storage limit reached',413);end if;
 update todo_v2.spaces set data=d,revision=revision+1 where id=sid;
 return todo_v2.public_space(sid,a.id)||jsonb_build_object('user',a.display_name,'platformAdmin',a.platform_admin,'spaces',todo_v2.account_spaces(a.id));
 end if;
 if s.personal_owner is not null then return todo_v2.fail('Personal workspaces cannot be shared',403);end if;
 if op='team_leave' then
 if v_role in ('owner','admin') then return todo_v2.fail('Team owners and administrators cannot leave',403);end if;
 delete from todo_v2.memberships where space_id=sid and account_id=a.id;return '{}'::jsonb;
 end if;
 if v_role not in ('owner','admin') then return todo_v2.fail('Team administrator required',403);end if;
 if op='team_delete' then
  if jsonb_typeof(p->'name') is distinct from 'string' or p->>'name' is distinct from s.name then
   return todo_v2.fail('Type the exact team name to delete it');
  end if;
  -- Preserve workspace contents and memberships for operator recovery; ordinary app routes exclude it.
  update todo_v2.spaces set archived_at=now() where id=sid;
  delete from todo_v2.presence where space_id=sid;
  return jsonb_build_object('spaces',todo_v2.account_spaces(a.id));
 end if;
 if op='ban_list' then
  return jsonb_build_object('bans',(select coalesce(jsonb_agg(jsonb_build_object('id',ac.id,'username',ac.display_name,'previousRole',ban.prior_role) order by ac.username),'[]'::jsonb)
   from todo_v2.team_bans ban join todo_v2.accounts ac on ac.id=ban.account_id where ban.space_id=sid));
 end if;
 if op='member_unban' then
  select ban.account_id,ban.prior_role into bid,target_role from todo_v2.team_bans ban where ban.space_id=sid and ban.account_id::text=p->>'accountId';
  if bid is null then return todo_v2.fail('Banned member not found',404);end if;
  if v_role='admin' and target_role='admin' then return todo_v2.fail('An owner must remove this ban',403);end if;
  delete from todo_v2.team_bans where space_id=sid and account_id=bid;
  return '{}'::jsonb;
 end if;
 if op='team_settings' then
 n:=s.name;
 if p?'name' then
  n:=btrim(p->>'name');if jsonb_typeof(p->'name') is distinct from 'string' or length(n) not between 1 and 80 then return todo_v2.fail('Invalid team name');end if;
 end if;
 if p?'discoverable' and coalesce(p->>'discoverable','') not in ('true','false') then return todo_v2.fail('Invalid Discover setting');end if;
 if p?'presence' and coalesce(p->>'presence','') not in ('true','false') then return todo_v2.fail('Invalid presence setting');end if;
 if p?'publicJoinRole' and (jsonb_typeof(p->'publicJoinRole') is distinct from 'string'
    or p->>'publicJoinRole' not in ('viewer','editor')) then return todo_v2.fail('Choose Viewer or Editor',400);end if;
 if p?'avatar' and p->'avatar'<>'null'::jsonb and (jsonb_typeof(p->'avatar')<>'string'
  or not todo_v2.valid_team_avatar(p->>'avatar')) then return todo_v2.fail('Use an optimized WebP image');end if;
 update todo_v2.spaces set name=n,discoverable=coalesce((p->>'discoverable')::boolean,discoverable),
  presence_enabled=coalesce((p->>'presence')::boolean,presence_enabled),
  public_join_role=coalesce(p->>'publicJoinRole',public_join_role),
  team_avatar=case when p?'avatar' then p->>'avatar' else team_avatar end,
  data=case when n is distinct from name then jsonb_set(data,'{workspaces}',jsonb_build_array(jsonb_build_object('id',sid,'name',n))) else data end,
  revision=revision+1 where id=sid returning * into s;
 if p->>'presence'='false' then delete from todo_v2.presence where space_id=sid;end if;
 return jsonb_build_object('teamAvatar',todo_v2.team_avatar(s.name,s.team_avatar),'publicJoinRole',s.public_join_role,'discoverable',s.discoverable);
 end if;
 if op='invite_list' then
  return jsonb_build_object('invites',(select coalesce(jsonb_agg(x),'[]') from (
   select i.id,i.role,i.expires_at,i.max_uses,i.uses,i.revoked,i.created_at,
    case when i.token_ciphertext is not null and i.expires_at>now() and i.uses<i.max_uses
         and (v_role='owner' or i.role<>'admin') then extensions.pgp_sym_decrypt(i.token_ciphertext,
          (select value from todo_v2.config where key='invite_token_encryption_key')) end as token
   from todo_v2.invites i where i.space_id=sid and not i.revoked order by i.created_at desc,i.id limit 100
  ) x));
 end if;
 if op='invite_create' then
 if not todo_v2.rate('invite:'||a.id::text,20,86400) then return todo_v2.fail('Invitation limit reached',429);end if;
 target_role:=p->>'role';if target_role not in ('admin','editor','viewer') or target_role is null or (target_role='admin' and v_role<>'owner') then return todo_v2.fail('Invalid invite role',403);end if;
 if coalesce(p->>'days','') !~ '^[0-9]{1,2}$' or coalesce(p->>'maxUses','') !~ '^[0-9]{1,3}$' then return todo_v2.fail('Invalid invitation limits');end if;
 days:=(p->>'days')::int;use_limit:=(p->>'maxUses')::int;
 if days not between 1 and 30 or use_limit not between 1 and 100 or (select count(*) from todo_v2.invites where space_id=sid and not revoked and expires_at>now() and uses<max_uses)>=50 then return todo_v2.fail('Invitation limit reached',429);end if;
 code:=encode(extensions.gen_random_bytes(24),'hex');
 insert into todo_v2.invites(space_id,token_hash,role,expires_at,max_uses,created_by,token_ciphertext)
  values(sid,todo_v2.sha(code),target_role,now()+make_interval(days=>days),use_limit,a.id,
   extensions.pgp_sym_encrypt(code,(select value from todo_v2.config where key='invite_token_encryption_key'),'cipher-algo=aes256')) returning * into inv;
 return jsonb_build_object('token',code,'id',inv.id,'expiresAt',inv.expires_at);
 end if;
 if op='invite_revoke' then
 update todo_v2.invites set revoked=true,token_ciphertext=null where space_id=sid and id::text=p->>'inviteId' and (v_role='owner' or todo_v2.invites.role<>'admin');
 return '{}'::jsonb;
 end if;
 if op in ('member_role','member_remove','member_ban') then
 select m.account_id,m.role into bid,target_role from todo_v2.memberships m where m.space_id=sid and m.account_id::text=p->>'accountId';
 if bid is null or bid=a.id or target_role='owner' then return todo_v2.fail('Cannot modify this member',403);end if;
 -- Only the original creator while still an owner can change or remove an administrator.
 -- This also forbids non-creator owners from turning an administrator into an untouchable owner.
 if target_role='admin' and (op<>'member_role' or p->>'role' is distinct from 'admin')
    and (v_role<>'owner' or s.creator_account_id is distinct from a.id) then
  return todo_v2.fail('Only the team creator can change or remove an administrator',403);
 end if;
 -- Team mutations share the space row lock. Never remove or demote the last enabled manager.
 if target_role='admin' and (op<>'member_role' or coalesce(p->>'role','') not in ('admin','owner')) and not exists(
  select 1 from todo_v2.memberships m join todo_v2.accounts ac on ac.id=m.account_id
  where m.space_id=sid and m.account_id<>bid and m.role in ('owner','admin') and not ac.disabled
 ) then return todo_v2.fail('The team must keep an active owner or administrator',403);end if;
 if op in ('member_remove','member_ban') then
  if op='member_ban' then
   insert into todo_v2.team_bans(space_id,account_id,prior_role) values(sid,bid,target_role) on conflict do nothing;
  end if;
  delete from todo_v2.memberships where space_id=sid and account_id=bid;
  return '{}'::jsonb;
 end if;
 target_role:=p->>'role';
 if target_role is null or target_role not in ('owner','admin','editor','viewer') or (v_role='admin' and target_role='owner') then return todo_v2.fail('Invalid role',403);end if;
 update todo_v2.memberships set role=target_role where space_id=sid and account_id=bid;return '{}'::jsonb;
 end if;
 return todo_v2.fail('Unknown operation',404);
end$$;
revoke execute on function todo_v2.sanitize_task(jsonb,jsonb,text,text[]) from public,anon,authenticated;
commit;
