[![Android on Google Play — Coming soon](https://img.shields.io/badge/Android_on_Google_Play-Coming_soon-168556?logo=googleplay&logoColor=white)](https://play.google.com/store/apps/details?id=net.overspill.todo)

<p align="center">
  <img src="docs/images/overspill-todo-light.webp" alt="Overspill Todo workspace preview in light mode" width="100%">
</p>

<p align="center">
  <img src="docs/images/overspill-todo-dark.webp" alt="Overspill Todo workspace preview in dark mode" width="100%">
</p>

# Overspill Todo

A self-hosted task manager with a private space for personal work and separate spaces for teams. Make a quick list in your browser, or sign in to share projects and keep tasks in sync across devices.

[Open Todo](https://todo.overspill.net/) · [Features](#features) · [Team permissions](#team-permissions) · [Self-host](#self-host)

## Workspace

<img src="docs/images/dark.png" alt="Overspill Todo workspace in dark mode" width="100%">

<img src="docs/images/light.png" alt="Overspill Todo workspace in light mode" width="100%">

## Features

### Tasks and projects

- Capture tasks inline, or find work through **Inbox**, **Today**, **Upcoming**, and **All tasks**. Filter by assignee or search by text.
- Group work by project, set priorities and due dates, and add descriptions, checklists, or comments.
- Break work into threaded subtasks with independent completion. Drag to reorder items or move tasks between projects; subtasks follow their parent.
- See completed tasks and project progress without losing the history of what got done.
- Use light, dark, or system appearance on desktop or mobile. Add a home-screen shortcut, or press `N` to add a task and `/` to search.

### Guest and accounts

- **Continue as guest** starts immediately, with no account or recovery questions. First Flight and Weekend Reset come with editable tasks and subtasks, with six of the ten already checked off. Guest tasks and projects stay in that browser; guests can't create or join teams.
- Create a new account to bring guest tasks and projects into its private **Personal** space. Signing in to an existing account doesn't import guest data. Guest data isn't synced and can be lost if browser storage is cleared.
- Register with a username and a password of 8–128 characters. New usernames must contain at least three letters; English (ASCII) letters, digits, and internal spaces are allowed, up to 15 characters. Offensive and reserved usernames are blocked using a multilingual blocklist; task text and comments can use any language. Set three recovery questions, with room for two optional ones. Copy or download the one-time recovery code as a text file and keep it somewhere private.
- Manage your profile picture, appearance, and password and recovery settings separately from team settings.

### Teams and backups

- Switch between **Personal** and the teams you belong to. Use **Reorder projects** in the sidebar or **All tasks** to change the same saved order. In **All tasks**, use the **+** beside a project to add a task right there. **Browse teams** is separate from the current team's settings.
- Teams are private by default. Owners and admins can turn on **Make team public** so people can find it under **Public teams**. New members join as Viewers by default. An admin can let new members join as Editors instead; existing members keep their roles. Invite links preview the team name, photo, and member count before sign-in. Opening a preview doesn’t use up the link. Admins can copy active links, set a use limit, or revoke them.
- Team presence shows teammates with the same team open. It's on by default for teams, can be turned off, and never applies to Personal.
- Download a JSON backup of **Personal**, a selected **Team**, one **Project**, or **All data**. Choose a team without switching to it first. Import a team or project backup into **Personal**, an editable **Team**, or a specific **Project**. Imports add copies and preserve subtasks; they don't restore credentials, membership permissions, or invitations. Full account backups restore into private copies instead of merging into a selected team.

### Inbox reminders and sync

- Inbox is the notification feed. The top-bar bell shows unread reminders and previews them. Open Inbox for the full list, or jump straight to a task or subtask. Tasks without a project are in All tasks. Todo doesn't send email or push reminders.
- On refresh, Todo checks your session before deciding whether to show sign-in. Hover, focus, or tap the sync icon for an explanation of its status.

## Team permissions

| Role | What it can do |
| --- | --- |
| Owner | Edit tasks, manage settings and invitations, manage roles and bans, or delete the team. |
| Admin | Edit tasks, manage settings and invitations, moderate editors and viewers, or delete the team. Admins can't remove or ban owners or other admins. |
| Editor | Add and edit tasks and projects. |
| Viewer | Read team tasks and projects without changing them. |

Admins can promote teammates. Only the recorded team creator, while still an owner, can demote, kick, or ban an admin. Other owners keep their existing Owner role. Editors and viewers can leave a team. Owners and admins cannot leave using **Leave team**. A kick removes membership; a ban also blocks rejoining through discovery and invites until lifted. Deleting a team requires its exact name and removes it from normal app access without immediately erasing its stored data. Platform administration is separate from team ownership and doesn't grant access to other users' private Personal spaces.

## Architecture

The frontend is plain HTML, CSS, and JavaScript. **Cloudflare Workers** serves assets, verifies Turnstile, and handles authenticated API requests. **Supabase Postgres** stores accounts, sessions, memberships, and task data. Signed-in clients periodically refresh shared state and use revision checks to keep concurrent changes from silently overwriting each other. Guest data is stored locally without a workspace API write.

## Self-host

### 1. Prepare the database

For a **fresh** Supabase project, enable `pgcrypto` in the `extensions` schema. Run [`v2-schema.sql`](database/v2-schema.sql), followed by [`v2-api.sql`](database/v2-api.sql). Then apply [`v2-username-blocklist.sql`](database/v2-username-blocklist.sql) to seed the username blocklist. Generate a random server secret, for example with `openssl rand -hex 32`, and store its SHA-256 digest in the database:

```sql
insert into todo_v2.config (key, value)
values ('db_secret_sha256', 'REPLACE_WITH_SHA256_HEX');

grant execute on function public.todo_v2_api(text,jsonb,text,text) to anon;
```

Keep the internal tables private. If a custom pre-request hook is installed, allow only the Todo POST RPC path with the correct server secret; leave other rules intact.

**Existing instance?** Back up the database and check what has already been applied before making changes. Don't replay the fresh-install schema on an existing database. A compatible v2 database can use the [password minimum](database/v2-password-minimum.sql) and [team moderation](database/v2-team-moderation.sql) migrations if it still needs them. Then apply [username rules](database/v2-username-policy.sql), [team photos and invites](database/v2-public-invite-team-appearance.sql), optional [guest avatar cameo](database/v2-guest-avatar.sql), [team creator permissions](database/v2-team-creator-permissions.sql), [username reservations](database/v2-username-reservations.sql), [import destinations](database/v2-project-import.sql), and [public team access](database/v2-public-join-role.sql), in that order. The migrations check the existing function definitions before updating them. Apply [username blocklist](database/v2-username-blocklist.sql) to install the multilingual username restrictions. A v1 deployment needs a separate account and workspace cutover; see the [enterprise upgrade notes](docs/enterprise-upgrade.md).

### 2. Configure Cloudflare

Use a Turnstile widget for your deployment hostname. New accounts are stored in Postgres; no fixed username, password, or session-signing variables are needed. Set these Worker bindings through Wrangler or the Cloudflare dashboard:

| Binding | Value |
| --- | --- |
| `DB_URL` | Supabase project URL |
| `DB_KEY` | Supabase publishable key |
| `DB_SECRET` | The original server secret, not its digest |
| `TURNSTILE_SITE_KEY` | Turnstile site key |
| `TURNSTILE_SECRET` | Turnstile server secret |

[`wrangler.jsonc`](wrangler.jsonc) defines the asset and rate-limit bindings. From the repository root, run `npx wrangler deploy`, then point your hostname at the Worker. Register through the app. If you need a platform administrator, verify the account's identity before setting `platform_admin=true` on that account.

### 3. Verify the deployment

Run the [storage](database/v2-storage-test.sql), [API](database/v2-api-test.sql), [moderation](database/v2-team-moderation-test.sql), [username](database/v2-username-policy-test.sql), and [invite and appearance](database/v2-public-invite-team-appearance-test.sql) tests in a test database. Check signup and recovery, two separate users' Personal spaces, cross-team authorization, invite expiration and revocation, and a backup export/import cycle before inviting your team.

## Security and operating limits

Signed-in sessions use HTTPS and host-only, HttpOnly cookies. The server checks request origins and workspace roles. Passwords and normalized recovery answers are salted and hashed. Keep recovery codes and exported files private, and set up database backups for your deployment.

| Area | Default limits |
| --- | --- |
| Accounts | 1,000,000 configured registration ceiling (not a hosting capacity guarantee) |
| Teams | 100 owned teams, 500 total team memberships per account (plus Personal), 1,000 members per team |
| Workspace | 1,000 projects, 50,000 tasks including subtasks, 24 MB of workspace JSON, depth 12 |
| Imports and exports | 5 imports and 10 exports per account per hour |
| Registration | 5 attempts per IP per hour, 6,000 per hour globally |

Edge, account, and mutation limits also apply. These are application ceilings, not a capacity guarantee. Large workspaces still transfer full JSON on changes; physical storage, request memory, bandwidth, compute and browser resources can impose lower practical limits. Import batches remain limited to 500 tasks / 50 projects and 1.8 MB per file. Review access controls, backups, and database usage for your environment.

---

[Overspill](https://overspill.net/)
