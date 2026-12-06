-- Existing Todo v2: reserve a username by setting private config key
-- reserved_username:<lowercase name with single spaces> to the requesting owner's UUID.
-- No reservations are preconfigured on fresh installs or made by this migration.
begin;
create function todo_v2.username_reserved(value text) returns boolean
language sql stable set search_path='' as $$
 select exists(select 1 from todo_v2.config c where c.key='reserved_username:'||
  regexp_replace(lower(todo_v2.trim_username($1) collate "C"),' +',' ','g'))
$$;
revoke execute on function todo_v2.username_reserved(text) from public,anon,authenticated;
do $migration$
declare def text; marker text;
begin
 def:=pg_get_functiondef('todo_v2.auth(text,jsonb,text,text)'::regprocedure);
 marker:=$match$ if a.id is not null then return todo_v2.fail('Username unavailable',409);end if;$match$;
 if strpos(def,marker)=0 or strpos(def,'todo_v2.username_reserved')>0 then raise exception 'Unexpected Todo registration function';end if;
 execute replace(def,marker,$new$ if a.id is not null or todo_v2.username_reserved(n) then return todo_v2.fail('Username unavailable',409);end if;$new$);
 def:=pg_get_functiondef('todo_v2.dispatch(text,jsonb,text,text)'::regprocedure);
 marker:=$match$ if coalesce(pw,'')<>'' and not todo_v2.valid_password(pw) then return todo_v2.fail('Invalid username or password');end if;$match$;
 if strpos(def,marker)=0 or strpos(def,'todo_v2.username_reserved')>0 then raise exception 'Unexpected Todo account creation function';end if;
 execute replace(def,marker,$new$ if todo_v2.username_reserved(n) then return todo_v2.fail('Username unavailable',409);end if;
$new$||marker);
end $migration$;
commit;
