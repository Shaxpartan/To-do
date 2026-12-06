-- Existing Todo v2 installations: align password creation with the 8-character minimum.
-- This does not change existing credentials, recovery answers, or hashing.
create or replace function todo_v2.valid_password(t text)
returns boolean language sql immutable set search_path='' as $$
  select coalesce(length(t) between 8 and 128,false)
$$;

do $migration$
declare
  f regprocedure;
  definition text;
  before_text constant text := 'Password must be 15–128 characters';
  after_text constant text := 'Password must be 8–128 characters';
begin
  foreach f in array array[
    'todo_v2.auth(text,jsonb,text,text)'::regprocedure,
    'todo_v2.dispatch(text,jsonb,text,text)'::regprocedure
  ] loop
    definition := pg_get_functiondef(f);
    if strpos(definition,before_text)>0 then
      execute replace(definition,before_text,after_text);
    elsif strpos(definition,after_text)=0 then
      raise exception 'Unexpected password validation message in %',f;
    end if;
  end loop;
end
$migration$;
