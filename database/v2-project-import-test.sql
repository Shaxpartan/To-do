-- Rollback-only regression. Run only against an isolated Todo v2 test install.
begin;
do $test$
declare
 ip constant text:=repeat('a',64);
 own_tok constant text:=repeat('b',64);
 edit_tok constant text:=repeat('c',64);
 view_tok constant text:=repeat('d',64);
 unrelated_tok constant text:=repeat('e',64);
 qs constant jsonb:='["one","two","three"]';
 personal_id uuid; team_id uuid; unrelated_id uuid; copied_other uuid;
 own_id uuid; edit_id uuid; view_id uuid; out_id uuid;
 result jsonb; args jsonb; source jsonb; account_backup jsonb; data jsonb; task jsonb; parent_new text; child_new text;
begin
 insert into todo_v2.accounts(username,display_name,recovery) values('import_proj_owner','Import Owner',qs) returning id into own_id;
 insert into todo_v2.accounts(username,display_name,recovery) values('import_proj_editor','Import Editor',qs) returning id into edit_id;
 insert into todo_v2.accounts(username,display_name,recovery) values('import_proj_viewer','Import Viewer',qs) returning id into view_id;
 insert into todo_v2.accounts(username,display_name,recovery,platform_admin) values('import_proj_out','Import Outsider',qs,true) returning id into out_id;
 insert into todo_v2.sessions(token_hash,account_id,expires_at) values
  (todo_v2.sha(own_tok),own_id,now()+interval '1 hour'),(todo_v2.sha(edit_tok),edit_id,now()+interval '1 hour'),
  (todo_v2.sha(view_tok),view_id,now()+interval '1 hour'),(todo_v2.sha(unrelated_tok),out_id,now()+interval '1 hour');
 select todo_v2.personal(own_id) into personal_id;
 select todo_v2.personal(out_id) into unrelated_id;
 result:=todo_v2.dispatch('team_create','{"name":"Editable Team"}',own_tok,ip);
 team_id:=(result->>'spaceId')::uuid;
 insert into todo_v2.memberships values(team_id,edit_id,'editor'),(team_id,view_id,'viewer');
 update todo_v2.spaces set data=jsonb_set(todo_v2.spaces.data,'{projects}','[{"id":"team-p","name":"Team Destination","color":"#111111"}]') where id=team_id;
 update todo_v2.spaces set data=jsonb_set(todo_v2.spaces.data,'{projects}','[{"id":"personal-p","name":"Personal Destination","color":"#111111"}]') where id=personal_id;
 update todo_v2.spaces set data=jsonb_set(todo_v2.spaces.data,'{projects}','[{"id":"unrelated-p","name":"Unrelated Destination","color":"#111111"}]') where id=unrelated_id;
 -- Existing tasks and metadata must be left untouched, even when a source backup reuses the ID.
 update todo_v2.spaces set data=jsonb_set(todo_v2.spaces.data,'{tasks}',
  '[{"id":"parent","title":"Existing team task","project":"team-p","status":"Done","priority":"Low","assignee":"Import Owner"}]') where id=team_id;
 source:='{
  "format":"overspill-todo","version":2,"kind":"workspace","name":"Forged source",
  "data":{"projects":[{"id":"first-p","name":"First","color":"#111111","workspace":"fake-workspace"},
                     {"id":"second-p","name":"Second","color":"#222222"}],
    "tasks":[{"id":"parent","title":"Copied parent","project":"first-p","status":"To do","priority":"Low","assignee":"Import Owner","comments":[{"user":"Impostor","text":"note","time":"fake timestamp"}]},
             {"id":"child","title":"Copied child","project":"first-p","parentId":"parent","status":"To do","priority":"Medium"},
             {"id":"grand","title":"Copied grandchild","project":"first-p","parentId":"child","status":"In progress","priority":"Medium"},
             {"id":"leaf","title":"Separate project task","project":"second-p","status":"Done","priority":"High"},
             {"id":"none","title":"Previously ungrouped","status":"Done","priority":"Low"}],
    "activity":[{"user":"Impostor","message":"forged activity"}]}}';
 args:=jsonb_build_object('backup',source,'spaceId',team_id,'projectId','team-p','revision',0);
 result:=todo_v2.dispatch('import',args,view_tok,ip);
 if result->>'status' is distinct from '403' then raise exception 'Viewer could import: %',result;end if;
 result:=todo_v2.dispatch('import',args,unrelated_tok,ip);
 if result->>'status' is distinct from '403' then raise exception 'Platform admin bypassed team membership: %',result;end if;
 result:=todo_v2.dispatch('import',args||jsonb_build_object('spaceId',unrelated_id,'projectId','unrelated-p'),own_tok,ip);
 if result->>'status' is distinct from '403' then raise exception 'Can import into another account personal destination: %',result;end if;
 result:=todo_v2.dispatch('import',args-'spaceId',own_tok,ip);
 if result->>'status' is distinct from '400' then raise exception 'Project import picked implicit destination: %',result;end if;
 result:=todo_v2.dispatch('import',args-'revision',own_tok,ip);
 if result->>'status' is distinct from '409' then raise exception 'Project import accepted no revision: %',result;end if;
 result:=todo_v2.dispatch('import',args||'{"revision":1}',own_tok,ip);
 if result->>'status' is distinct from '409' then raise exception 'Project import accepted stale revision: %',result;end if;
 result:=todo_v2.dispatch('import',args||'{"projectId":"personal-p"}',own_tok,ip);
 if result->>'status' is distinct from '404' then raise exception 'Project import selected a project from different workspace: %',result;end if;
 result:=todo_v2.dispatch('import',args||'{"projectId":null}',own_tok,ip);
 if result->>'status' is distinct from '400' then raise exception 'Null project caused a workspace import: %',result;end if;
 if (select revision from todo_v2.spaces where id=team_id)<>0 then raise exception 'Rejected import mutated destination';end if;
 result:=todo_v2.dispatch('import',args,edit_tok,ip);
 if result?'error' or result->>'revision' is distinct from '1' or result->>'spaceId' is distinct from team_id::text then raise exception 'Editable Team import failed: %',result;end if;
 data:=result->'data';
 if jsonb_array_length(data->'projects')<>1 or data->'projects'->0->>'name' is distinct from 'Team Destination'
 or jsonb_array_length(data->'tasks')<>6 or exists(select from jsonb_array_elements(data->'tasks') p where p->>'project' is distinct from 'team-p')
 then raise exception 'Project import misfiled tasks, added project or changed metadata: %',data;end if;
 select value into task from jsonb_array_elements(data->'tasks') where value->>'title'='Copied parent';
 parent_new:=task->>'id';
 if parent_new is null or parent_new='parent' or task->>'assignee' is distinct from '' or task->'comments'->0->>'user' is distinct from 'Import Editor'
 or task->'comments'->0->>'text' is distinct from '[Imported] note' or data->'activity'->0->>'user' is distinct from 'Import Editor'
 or data->'tasks'->0->>'assignee' is distinct from 'Import Owner' then raise exception 'Imported ownership leaked or existing task changed: %',data;end if;
 select value into task from jsonb_array_elements(data->'tasks') where value->>'title'='Copied child';
 child_new:=task->>'id';
 if child_new is null or child_new='child' or task->>'parentId' is distinct from parent_new then raise exception 'Child disconnected';end if;
 select value into task from jsonb_array_elements(data->'tasks') where value->>'title'='Copied grandchild';
 if task->>'parentId' is distinct from child_new then raise exception 'Grandchild disconnected';end if;
 result:=todo_v2.dispatch('import',args,edit_tok,ip);
 if result->>'status' is distinct from '409' then raise exception 'Same stale selection duplicated import';end if;
 result:=todo_v2.dispatch('import',jsonb_build_object('backup',source,'spaceId',personal_id,'revision',0),own_tok,ip);
 if result?'error' or jsonb_array_length(result->'data'->'projects')<>3 then raise exception 'Full workspace import failed to preserve grouping: %',result;end if;
 select value->>'project' into parent_new from jsonb_array_elements(result->'data'->'tasks') where value->>'title'='Copied parent';
 select value->>'project' into child_new from jsonb_array_elements(result->'data'->'tasks') where value->>'title'='Separate project task';
 if parent_new=child_new or parent_new is null or child_new is null or parent_new in ('personal-p','first-p') then raise exception 'Workspace grouping not preserved';end if;
 result:=todo_v2.dispatch('import',jsonb_build_object('backup',source,'spaceId',personal_id,'projectId','personal-p','revision',1),own_tok,ip);
 if result?'error' or result->>'revision' is distinct from '2' or jsonb_array_length(result->'data'->'projects')<>3 then
  raise exception 'Explicit personal project import failed: %',result;
 end if;
 account_backup:=jsonb_build_object('format','overspill-todo','version',2,'kind','account','spaces',
  jsonb_build_array(jsonb_build_object('name','Restored Backup','personal',false,'data',source->'data')));
 result:=todo_v2.dispatch('import',args||jsonb_build_object('backup',account_backup),own_tok,ip);
 if result->>'status' is distinct from '400' then raise exception 'Account restore ignored explicit project selection: %',result;end if;
 -- A legacy caller still sends spaceId for account restore. It is ignored; membership and roles are never copied.
 result:=todo_v2.dispatch('import',jsonb_build_object('backup',account_backup,'spaceId',team_id),own_tok,ip);
 if result?'error' or result->>'importedProjects' is distinct from '2' then raise exception 'Legacy account restore damaged: %',result;end if;
 select id into copied_other from todo_v2.spaces where name='Restored Backup (imported)' and creator_account_id=own_id;
 if copied_other is null or (select count(*) from todo_v2.memberships where space_id=copied_other)<>1
 or (select revision from todo_v2.spaces where id=team_id)<>1 then raise exception 'Account restore overwrote requested Team or shared roles';end if;
end
$test$;
rollback;
