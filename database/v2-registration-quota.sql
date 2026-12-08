-- Raise only the shared registration quota. Preserve all other controls.
begin;
do $migration$
declare f regprocedure; definition text; old_limit text:='''register-global'',60,3600'; new_limit text:='''register-global'',6000,3600';
begin
 foreach f in array array['todo_v2.auth(text,jsonb,text,text)'::regprocedure,'todo_v2.dispatch(text,jsonb,text,text)'::regprocedure] loop
  definition:=pg_get_functiondef(f);
  if length(definition)-length(replace(definition,old_limit,''))<>length(old_limit) then raise exception 'Unexpected registration quota in %',f; end if;
  execute replace(definition,old_limit,new_limit);
 end loop;
end $migration$;
commit;
