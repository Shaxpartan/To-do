begin;
do $test$
declare sid uuid:=gen_random_uuid(); d jsonb;
begin
 if not todo_v2.valid_new_username('Alice 123') or todo_v2.valid_new_username('বাংলা') or todo_v2.valid_new_username('Аlice') or todo_v2.valid_new_username('中文abc') then raise exception 'ASCII policy mismatch';end if;
 if not todo_v2.username_reserved('fuck') or not todo_v2.username_reserved('F U C K') or not todo_v2.username_reserved('fuck123') or not todo_v2.username_reserved('sh1t') or not todo_v2.username_reserved('chutiya') or not todo_v2.username_reserved('haramjada') then raise exception 'Known blocked username or variant accepted';end if;
 if todo_v2.username_reserved('Zelvoria 827') then raise exception 'Neutral username rejected';end if;
 if (select count(*) from todo_v2.username_blocklist)<25000 then raise exception 'Incomplete blocklist';end if;
 d:=todo_v2.empty_space('বাংলা',sid);
 d:=jsonb_set(d,'{tasks}',jsonb_build_array(jsonb_build_object('id','t1','title','বাংলা 中文 العربية','description','日本語 हिन्दी','project','','assignee','','status','To do','priority','Medium','due','','checklist','[]'::jsonb,'comments',jsonb_build_array(jsonb_build_object('user','Alex','text','বাংলা comment 中文','time','2026-12-08')))));
 if not todo_v2.valid_data(d) then raise exception 'Multilingual task content rejected';end if;
 if has_table_privilege('anon','todo_v2.username_blocklist','select') or has_function_privilege('anon','todo_v2.username_reserved(text)','execute') then raise exception 'Blocklist exposed';end if;
end $test$;
rollback;
