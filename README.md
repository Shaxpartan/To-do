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
  <a href="#workspace">Workspace</a> · <a href="#features">Features</a> · <a href="#architecture">Architecture</a> · <a href="#setup">Setup</a> · <a href="#security">Security</a>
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
| Inline task creation, due dates, priority and search | JSON workspace export |

Light, dark, and system appearance; responsive desktop and mobile layouts; branded home-screen shortcuts named To Do; keyboard shortcuts (`N` to create a task, `/` to search, and arrow keys on drag handles to reorder).

## Architecture

```mermaid
flowchart LR
  A[Browser] -->|HTTPS / secure cookie| B[Cloudflare Worker]
  B -->|Server-side verification| C[Turnstile]
  B -->|Authorized REST requests| D[(Supabase)]
  E[Second device] -->|Independent session| B
```

No frontend framework or build pipeline is required. The Worker serves static assets, verifies sign-in, manages signed session cookies, and mediates workspace access. Supabase stores shared data with revision checks. Non-overlapping concurrent edits are rebased on the latest revision; conflicting edits are reported instead of silently overwritten.

## Setup

### 1. Database

Create or select a Supabase project. Generate an independent random database access secret and session signing secret (for example, with `openssl rand -hex 32`).

Compute the SHA-256 digest of the database access secret:

```sh
printf %s "$DB_SECRET" | openssl dgst -sha256
```

Copy `database/schema.sql` into the SQL editor and replace every `REPLACE_WITH_SHA256_HEX` placeholder with the digest. Execute once for a new installation. Do not rerun the initial schema on an existing workspace. If your Supabase project has a custom API gateway or pre-request hook, configure a narrowly scoped, secret-validated exception for the Todo table.

### 2. Cloudflare

Create a Worker using this repository, with the repository root as the working directory. The included Wrangler configuration defines the entry point and static asset directory. Create a managed Turnstile widget scoped to your deployment hostname.

Add these Worker environment bindings. Keep private values in encrypted secrets and out of source control.

| Binding | Description |
| --- | --- |
| `USER1`, `PASS1` | First team account |
| `USER2`, `PASS2` | Second team account |
| `SESSION_SECRET` | High-entropy session signing secret |
| `DB_URL` | Supabase project URL |
| `DB_KEY` | Supabase publishable API key |
| `DB_SECRET` | Database access secret matching the schema digest |
| `TURNSTILE_SITE_KEY` | Turnstile public site key |
| `TURNSTILE_SECRET` | Turnstile server verification secret |

Deploy with the Cloudflare dashboard or Wrangler:

```sh
npx wrangler deploy
```

Use HTTPS. For local development, use a separate test database and a git-ignored `.dev.vars` file, with a Turnstile configuration appropriate for local testing.

### 3. Verify

Sign in, create a task, and open another browser session. Confirm that task changes persist and both sessions see the shared workspace. Check that unsigned requests to the workspace API are rejected and that invalid or absent Turnstile tokens cannot create sessions.

## Security

- Server-side password checks and Turnstile token, hostname and action verification.
- Signed, Secure, HttpOnly, host-only session cookies; optional 30-day persistence.
- Origin checks on writes and row-level database security.
- Independent device sessions, including multiple sessions of the same account.
- Optimistic revision checks and automatic reconciliation of non-overlapping changes.

This application is intended for a small, trusted team. Both configured users have full workspace access; there is no self-service registration or per-project access control. Configure appropriate rate limiting, strong passwords, credential rotation, and backups for your own deployment. Synchronization is polling-based, not WebSocket-based.

## Project layout

```text
public/            Application interface, styles, scripts and branding
src/worker.js      Authentication and workspace API
database/          Supabase schema template
docs/images/       Application screenshots
wrangler.jsonc     Worker configuration
```

<p align="center"><img src="public/overspill-mark.svg" width="42" alt="Overspill mark"><br><strong>Overspill Todo</strong><br><sub>Useful technology, built with intent.</sub></p>
