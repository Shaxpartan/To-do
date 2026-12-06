<p align="center">
  <img src="docs/images/overspill-todo-light.webp" alt="Overspill Todo workspace preview in light mode" width="100%">
</p>

<p align="center">
  <img src="docs/images/overspill-todo-dark.webp" alt="Overspill Todo workspace preview in dark mode" width="100%">
</p>

<p align="center">
  <img src="https://img.shields.io/badge/JavaScript-Vanilla-6c74ff?style=flat-square&logo=javascript&logoColor=white" alt="Vanilla JavaScript">
  <img src="https://img.shields.io/badge/Cloudflare-Workers-f38020?style=flat-square&logo=cloudflare&logoColor=white" alt="Cloudflare Workers">
  <img src="https://img.shields.io/badge/Supabase-PostgreSQL-34a97b?style=flat-square&logo=supabase&logoColor=white" alt="Supabase">
  <img src="https://img.shields.io/badge/Appearance-Light%20%2F%20Dark-5559d8?style=flat-square" alt="Light and dark appearance">
</p>

<p align="center">
  <a href="https://todo.overspill.net">Open To Do</a> · <a href="#workspace">Workspace</a> · <a href="#features">Features</a> · <a href="#architecture">Architecture</a> · <a href="#setup">Setup</a> · <a href="#security">Security</a>
</p>

# Overspill Todo

A focused task workspace for teams that want to get things done together. Create projects, organize tasks, track progress, and collaborate without the noise of a sprawling dashboard.

Built by Overspill with a lightweight, dependency-free frontend and a server-backed shared workspace.

## Workspace

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/dark.png">
  <source media="(prefers-color-scheme: light)" srcset="docs/images/light.png">
  <img src="docs/images/light.png" alt="Overspill Todo shared workspace with project groups and task progress" width="100%">
</picture>

<details open>
<summary>See both appearances</summary>

| Light | Dark |
| :---: | :---: |
| ![Light appearance](docs/images/light.png) | ![Dark appearance](docs/images/dark.png) |

</details>

*Screenshots are captured from the application with fictional demonstration data.*

## Features

| Organize | Collaborate |
| --- | --- |
| Project groups with customizable colors | Shared tasks and assignments |
| Drag to reorder or move tasks between projects | Independent sessions on multiple devices |
| Inbox, Today, Upcoming, and All tasks | Automatic shared-state refresh and conflict handling |
| Completion tracking without hiding finished tasks | Notes, comments, checklists, and progress |
| Threaded subtasks with independent completion and drag ordering | Subtasks follow their parent when moved between projects |
| Inline task creation, due dates, priority and search | Scoped project, workspace and account backups |
| Private personal tasks and multiple teams | Invite links, discovery and owner/admin/editor/viewer roles |
| Self-service registration and optimized WebP avatars | Optional team presence, enabled by default |

Light, dark, and system appearance; responsive desktop and mobile layouts; branded home-screen shortcuts named To Do; keyboard shortcuts (`N` to create a task, `/` to search, and arrow keys on drag handles to reorder).

## Architecture

```mermaid
flowchart LR
  A[Browser] -->|HTTPS / secure cookie| B[Cloudflare Worker]
  B -->|Server-side verification| C[Turnstile]
  B -->|Authorized REST requests| D[(Supabase)]
  E[Second device] -->|Independent session| B
```

No frontend framework or build pipeline is required. The Worker serves static assets, verifies sign-in, manages opaque, database-backed session cookies, and mediates workspace access. Supabase stores shared data with revision checks. Non-overlapping concurrent edits are rebased on the latest revision; conflicting edits are reported instead of silently overwritten.

## Setup

### 1. Database

Create a Supabase project with pgcrypto in the extensions schema. Run `database/v2-schema.sql`, then `database/v2-api.sql` once. Generate a random access secret (for example `openssl rand -hex 32`). Compute its SHA-256 digest and set the private configuration:

```sql
insert into todo_v2.config(key,value)
values ('db_secret_sha256','REPLACE_WITH_SHA256_HEX');
grant execute on function public.todo_v2_api(text,jsonb,text,text) to anon;
```

If a custom API pre-request hook is installed, allow only the POST RPC path with the correct secret. Do not expose internal tables. Existing deployments require a separate migration; do not run the legacy schema over existing data.

### 2. Cloudflare

Create a Worker and a managed Turnstile widget scoped to your deployment hostname. Set these bindings through the dashboard or Wrangler secrets:

| Binding | Purpose |
| --- | --- |
| `DB_URL`, `DB_KEY` | Supabase URL and publishable key |
| `DB_SECRET` | Private access secret |
| `TURNSTILE_SITE_KEY` | Public widget key |
| `TURNSTILE_SECRET` | Server verification secret |

The provided Wrangler configuration defines the API and authentication rate-limit bindings. Deploy with `npx wrangler deploy`. No fixed account credentials are required on a fresh install. Register through the UI; to designate the first platform administrator, the database operator can set `platform_admin=true` on the intended registered account after verifying its identity.

### 3. Verify

Run the database storage and API tests in a test database. Register, save your recovery code, create a team, invite an independent account and verify its role. Check personal isolation, expired/revoked invitations, backups, concurrent edits and rate limits before accepting production traffic.

## Security and limits

- Username/password accounts, mandatory 3–5 custom or template security questions, and a separate recovery code. Passwords must be 15–128 characters; passwords and normalized answers are salted and hashed.
- Turnstile, HTTPS, host-only HttpOnly cookies, independent sessions, origin checks and private database tables.
- Owners and admins manage teams; editors can modify tasks; viewers are read-only. Platform admins manage accounts, not unrelated personal content.
- Teams are private unless discovery is enabled. Invite links are expiring, revocable and limited-use. Team presence is on by default, with a three-second expiry and an admin toggle.
- Initial limits: 5 registrations/hour/IP, 60/hour globally; 5 teams/day/account, 10 owned teams, 50 team memberships, 100 members/team, 200 projects and 3,000 tasks/workspace, 1 MB workspace data, 1,000 new tasks and 100 projects/day/account, 5 imports and 10 exports/hour. Edge and account request limits apply as well.
- Imports add copies with fresh IDs. Account backups do not contain credentials, recovery secrets, invitations or membership privileges. Avatar uploads are limited to optimized 256px WebP.

This is a multi-team application with bounded storage and polling-based synchronization, not a certified enterprise service. Independently audit authentication and authorization, monitor usage and database performance, and configure backups before wider rollout.

## Project layout

```text
public/            Application interface, styles, scripts and branding
src/worker.js      Authentication and workspace API
database/          Supabase schema template
docs/images/       Application screenshots
wrangler.jsonc     Worker configuration
```

<p align="center"><img src="public/overspill-mark.svg" width="42" alt="Overspill mark"><br><strong>Overspill Todo</strong><br><sub>Useful technology, built with intent.</sub></p>
