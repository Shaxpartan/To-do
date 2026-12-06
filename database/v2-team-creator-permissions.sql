-- Existing Todo v2 deployments; run after v2-public-invite-team-appearance.sql.
-- No existing team or membership records are assigned or rewritten.
-- To establish a legacy creator, verify original creation evidence matching team and account IDs
-- (or record the operator's verified attestation), and separately check the account is still owner.
-- Current role, team/invite dates, invite creator, and first task activity alone do not prove creation.
begin;
do $preflight$
begin
 if (select encode(sha256(convert_to(prosrc,'UTF8')),'hex') from pg_proc
     where oid='todo_v2.public_space(uuid,uuid)'::regprocedure) is distinct from '57b605da18b073ad917a2e9a0d89e19e79f4f5a3a3a0f6ef0a98aac1a0c1210f' then
  raise exception 'Unexpected Todo v2 public_space definition; reconcile before applying team-creator permissions';
 end if;
 if (select encode(sha256(convert_to(prosrc,'UTF8')),'hex') from pg_proc
     where oid='todo_v2.dispatch(text,jsonb,text,text)'::regprocedure) is distinct from '5417071d39bcc1b74d71e961b647db9c05726fa61e821f998da6ca354251ea82' then
  raise exception 'Unexpected Todo v2 dispatch definition; reconcile before applying team-creator permissions';
 end if;
end
$preflight$;
-- Creator provenance is recorded on new teams only. Do not infer a legacy creator from current roles.
alter table todo_v2.spaces add column creator_account_id uuid references todo_v2.accounts(id) on delete restrict;
alter table todo_v2.spaces add constraint spaces_creator_team_only
 check(creator_account_id is null or personal_owner is null);

do $upgrade$
declare
 def text;
begin
 def:=pg_get_functiondef('todo_v2.public_space(uuid,uuid)'::regprocedure);
 if strpos(def,$old$'role',m.role,'revision'$old$)=0 then raise exception 'Expected public_space replacement point is missing';end if;
 def:=replace(def,$old$'role',m.role,'revision'$old$,$new$'role',m.role,'canManageAdmin',coalesce(s.personal_owner is null and m.role='owner' and s.creator_account_id=uid,false),'revision'$new$);
 execute def;
 def:=pg_get_functiondef('todo_v2.dispatch(text,jsonb,text,text)'::regprocedure);
 if strpos(def,$old$insert into todo_v2.spaces(name,discoverable) values(n,coalesce(p->>'discoverable','false')='true') returning id into sid;$old$)=0 then raise exception 'Expected dispatch replacement point is missing';end if;
 def:=replace(def,$old$insert into todo_v2.spaces(name,discoverable) values(n,coalesce(p->>'discoverable','false')='true') returning id into sid;$old$,$new$insert into todo_v2.spaces(name,discoverable,creator_account_id) values(n,coalesce(p->>'discoverable','false')='true',a.id) returning id into sid;$new$);
 if strpos(def,$old$insert into todo_v2.spaces(name,discoverable) values(left(item->>'name'||' (imported)',80),false) returning id into sid;$old$)=0 then raise exception 'Expected dispatch replacement point is missing';end if;
 def:=replace(def,$old$insert into todo_v2.spaces(name,discoverable) values(left(item->>'name'||' (imported)',80),false) returning id into sid;$old$,$new$insert into todo_v2.spaces(name,discoverable,creator_account_id) values(left(item->>'name'||' (imported)',80),false,a.id) returning id into sid;$new$);
 if strpos(def,$old$ if bid is null or bid=a.id or target_role='owner'
    or (op<>'member_role' and v_role='admin' and target_role='admin') then return todo_v2.fail('Cannot modify this member',403);end if;$old$)=0 then raise exception 'Expected dispatch replacement point is missing';end if;
 def:=replace(def,$old$ if bid is null or bid=a.id or target_role='owner'
    or (op<>'member_role' and v_role='admin' and target_role='admin') then return todo_v2.fail('Cannot modify this member',403);end if;$old$,$new$ if bid is null or bid=a.id or target_role='owner' then return todo_v2.fail('Cannot modify this member',403);end if;
 -- Only the original creator while still an owner can change or remove an administrator.
 -- This also forbids non-creator owners from turning an administrator into an untouchable owner.
 if target_role='admin' and (op<>'member_role' or p->>'role' is distinct from 'admin')
    and (v_role<>'owner' or s.creator_account_id is distinct from a.id) then
  return todo_v2.fail('Only the team creator can change or remove an administrator',403);
 end if;$new$);
 execute def;
end
$upgrade$;
commit;
