-- Backward-compatible multi-assignee support. No existing workspace rewrite.
begin;
create or replace function todo_v2.valid_data(d jsonb) returns boolean language plpgsql set search_path='' as $$
declare t jsonb;p jsonb;c jsonb;parent jsonb;ids text[]:='{}';pids text[]:='{}';visited text[];depth int;tid text;
begin
 if jsonb_typeof(d) is distinct from 'object' or octet_length(d::text)>1000000 then return false;end if;
 if jsonb_typeof(d->'tasks') is distinct from 'array' or jsonb_typeof(d->'projects') is distinct from 'array' or jsonb_typeof(d->'activity') is distinct from 'array' then return false;end if;
 if jsonb_array_length(d->'tasks')>3000 or jsonb_array_length(d->'projects')>200 or jsonb_array_length(d->'activity')>300 then return false;end if;
 for p in select value from jsonb_array_elements(d->'projects') loop
 if jsonb_typeof(p)<>'object' or coalesce(p->>'id','') !~ '^[A-Za-z0-9_-]{1,80}$' or p->>'id'=any(pids) or coalesce(length(p->>'name'),0) not between 1 and 80 or coalesce(length(p->>'description'),0)>2000 or coalesce(p->>'color','') !~ '^#[0-9A-Fa-f]{6}$' then return false;end if;
 if p- array['id','name','description','color','workspace']<>'{}' then return false;end if;
 pids:=array_append(pids,p->>'id');
 end loop;
 for t in select value from jsonb_array_elements(d->'tasks') loop
 if jsonb_typeof(t)<>'object' or coalesce(t->>'id','') !~ '^[A-Za-z0-9_-]{1,80}$' or t->>'id'=any(ids) or coalesce(length(t->>'title'),0) not between 1 and 160 or coalesce(length(t->>'description'),0)>10000 or coalesce(length(t->>'labels'),0)>500 or coalesce(length(t->>'assignee'),0)>32 or coalesce(t->>'status','') not in ('To do','In progress','Done') or coalesce(t->>'priority','') not in ('Low','Medium','High') or coalesce(t->>'due','') !~ '^([0-9]{4}-[0-9]{2}-[0-9]{2})?$' then return false;end if;
 if t-array['id','title','parentId','description','project','assignee','assignees','status','priority','due','labels','checklist','comments','created']<>'{}' then return false;end if;
 if t?'assignees' then
  if jsonb_typeof(t->'assignees') is distinct from 'array' then return false;end if;
  if jsonb_array_length(t->'assignees')>100 then return false;end if;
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
 ids:=array_append(ids,t->>'id');
 end loop;
 for t in select value from jsonb_array_elements(d->'tasks') where value->>'parentId' is not null loop
 visited:=array[t->>'id'];tid:=t->>'parentId';depth:=0;
 while tid is not null loop
 depth:=depth+1;if depth>12 or tid=any(visited) or not tid=any(ids) then return false;end if;
 select value into parent from jsonb_array_elements(d->'tasks') where value->>'id'=tid;
 if coalesce(parent->>'project','')<>coalesce(t->>'project','') then return false;end if;
 visited:=array_append(visited,tid);tid:=parent->>'parentId';
 end loop;end loop;
 return true;
exception when others then return false;
end$$;
create or replace function todo_v2.sanitize_state(d jsonb,old jsonb,sid uuid,actor text,member_names text[]) returns jsonb language plpgsql set search_path='' as $$
declare t jsonb;p jsonb;c jsonb;before jsonb;old_comments jsonb;new_comments jsonb;out_tasks jsonb:='[]';out_projects jsonb:='[]';i int;result jsonb;assigned jsonb;chosen jsonb;
begin
 if not todo_v2.valid_data(d) then return null;end if;
 for p in select value from jsonb_array_elements(d->'projects') loop
 if jsonb_typeof(p->'id')<>'string' or jsonb_typeof(p->'name')<>'string' then return null;end if;
 out_projects:=out_projects||jsonb_build_array(p||jsonb_build_object('workspace',sid::text));
 end loop;
 for t in select value from jsonb_array_elements(d->'tasks') loop
 if jsonb_typeof(t->'id')<>'string' or jsonb_typeof(t->'title')<>'string' then return null;end if;
 select value into before from jsonb_array_elements(old->'tasks') where value->>'id'=t->>'id';
 -- Preserve all assignees when a cached single-assignee client edits another field.
 if t?'assignees' and not coalesce(before?'assignees' and t->'assignees'=before->'assignees' and coalesce(t->>'assignee','')<>coalesce(before->>'assignee',''),false) then
  chosen:=t->'assignees';
 elsif before?'assignees' and coalesce(t->>'assignee','')=coalesce(before->>'assignee','') then
  chosen:=before->'assignees';
 else
  chosen:=case when coalesce(t->>'assignee','')='' then '[]'::jsonb else jsonb_build_array(t->>'assignee') end;
 end if;
 select coalesce(jsonb_agg(name order by first_pos),'[]'::jsonb) into assigned
 from (select name,min(pos) as first_pos from jsonb_array_elements_text(chosen) with ordinality x(name,pos) where name=any(member_names) group by name) names;
 if t?'assignees' or before?'assignees' then t:=t||jsonb_build_object('assignees',assigned);end if;
 t:=t||jsonb_build_object('assignee',coalesce(assigned->>0,''));
 old_comments:=coalesce(before->'comments','[]');new_comments:=coalesce(t->'comments','[]');
 if jsonb_array_length(new_comments)<jsonb_array_length(old_comments) then return null;end if;
 for i in 0..jsonb_array_length(old_comments)-1 loop
 if new_comments->i is distinct from old_comments->i then return null;end if;
 end loop;
 for i in jsonb_array_length(old_comments)..jsonb_array_length(new_comments)-1 loop
 c:=new_comments->i;
 old_comments:=old_comments||jsonb_build_array(jsonb_build_object('user',actor,'text',c->>'text','time',now()));
 end loop;
 t:=t||jsonb_build_object('comments',old_comments,'created',coalesce(before->>'created',now()::text));
 out_tasks:=out_tasks||jsonb_build_array(t);
 end loop;
 result:=jsonb_build_object('workspaces',old->'workspaces','projects',out_projects,'tasks',out_tasks,'activity',old->'activity');
 return result;
end$$;
create or replace function todo_v2.append_backup_into(dst jsonb,src jsonb,sid uuid,actor text,dest_project text)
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
 ts:=ts||jsonb_build_array((t-'assignees')||jsonb_build_object('id',tm->>(t->>'id'),'project',coalesce(dest_project,pm->>(t->>'project'),''),'parentId',tm->>(t->>'parentId'),'assignee','','comments',comments,'created',now()));
 end loop;
 result:=dst||jsonb_build_object('projects',dst->'projects'||ps,'tasks',dst->'tasks'||ts);
 if not todo_v2.valid_data(result) then return null;end if;
 return result;
end$$;
commit;
