-- Replace the placeholder with the SHA-256 hex digest of a randomly generated DB_SECRET.
-- Do not commit your actual secret or digest.
create table public.overspill_todo_workspace (
 id integer primary key check(id=1),
 revision bigint not null default 0,
 data jsonb not null check(jsonb_typeof(data)='object'),
 updated_at timestamptz not null default now()
);
alter table public.overspill_todo_workspace enable row level security;
revoke all on public.overspill_todo_workspace from public, anon, authenticated;
grant select, update on public.overspill_todo_workspace to anon;
create policy todo_server_select on public.overspill_todo_workspace for select to anon
using (encode(sha256(convert_to(coalesce(current_setting('request.headers',true)::jsonb->>'x-todo-db-secret',''),'UTF8')),'hex')='REPLACE_WITH_SHA256_HEX');
create policy todo_server_update on public.overspill_todo_workspace for update to anon
using (encode(sha256(convert_to(coalesce(current_setting('request.headers',true)::jsonb->>'x-todo-db-secret',''),'UTF8')),'hex')='REPLACE_WITH_SHA256_HEX')
with check (encode(sha256(convert_to(coalesce(current_setting('request.headers',true)::jsonb->>'x-todo-db-secret',''),'UTF8')),'hex')='REPLACE_WITH_SHA256_HEX');
insert into public.overspill_todo_workspace(id,data) values (1,'{"workspaces":[{"id":"w1","name":"My workspace"}],"projects":[{"id":"p1","workspace":"w1","name":"General","color":"#47775c","description":"Shared tasks and plans."}],"tasks":[],"activity":[]}'::jsonb);
