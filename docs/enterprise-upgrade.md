# Multi-user upgrade — implementation plan

Keep the existing task interface and revision merge. Use isolated private account, session, membership, invite and workspace records. Authorize every operation on the server. No username/password environment bindings in v2. Existing workspace copied only at cutover, with both existing members as owners and Shaxpartan as platform admin. New users get a private personal workspace; multiple teams, expiring invitations, opt-in discovery, owner/admin/editor/viewer roles. No administrator access to unrelated personal content. Registration and recovery use Turnstile, strong passwords, 3–5 case-insensitive recovery answers plus a one-time high-entropy recovery code. No email.

## Work gates
- Storage schema, quotas, private grants, password and recovery tests.
- Auth and workspace RPC, role checks, invitation consumption, validated import/export, session revocation and concurrency tests.
- Worker routing, request size and IP limits, cookie handling, WebP validation.
- Existing UI integration, onboarding, account and team controls, import/export tests.
- Migration rehearsal, rollback and backup, authenticated isolation and load tests, one main push only after release gates pass.

## Default ceilings
15–128 character passwords; 3–5 unique recovery questions and answers; 5 registrations/hour/IP, global registration ceiling; 10 teams/account, 50 memberships/account, 100 members/team, 200 projects/workspace, 3,000 tasks/workspace, 1 MB workspace JSON, bounded imports and exports; separate authenticated request and mutation quotas. Values are initial operational limits, not a claim of enterprise capacity.

## Team presence
Enabled by default for teams; owners/admins can disable it. Personal workspaces never publish presence. Visible tabs send one heartbeat per second, with a three-second server expiry. Heartbeats are limited to 180/minute per account, and the edge IP limit remains in force. Network latency or throttling may delay updates or cause brief flicker.
