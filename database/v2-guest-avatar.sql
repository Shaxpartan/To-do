-- Existing v2 installs. Run after the username and invitation migrations.
-- Disabled until an owner consents and the operator sets guest_avatar_account to that account's UUID.
begin;
do $migration$
declare def text; marker text:=' return todo_v2.dispatch(op,p,session_token,ip_key);';
begin
 def:=pg_get_functiondef('public.todo_v2_api(text,jsonb,text,text)'::regprocedure);
 if strpos(def,'todo_v2.sha(supplied) is distinct from expected')=0 or strpos(def,marker)=0
    or strpos(def,'guest_avatar_account')>0 then raise exception 'Unexpected Todo API gateway version'; end if;
 def:=replace(def,marker,$avatar$ if op='guest_avatar' then
  return coalesce((
   select jsonb_build_object('avatar',a.avatar)
   from todo_v2.config c join todo_v2.accounts a on a.id::text=c.value
   where c.key='guest_avatar_account' and not a.disabled and a.avatar is not null
  ),todo_v2.fail('Profile picture not found',404));
 end if;
$avatar$||marker);
 execute def;
end
$migration$;
commit;
