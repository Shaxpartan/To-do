-- Existing Todo v2 installs; apply after v2-username-reservations.sql.
-- No existing data is modified by this migration; only import behavior changes.
begin;
do $preflight$
begin
 if (select encode(sha256(convert_to(prosrc,'UTF8')),'hex') from pg_proc
     where oid='todo_v2.dispatch(text,jsonb,text,text)'::regprocedure) is distinct from '82b60efb20adbfda2e61610bb205b7618a51ead3b87fc2deff9642ddf5e8c139' then
  raise exception 'Unexpected Todo v2 dispatch definition; reconcile before applying destination imports';
 end if;
 if (select encode(sha256(convert_to(prosrc,'UTF8')),'hex') from pg_proc
     where oid='todo_v2.append_backup(jsonb,jsonb,uuid,text)'::regprocedure) is distinct from 'fb549fce9734c2daa95693bc4dc05eef1b9aec10c4609da612a38fe00dfef505' then
  raise exception 'Unexpected Todo v2 append_backup definition; reconcile before applying destination imports';
 end if;
end
$preflight$;
create function todo_v2.append_backup_into(dst jsonb,src jsonb,sid uuid,actor text,dest_project text)
returns jsonb language plpgsql set search_path='' as $$
declare p jsonb;t jsonb;c jsonb;pm jsonb:='{}';tm jsonb:='{}';ps jsonb:='[]';ts jsonb:='[]';comments jsonb;pid text;tid text;result jsonb;
begin
 if not todo_v2.valid_data(src) then return null;end if;
 if dest_project is not null and not exists(
  select from jsonb_array_elements(dst->'projects') q where q->>'id'=dest_project
 ) then return null;end if;
 if dest_project is null then
 for p in select value from jsonb_array_elements(src->'projects') loop
 pid:=gen_random_uuid()::text;pm:=pm||jsonb_build_object(p->>'id',pid);
 ps:=ps||jsonb_build_array(p||jsonb_build_object('id',pid,'workspace',sid::text));
 end loop;
 end if;
 for t in select value from jsonb_array_elements(src->'tasks') loop tm:=tm||jsonb_build_object(t->>'id',gen_random_uuid()::text);end loop;
 for t in select value from jsonb_array_elements(src->'tasks') loop
 comments:='[]';
 for c in select value from jsonb_array_elements(coalesce(t->'comments','[]')) loop
 comments:=comments||jsonb_build_array(jsonb_build_object('user',actor,'text',left('[Imported] '||coalesce(c->>'text',''),4000),'time',now()));
 end loop;
 ts:=ts||jsonb_build_array(t||jsonb_build_object('id',tm->>(t->>'id'),'project',coalesce(dest_project,pm->>(t->>'project'),''),'parentId',tm->>(t->>'parentId'),'assignee','','comments',comments,'created',now()));
 end loop;
 result:=dst||jsonb_build_object('projects',dst->'projects'||ps,'tasks',dst->'tasks'||ts);
 if not todo_v2.valid_data(result) then return null;end if;
 return result;
end$$;
revoke execute on function todo_v2.append_backup_into(jsonb,jsonb,uuid,text,text) from public,anon,authenticated;
create or replace function todo_v2.append_backup(dst jsonb,src jsonb,sid uuid,actor text) returns jsonb language sql set search_path='' as $$
 select todo_v2.append_backup_into(dst,src,sid,actor,null)
$$;
do $upgrade$
declare def text;
begin
 def:=pg_get_functiondef('todo_v2.dispatch(text,jsonb,text,text)'::regprocedure);
 if strpos(def,$old$item jsonb;entries jsonb;tmp jsonb;member_names text[];$old$)=0 then raise exception 'Expected import replacement point is missing';end if;
 def:=replace(def,$old$item jsonb;entries jsonb;tmp jsonb;member_names text[];$old$,$new$item jsonb;entries jsonb;tmp jsonb;member_names text[];dest_project text;$new$);
 if strpos(def,$old$ if op='import' and p->'backup'->>'kind'='account' then
 if not todo_v2.rate$old$)=0 then raise exception 'Expected import replacement point is missing';end if;
 def:=replace(def,$old$ if op='import' and p->'backup'->>'kind'='account' then
 if not todo_v2.rate$old$,$new$ if op='import' and p->'backup'->>'kind'='account' then
 if p?'projectId' or p?'revision' then return todo_v2.fail('Restore an account backup separately. It cannot target an existing workspace or project');end if;
 if not todo_v2.rate$new$);
 if strpos(def,$old$ -- All following operations require a membership. Do not grant platform admins a content bypass.
 if op in$old$)=0 then raise exception 'Expected import replacement point is missing';end if;
 def:=replace(def,$old$ -- All following operations require a membership. Do not grant platform admins a content bypass.
 if op in$old$,$new$ -- All following operations require a membership. Do not grant platform admins a content bypass.
 if op='import' and (p?'projectId' or p?'revision')
    and (jsonb_typeof(p->'spaceId') is distinct from 'string' or coalesce(p->>'spaceId','')='') then
  return todo_v2.fail('Select a destination workspace');
 end if;
 if op in$new$);
 if strpos(def,$old$ else
 if not todo_v2.rate('import:'||a.id::text,5,3600) then return todo_v2.fail('Import limit reached',429);end if;
 source:=p->'backup';if source->>'format'='overspill-todo' then if source->>'version' is distinct from '2' then return todo_v2.fail('Unsupported backup version');end if;source:=source->'data';end if;
 if not todo_v2.valid_data(source) then return todo_v2.fail('Invalid backup');end if;
 nt:=jsonb_array_length(source->'tasks');np:=jsonb_array_length(source->'projects');
 if nt>500 or np>50 then return todo_v2.fail('Import maximum is 500 tasks and 50 projects',413);end if;
 d:=todo_v2.append_backup(s.data,source,sid,a.display_name);
 if d is null then return todo_v2.fail('Import exceeds workspace capacity or is invalid');end if;
 end if;$old$)=0 then raise exception 'Expected import replacement point is missing';end if;
 def:=replace(def,$old$ else
 if not todo_v2.rate('import:'||a.id::text,5,3600) then return todo_v2.fail('Import limit reached',429);end if;
 source:=p->'backup';if source->>'format'='overspill-todo' then if source->>'version' is distinct from '2' then return todo_v2.fail('Unsupported backup version');end if;source:=source->'data';end if;
 if not todo_v2.valid_data(source) then return todo_v2.fail('Invalid backup');end if;
 nt:=jsonb_array_length(source->'tasks');np:=jsonb_array_length(source->'projects');
 if nt>500 or np>50 then return todo_v2.fail('Import maximum is 500 tasks and 50 projects',413);end if;
 d:=todo_v2.append_backup(s.data,source,sid,a.display_name);
 if d is null then return todo_v2.fail('Import exceeds workspace capacity or is invalid');end if;
 end if;$old$,$new$ else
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
 end if;$new$);
 execute def;
end
$upgrade$;
commit;
