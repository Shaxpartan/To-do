-- Rollback-only integration tests. Run against an isolated database with v2 installed.
begin;
do $tests$
declare
 ip text:=repeat('a',64);
 admin_token text:=repeat('b',64);
 member_token text:=repeat('c',64);
 legacy_login_token text:=repeat('d',64);
 aid uuid;
 r jsonb;
 qs jsonb:='[{"question":"First question","answer":"first answer"},{"question":"Second question","answer":"second answer"},{"question":"Third question","answer":"third answer"}]';
 fixture jsonb;
 u text;
begin
 insert into todo_v2.accounts(username,display_name,platform_admin,recovery) values('test_legacy-platform-admin','Test Platform Admin',true,todo_v2.setup_questions(qs)) returning id into aid;
 insert into todo_v2.sessions(token_hash,account_id,expires_at) values(todo_v2.sha(admin_token),aid,now()+interval '1 hour');
 insert into todo_v2.accounts(username,display_name,password_hash,recovery,recovery_hash) values
 ('test_legacy-recovery-name','Legacy Recovery Name',todo_v2.hash_password('abcd1234'),todo_v2.setup_questions(qs),todo_v2.sha('legacy-recovery-code'));
 insert into todo_v2.accounts(username,display_name,activation_hash,activation_until) values
 ('test_legacy-activation','Legacy Activation',todo_v2.sha('legacy-activation-code'),now()+interval '1 hour');
 fixture:=jsonb_build_object('password','abcd1234','questions',qs);
 foreach u in array array['12ab3','abc_foo','abc-foo','Abcdefghij 12345','Abc'||chr(9)||'123','Kab 123','Äbc 123'] loop
  r:=todo_v2.dispatch('register',fixture||jsonb_build_object('username',u),member_token,ip);
  if r->>'error' not like 'Username must have%' or r->>'error' is null then raise exception 'Bad registration policy %: %',u,r;end if;
  r:=todo_v2.dispatch('admin_create',fixture||jsonb_build_object('username',u),admin_token,ip);
  if r->>'error' not like 'Username must have%' or r->>'error' is null then raise exception 'Bad admin policy %: %',u,r;end if;
 end loop;
 r:=todo_v2.dispatch('register',fixture||jsonb_build_object('username',E' \tAbcdefghij 1234\n '),member_token,ip);
 if r->>'user' is distinct from 'Abcdefghij 1234' or not exists(select from todo_v2.accounts where username='abcdefghij 1234' and display_name='Abcdefghij 1234')
 then raise exception 'New case/trim/length: %',r;end if;
 r:=todo_v2.dispatch('register',fixture||jsonb_build_object('username','AbcdefGHIJ 1234'),repeat('e',64),ip);
 if r->>'status' is distinct from '409' then raise exception 'Case-insensitive duplicate: %',r;end if;
 r:=todo_v2.dispatch('login',fixture||jsonb_build_object('username',' ABCDEFGHIJ 1234 '),repeat('e',64),ip);
 if r->>'user' is distinct from 'Abcdefghij 1234' then raise exception 'New login: %',r;end if;
 r:=todo_v2.dispatch('admin_create','{"username":"  1Ab  c2 "}',admin_token,ip);
 if r->>'username' is distinct from '1Ab  c2' or not exists(select from todo_v2.accounts where username='1ab  c2') then raise exception 'New admin activation: %',r;end if;
 r:=todo_v2.dispatch('activate',fixture||jsonb_build_object('username','1AB  C2','activation',r->>'activation'),repeat('f',64),ip);
 if r->>'user' is distinct from '1Ab  c2' then raise exception 'Activate allowed new name: %',r;end if;
 r:=todo_v2.dispatch('login',fixture||jsonb_build_object('username',' TEST_LEGACY-RECOVERY-NAME '),legacy_login_token,ip);
 if r->>'user' is distinct from 'Legacy Recovery Name' then raise exception 'Legacy login: %',r;end if;
 r:=todo_v2.dispatch('recover_questions','{"username":"test_legacy-recovery-name","code":"legacy-recovery-code"}',null,ip);
 if jsonb_array_length(r->'questions') is distinct from 3 then raise exception 'Legacy recovery questions: %',r;end if;
 r:=todo_v2.dispatch('recover_reset','{"username":"test_legacy-recovery-name","code":"legacy-recovery-code","answers":["first answer","second answer","third answer"],"password":"wxyz1234"}',null,ip);
 if not (r?'recoveryCode') then raise exception 'Legacy recovery reset: %',r;end if;
 r:=todo_v2.dispatch('login','{"username":"test_legacy-recovery-name","password":"wxyz1234"}',legacy_login_token,ip);
 if r->>'user' is distinct from 'Legacy Recovery Name' then raise exception 'Legacy login after reset: %',r;end if;
 r:=todo_v2.dispatch('activate',fixture||jsonb_build_object('username','test_legacy-activation','activation','legacy-activation-code'),repeat('1',64),ip);
 if r->>'user' is distinct from 'Legacy Activation' then raise exception 'Legacy activate: %',r;end if;
 begin
  insert into todo_v2.accounts(username,display_name) values('AbC Test','AbC Test');
  raise exception 'Uppercase normalized key not blocked';
 exception when check_violation then null;
 end;
end
$tests$;
rollback;
