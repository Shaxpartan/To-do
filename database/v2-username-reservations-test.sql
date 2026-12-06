-- Run against a scratch database. No durable fixture rows.
begin;
do $test$
declare
 u text;
 a uuid;
 r jsonb;
 qa jsonb:='[{"question":"First question","answer":"first answer"},{"question":"Second question","answer":"second answer"},{"question":"Third question","answer":"third answer"}]';
 fixture jsonb:=jsonb_build_object('password','sample-pass-123', 'questions',qa);
 token text:=repeat('b',64);
begin
 insert into todo_v2.accounts(username,display_name,platform_admin,password_hash,recovery)
  values ('fixture-reservation-admin','Fixture admin',true,todo_v2.hash_password('sample-pass-123'),todo_v2.setup_questions(qa)) returning id into a;
 insert into todo_v2.sessions(token_hash,account_id,expires_at) values(todo_v2.sha(token),a,now()+interval '1 hour');
 insert into todo_v2.config(key,value) values('reserved_username:case record',a::text);
 foreach u in array array['Case Record','cASE rECORD','  Case   Record  '] loop
  r:=todo_v2.dispatch('register',fixture||jsonb_build_object('username',u),repeat('c',64),repeat('a',64));
  if r->>'status' is distinct from '409' or r->>'error' is distinct from 'Username unavailable' then raise exception 'Reserved signup accepted: %',r;end if;
  r:=todo_v2.dispatch('admin_create',jsonb_build_object('username',u),token,repeat('a',64));
  if r->>'status' is distinct from '409' or r->>'error' is distinct from 'Username unavailable' then raise exception 'Reserved admin creation accepted: %',r;end if;
 end loop;
 r:=todo_v2.dispatch('register',fixture||jsonb_build_object('username','Other Account'),repeat('c',64),repeat('a',64));
 if r->>'user' is distinct from 'Other Account' then raise exception 'An unrelated signup was blocked: %',r;end if;
 r:=todo_v2.dispatch('login',fixture||jsonb_build_object('username','fixture-reservation-admin'),repeat('d',64),repeat('a',64));
 if r->>'user' is distinct from 'Fixture admin' then raise exception 'Existing login changed: %',r;end if;
 if exists(select 1 from todo_v2.accounts where regexp_replace(username,' +',' ','g')='case record') then raise exception 'Reserved account row created';end if;
end $test$;
rollback;
