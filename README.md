# Overspill Todo

A clean, shared to-do and project management workspace for small teams. Built with vanilla JavaScript, Cloudflare Workers and Supabase, with no frontend dependencies or build step.

## Features

- One shared team task list, with project lists and a Today view
- Quick task entry, completion checkboxes, and a progress bar
- Rename, edit, and delete tasks; assign tasks and set due dates
- Create, rename, recolor, and delete projects; deleted projects leave their tasks in All tasks
- Optional task notes, priorities, labels, checklists, and comments
- Search and filter by assignee; export workspace data as JSON
- Light, dark, and system appearance, saved in the browser
- Responsive layout, keyboard shortcuts (N and /), and automatic refresh every 20 seconds
- Server-side username/password login and signed, HttpOnly session cookies

The list-first interface takes inspiration from open-source task managers such as [Vikunja](https://github.com/go-vikunja/vikunja) and small quick-add to-do apps. No third-party application code is incorporated.

## Architecture

The Worker serves static assets and handles authenticated API calls. Supabase stores shared workspace data with optimistic revision checks to prevent silent overwrites. Row-level security requires a separate server-only secret for database access. Both configured accounts automatically join the same team and see every project and task. This is not a multi-tenant or role-based authorization system.

## Setup guide

### 1. Set up Supabase

Create or select a Supabase project. Generate a high-entropy database secret and a different session signing secret using a password manager or `openssl rand -hex 32`. Compute the SHA-256 digest of the database secret (without a trailing newline):

```sh
printf %s "$DB_SECRET" | openssl dgst -sha256
```

Copy `database/schema.sql` into the SQL editor, replace every `REPLACE_WITH_SHA256_HEX` placeholder with the digest, and execute once. Do not execute this schema again on an existing installation.

### 2. Configure Cloudflare Workers

Import this repository into Workers & Pages as a Worker, with the repository root as the working directory. The Wrangler configuration points to the Worker entry point and static assets. No build command is necessary; use the default deploy command (`npx wrangler deploy`). Alternatively, install Wrangler locally and deploy via CLI.

Set these environment variables as encrypted **secrets** in the Worker settings:

| Name | Purpose |
| --- | --- |
| USER1 | First account username |
| PASS1 | First account password |
| USER2 | Second account username |
| PASS2 | Second account password |
| SESSION_SECRET | Independent high-entropy signing secret |
| DB_URL | Supabase project URL |
| DB_KEY | Supabase publishable API key |
| DB_SECRET | Random database access secret from step 1 |

Use distinct strong passwords. Never commit credentials, private deployment information, or `.dev.vars` to source control.

### 3. Deploy and verify

Deploy the Worker. Optionally attach a custom domain from the Worker settings. Open the deployment URL over HTTPS, sign in, create a project and a task, then sign in as the other account in a private browser window. Verify the task appears and edits persist after refreshing. Also verify that unauthenticated API requests return HTTP 401 and that direct database requests without the database secret return no rows.

### Local development

Run `npx wrangler dev` using a local, ignored `.dev.vars` file with the variables above. Use HTTPS for testing secure cookies, and use a separate test database to avoid changing live tasks.

## Security and limitations

This is a small trusted-team application. Passwords are checked only on the server and sessions expire after 24 hours. For compatibility with comma-delimited setup notes, a single trailing comma is accepted when the configured password does not end in one. Otherwise, the password is matched literally. Before public production use, configure login rate limiting in Cloudflare, rotate credentials as needed, enable backups, and test the complete login/data flow. Collaboration is polling-based rather than real-time WebSocket synchronization; conflicting saves are rejected and require refreshing. There is no self-service signup or email invitation flow. Both users can edit all tasks.

## Project structure

```text
public/          HTML, CSS and browser JavaScript
src/worker.js    Authentication and database API
database/        Supabase schema template
wrangler.jsonc   Worker configuration
```

## Sign-in and concurrent editing

Configure a Cloudflare Turnstile managed widget for your deployment hostname. Set its site key and secret using the Worker environment bindings `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET`. Never commit the secret. Native POST sign-in verifies the Turnstile token, hostname and action server-side, then sets a signed HttpOnly Secure session cookie. Remember me retains the cookie for 30 days; otherwise it is a browser-session cookie (server expiry 24 hours). Multiple sessions, including sessions for the same username, are supported. Signing out clears cookies in that browser only. Workspace updates use optimistic revisions; the client retries non-overlapping changes against the latest revision, while conflicting edits are reported. Browser password manager prompts are controlled by the browser.
