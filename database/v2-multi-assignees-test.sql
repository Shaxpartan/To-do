begin;
do $test$
declare sid uuid:=gen_random_uuid(); old jsonb; fresh jsonb; changed jsonb; checked jsonb; task jsonb; imported jsonb;
begin
 old:=jsonb_build_object('workspaces','[]'::jsonb,'projects','[]'::jsonb,'activity','[]'::jsonb,'tasks',jsonb_build_array(jsonb_build_object('id','t1','title','Example','project','','assignee','alex','status','To do','priority','Medium','due','','checklist','[]'::jsonb,'comments','[]'::jsonb)));
 fresh:=jsonb_set(old,'{tasks,0}',(old->'tasks'->0)||'{"assignees":["alex","sam","sam","outsider"]}'::jsonb);
 if not todo_v2.valid_data(fresh) then raise exception 'valid multi-assignee task rejected';end if;
 if todo_v2.valid_data(jsonb_set(fresh,'{tasks,0,assignees}','"alex"'::jsonb)) or todo_v2.valid_data(jsonb_set(fresh,'{tasks,0,assignees}','[1]'::jsonb)) then raise exception 'invalid assignment accepted';end if;
 checked:=todo_v2.sanitize_state(fresh,jsonb_set(old,'{tasks}','[]'::jsonb),sid,'alex',array['alex','sam']);
 if checked#>'{tasks,0,assignees}' is distinct from '["alex","sam"]'::jsonb or checked#>>'{tasks,0,assignee}' is distinct from 'alex' then raise exception 'new task loses assignments';end if;
 checked:=todo_v2.sanitize_state(fresh,old,sid,'alex',array['alex','sam']);
 if checked#>'{tasks,0,assignees}' is distinct from '["alex","sam"]'::jsonb or checked#>>'{tasks,0,assignee}' is distinct from 'alex' then raise exception 'membership filtering or deduplication failed';end if;
 changed:=jsonb_set(checked,'{tasks,0}',(checked->'tasks'->0)-'assignees'||'{"title":"Renamed"}'::jsonb);
 if todo_v2.sanitize_state(changed,checked,sid,'alex',array['alex','sam'])#>'{tasks,0,assignees}' is distinct from '["alex","sam"]'::jsonb then raise exception 'legacy client lost assignments';end if;
 changed:=jsonb_set(checked,'{tasks,0}',(checked->'tasks'->0)||'{"assignee":"sam"}'::jsonb);
 if todo_v2.sanitize_state(changed,checked,sid,'alex',array['alex','sam'])#>'{tasks,0,assignees}' is distinct from '["sam"]'::jsonb then raise exception 'legacy client cannot change assignment';end if;
 changed:=jsonb_set(checked,'{tasks,0}',(checked->'tasks'->0)||'{"assignee":"","assignees":[]}'::jsonb);
 if todo_v2.sanitize_state(changed,checked,sid,'alex',array['alex','sam'])#>'{tasks,0,assignees}' is distinct from '[]'::jsonb then raise exception 'cannot unassign all';end if;
 imported:=todo_v2.append_backup_into(jsonb_set(old,'{tasks}','[]'::jsonb),checked,sid,'alex',null);
 if imported is null or imported#>>'{tasks,0,assignee}' is distinct from '' or (imported->'tasks'->0)?'assignees' then raise exception 'import retains foreign assignments';end if;
end $test$;
rollback;
