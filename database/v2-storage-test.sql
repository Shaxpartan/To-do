-- Run as database owner in an isolated transaction; leaves no test accounts or quota records.
begin;
do $$declare q jsonb; a uuid; sid uuid; d jsonb;begin
 if todo_v2.rate('test:quota',2,60) is not true or todo_v2.rate('test:quota',2,60) is not true or todo_v2.rate('test:quota',2,60) is not false then raise exception 'rate limit failed';end if;
 if not todo_v2.check_password('an-example-long-password',todo_v2.hash_password('an-example-long-password')) then raise exception 'password hashing failed';end if;
 q:=todo_v2.setup_questions('[{"question":"Custom question one","answer":"First secret"},{"question":"Custom question two","answer":"Second secret"},{"question":"Custom question three","answer":"Third secret"}]');
 if q is null or not todo_v2.check_questions(q,'[" FIRST SECRET ","SECOND SECRET","third secret"]') or todo_v2.check_questions(q,'["wrong","second secret","third secret"]') then raise exception 'recovery normalization failed';end if;
 if todo_v2.setup_questions('[{"question":"Custom question one","answer":"same answer"},{"question":"Custom question two","answer":"same answer"},{"question":"Custom question three","answer":"third secret"}]') is not null then raise exception 'duplicate recovery answer accepted';end if;
 insert into todo_v2.accounts(username,display_name) values('test_isolated_v2','Test') returning id into a;
 sid:=todo_v2.personal(a);if sid is distinct from todo_v2.personal(a) then raise exception 'personal space not unique';end if;
 d:=todo_v2.empty_space('Personal',sid);
 if not todo_v2.valid_data(d) then raise exception 'empty space invalid';end if;
 d:=jsonb_set(d,'{tasks}','[{"id":"x","title":"loop","status":"To do","priority":"Medium","parentId":"x"}]');
 if todo_v2.valid_data(d) then raise exception 'cyclic task accepted';end if;
 if has_table_privilege('anon','todo_v2.accounts','select') or has_function_privilege('anon','todo_v2.hash_password(text)','execute') then raise exception 'private records exposed';end if;
end$$;
rollback;
