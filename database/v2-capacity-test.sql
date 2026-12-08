begin;
do $test$
declare d jsonb; s jsonb; base jsonb; sid uuid:=gen_random_uuid();t0 timestamptz:=clock_timestamp();
begin
 select jsonb_build_object('workspaces','[]'::jsonb,'projects',(select jsonb_agg(jsonb_build_object('id','p'||i,'name','Project '||i,'color','#555555')) from generate_series(1,1000) i),'activity','[]'::jsonb,'tasks',(select jsonb_agg(jsonb_build_object('id','t'||i,'title','Task '||i,'project','p'||(1+(i-1)%1000),'assignee','','status','To do','priority','Medium','due','','comments','[]'::jsonb,'checklist','[]'::jsonb) order by i) from generate_series(1,50000) i)) into d;
 if not todo_v2.valid_data(d) then raise exception '50k tasks/1k projects rejected';end if;
 if todo_v2.valid_data(jsonb_set(d,'{tasks}',(d->'tasks')||jsonb_build_array(d->'tasks'->0))) then raise exception '50001 tasks accepted';end if;
 if todo_v2.valid_data(jsonb_set(d,'{projects}',(d->'projects')||jsonb_build_array(d->'projects'->0))) then raise exception '1001 projects accepted';end if;
 base:=jsonb_set(jsonb_set(d,'{tasks}','[]'::jsonb),'{projects}','[]'::jsonb);
 s:=todo_v2.sanitize_state(d,base,sid,'Alex',array['Alex']);
 if s is null or jsonb_array_length(s->'tasks')<>50000 then raise exception 'Large workspace sanitization failed';end if;
 if todo_v2.valid_data(jsonb_set(d,'{tasks,1,id}','"t1"'::jsonb)) then raise exception 'Duplicate task ID accepted';end if;
 if todo_v2.valid_data(jsonb_set(d,'{tasks,0,parentId}','"t1"'::jsonb)) then raise exception 'Self cycle accepted';end if;
end $test$;
rollback;
