-- Overspill Todo v2: isolated storage. Requires PostgreSQL pgcrypto in extensions.
-- Run once in a new installation; existing installations use an explicit migration.
begin;
create schema if not exists todo_v2;
revoke all on schema todo_v2 from public,anon,authenticated;
create table if not exists todo_v2.username_blocklist (
 term text primary key check(term collate "C" ~ '^[a-z0-9]{3,15}$')
);
alter table todo_v2.username_blocklist enable row level security;
revoke all on todo_v2.username_blocklist from public,anon,authenticated;
-- Trim only at the edges, preserving the user's casing and internal spaces.
create function todo_v2.trim_username(t text) returns text
language sql immutable strict set search_path='' as $$
 select btrim(t,E' \t\n\r\f\x0b')
$$;
create function todo_v2.valid_new_username(t text) returns boolean
language sql immutable set search_path='' as $$
 select coalesce(length(t)<=15 and t collate "C" ~ '^[A-Za-z0-9]+( +[A-Za-z0-9]+)*$'
   and length(regexp_replace(t collate "C",'[^A-Za-z]','','g'))>=3,false)
$$;
create table todo_v2.accounts (
 id uuid primary key default gen_random_uuid(), username text not null unique check(username ~ '^[a-z0-9_][a-z0-9_-]{2,31}$' or (username=lower(username collate "C") and todo_v2.valid_new_username(username))),
 display_name text not null, password_hash text, activation_hash text, activation_until timestamptz,
 recovery jsonb not null default '[]', recovery_hash text, avatar text, platform_admin boolean not null default false,
 disabled boolean not null default false, created_at timestamptz not null default now()
);
create table todo_v2.spaces (
 id uuid primary key default gen_random_uuid(), name text not null check(length(name) between 1 and 80),
 personal_owner uuid unique references todo_v2.accounts(id), discoverable boolean not null default false,
 revision bigint not null default 0, data jsonb not null default '{"tasks":[],"projects":[],"activity":[],"workspaces":[]}',
 created_at timestamptz not null default now()
);
create table todo_v2.memberships(space_id uuid references todo_v2.spaces(id) on delete cascade,account_id uuid references todo_v2.accounts(id) on delete cascade,role text not null check(role in ('owner','admin','editor','viewer')),primary key(space_id,account_id));
create index todo_v2_memberships_account on todo_v2.memberships(account_id);
create table todo_v2.sessions(token_hash text primary key,account_id uuid not null references todo_v2.accounts(id) on delete cascade,expires_at timestamptz not null);
create index todo_v2_sessions_account on todo_v2.sessions(account_id);
create table todo_v2.invites(id uuid primary key default gen_random_uuid(),space_id uuid not null references todo_v2.spaces(id) on delete cascade,token_hash text not null unique,role text not null check(role in ('admin','editor','viewer')),expires_at timestamptz not null,max_uses int not null check(max_uses between 1 and 100),uses int not null default 0,revoked boolean not null default false,created_by uuid not null references todo_v2.accounts(id),created_at timestamptz not null default now());
create index todo_v2_invites_space on todo_v2.invites(space_id);
create table todo_v2.rate_limits(key text primary key,window_start timestamptz not null,hits int not null);
create table todo_v2.config(key text primary key,value text not null);
revoke all on all tables in schema todo_v2 from public,anon,authenticated;
do $$declare n text;begin foreach n in array array['accounts','spaces','memberships','sessions','invites','rate_limits','config'] loop execute format('alter table todo_v2.%I enable row level security',n);end loop;end$$;
create function todo_v2.fail(msg text,status int default 400) returns jsonb language sql immutable set search_path='' as $$select jsonb_build_object('error',msg,'status',status)$$;
create function todo_v2.sha(t text) returns text language sql immutable strict set search_path='' as $$select encode(sha256(convert_to(t,'UTF8')),'hex')$$;
create function todo_v2.valid_password(t text) returns boolean language sql immutable set search_path='' as $$select coalesce(length(t) between 8 and 128,false)$$;
create function todo_v2.hash_password(t text) returns text language sql volatile strict set search_path='' as $$select extensions.crypt(todo_v2.sha(t),extensions.gen_salt('bf',12))$$;
create function todo_v2.check_password(t text,h text) returns boolean language sql stable set search_path='' as $$select coalesce(length(t)<=128 and extensions.crypt(todo_v2.sha(t),h)=h,false)$$;
create function todo_v2.rate(k text,lim int,seconds int,weight int default 1) returns boolean language plpgsql set search_path='' as $$
declare n int;
begin
 if weight<1 or weight>lim then return false;end if;
 insert into todo_v2.rate_limits(key,window_start,hits) values(k,clock_timestamp(),weight)
 on conflict(key) do update set hits=case when todo_v2.rate_limits.window_start+make_interval(secs=>seconds)<=clock_timestamp() then weight else least(todo_v2.rate_limits.hits+weight,lim+1) end,
 window_start=case when todo_v2.rate_limits.window_start+make_interval(secs=>seconds)<=clock_timestamp() then clock_timestamp() else todo_v2.rate_limits.window_start end returning hits into n;
 return n<=lim;
end$$;
create function todo_v2.empty_space(n text,i uuid) returns jsonb language sql immutable set search_path='' as $$select jsonb_build_object('workspaces',jsonb_build_array(jsonb_build_object('id',i,'name',n)),'projects','[]'::jsonb,'tasks','[]'::jsonb,'activity','[]'::jsonb)$$;
create function todo_v2.personal(a uuid) returns uuid language plpgsql set search_path='' as $$
declare sid uuid;
begin
 insert into todo_v2.spaces(name,personal_owner) values('Personal',a) on conflict(personal_owner) do nothing returning id into sid;
 if sid is not null then update todo_v2.spaces set data=todo_v2.empty_space('Personal',sid) where id=sid;end if;
 select id into sid from todo_v2.spaces where personal_owner=a;
 insert into todo_v2.memberships values(sid,a,'owner') on conflict do nothing;
 return sid;
end$$;
create function todo_v2.setup_questions(questions jsonb) returns jsonb language plpgsql set search_path='' as $$
declare item jsonb; result jsonb:='[]'; q text; ans text; seen text[]:='{}'; answers text[]:='{}';
begin
 if jsonb_typeof(questions) is distinct from 'array' then return null;end if;
 if jsonb_array_length(questions) not between 3 and 5 then return null;end if;
 for item in select value from jsonb_array_elements(questions) loop
 q:=btrim(item->>'question');ans:=lower(normalize(btrim(item->>'answer'),NFKC));
 if q is null or ans is null or length(q) not between 5 and 160 or length(ans) not between 4 and 128 or lower(q)=any(seen) or ans=any(answers) then return null;end if;
 seen:=array_append(seen,lower(q));answers:=array_append(answers,ans);
 result:=result||jsonb_build_array(jsonb_build_object('question',q,'hash',todo_v2.hash_password(ans)));
 end loop;return result;
end$$;
create function todo_v2.check_questions(questions jsonb,answers jsonb) returns boolean language plpgsql set search_path='' as $$
declare i int;ok boolean:=true;a text;
begin
 if jsonb_typeof(answers) is distinct from 'array' or jsonb_array_length(questions)<3 then return false;end if;
 if jsonb_array_length(answers)<>jsonb_array_length(questions) then return false;end if;
 for i in 0..jsonb_array_length(questions)-1 loop
 a:=lower(normalize(btrim(answers->>i),NFKC));
 if not todo_v2.check_password(a,questions->i->>'hash') then ok:=false;end if;
 end loop;return ok;
end$$;
-- Bound stored text and references. Reject malformed task trees and duplicate IDs.
create function todo_v2.valid_data(d jsonb) returns boolean language plpgsql set search_path='' as $$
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
revoke execute on all functions in schema todo_v2 from public,anon,authenticated;
commit;
