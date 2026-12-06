-- Existing Todo v2 installs; requires the 8-character password and team moderation releases.
-- Fresh installs use v2-schema.sql and v2-api.sql. No account rows are rewritten.
begin;
do $preflight$
declare
 r record;
 prior_check text;
begin
 for r in select * from (values
  ('todo_v2.auth(text,jsonb,text,text)'::regprocedure,'49056480ea1ee11ec9bdd10a7a10de89e8e8c824c7af33ef9de295bb77049915'),
  ('todo_v2.dispatch(text,jsonb,text,text)'::regprocedure,'b6d02657fb9dfdd05e19b4bdff99895012931c8a61f0a020256c97924eb81584')
 ) f(id,source_hash) loop
  if (select encode(sha256(convert_to(prosrc,'UTF8')),'hex') from pg_proc where oid=r.id) is distinct from r.source_hash then
   raise exception 'Unexpected Todo v2 function %; reconcile before applying username policy',r.id;
  end if;
 end loop;
 if todo_v2.valid_password(repeat('x',8)) is distinct from true or todo_v2.valid_password(repeat('x',7)) is distinct from false
 or todo_v2.valid_password(repeat('x',129)) is distinct from false then
  raise exception 'Expected Todo v2 8–128 character password policy';
 end if;
 select pg_get_expr(conbin,conrelid) into prior_check from pg_constraint
  where conrelid='todo_v2.accounts'::regclass and conname='accounts_username_check' and contype='c' and convalidated;
 if prior_check is distinct from $check$(username ~ '^[a-z0-9_][a-z0-9_-]{2,31}$'::text)$check$ then
  raise exception 'Unexpected Todo v2 account username constraint; reconcile before applying username policy';
 end if;
end
$preflight$;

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
revoke execute on function todo_v2.trim_username(text),todo_v2.valid_new_username(text) from public,anon,authenticated;
alter table todo_v2.accounts
 drop constraint accounts_username_check,
 add constraint accounts_username_check check(username ~ '^[a-z0-9_][a-z0-9_-]{2,31}$' or (username=lower(username collate "C") and todo_v2.valid_new_username(username)));

do $upgrade$
declare
 f regprocedure;
 definition text;
 before_text text;
 after_text text;
begin
 foreach f in array array['todo_v2.auth(text,jsonb,text,text)'::regprocedure,'todo_v2.dispatch(text,jsonb,text,text)'::regprocedure] loop
  if f='todo_v2.auth(text,jsonb,text,text)'::regprocedure then
   before_text := $old$ if n is null or n !~ '^[a-z0-9_][a-z0-9_-]{2,31}$' or coalesce(length(pw),0)>128 then return todo_v2.fail('Invalid username or credentials');end if;$old$;
   after_text := $new$ if op='register' and (jsonb_typeof(p->'username') is distinct from 'string' or not todo_v2.valid_new_username(todo_v2.trim_username(p->>'username'))) then
  return todo_v2.fail('Username must have at least 3 letters and use only letters, numbers, and spaces (15 characters max)');
 end if;
 if n is null or (n !~ '^[a-z0-9_][a-z0-9_-]{2,31}$' and not todo_v2.valid_new_username(n)) or coalesce(length(pw),0)>128 then return todo_v2.fail('Invalid username or credentials');end if;$new$;
  else
   before_text := $old$ if n is null or n !~ '^[a-z0-9_][a-z0-9_-]{2,31}$' or (coalesce(pw,'')<>'' and not todo_v2.valid_password(pw)) then return todo_v2.fail('Invalid username or password');end if;$old$;
   after_text := $new$ if jsonb_typeof(p->'username') is distinct from 'string' or not todo_v2.valid_new_username(todo_v2.trim_username(p->>'username')) then
  return todo_v2.fail('Username must have at least 3 letters and use only letters, numbers, and spaces (15 characters max)');
 end if;
 if coalesce(pw,'')<>'' and not todo_v2.valid_password(pw) then return todo_v2.fail('Invalid username or password');end if;$new$;
  end if;
  definition := pg_get_functiondef(f);
  if strpos(definition,before_text)=0 or strpos(definition,$trim$btrim(p->>'username')$trim$)=0 then
   raise exception 'Todo v2 function % does not contain expected replacement points',f;
  end if;
  execute replace(replace(definition,$trim$btrim(p->>'username')$trim$,$trim$todo_v2.trim_username(p->>'username')$trim$),before_text,after_text);
 end loop;
end
$upgrade$;
commit;
