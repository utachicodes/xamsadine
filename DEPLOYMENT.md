# Deployment

XamSaDine is deployed as a single instance. Contributors push to the repository; only maintainers deploy to production.

## Architecture

| Component | Platform | Purpose |
|-----------|----------|---------|
| **Backend** | Convex | Database, auth, functions, cron jobs, webhooks |
| **Frontend** | Vercel | React SPA (auto-deploys on push to `main`) |

## Production commands

```bash
# Deploy backend (schema, functions, crons, webhooks)
npx convex deploy

# Set/update a secret
npx convex env set FANAR_API_KEY "new-key"

# Rollback if something breaks
npx convex rollback
```

Frontend deploys automatically via Vercel on every push to `main`. Preview deploys happen on PRs.

## Environment variables

Set on Convex via `npx convex env set <NAME> <VALUE>`:

| Variable | Required | Purpose |
|----------|----------|---------|
| `AUTH_SECRET` | Yes | JWT signing secret |
| `ADMIN_EMAILS` | Yes | Comma-separated admin emails |
| `FANAR_API_KEY` | Yes | Fanar API key for the AI chat |

Calls (classes and consultations) also need a [LiveKit](https://livekit.io) server. Until all three are set, sessions can be booked but nobody can join, and `/admin/teaching` shows a warning:

| Variable | Purpose |
|----------|---------|
| `LIVEKIT_URL` | `wss://…` address of the media server |
| `LIVEKIT_API_KEY` | API key |
| `LIVEKIT_API_SECRET` | API secret. Never put it in a `VITE_` variable |

Two ways to run LiveKit:

- **LiveKit Cloud** — create a project and copy its URL, key and secret. Nothing else to change.
- **Self-hosted** — run `livekit-server` at `live.xamsadine.ai` with TLS, its built-in TURN server on port 443 (many mobile networks block direct media), and `room.auto_create: false`. For another address, add it to `connect-src` in `vercel.json`.

Do not turn on recording (egress) in LiveKit: the app tells people that calls are not recorded.

Set on Vercel:

| Variable | Required | Purpose |
|----------|----------|---------|
| `VITE_CONVEX_URL` | Yes | Convex deployment URL |

## Cron jobs

Defined in `convex/crons.ts`, deployed automatically with `npx convex deploy`:

| Job | Schedule | Purpose |
|-----|----------|---------|
| Daily quiz | 00:00 UTC | Generate Islamic quiz question |
| Daily content | 00:05 UTC | Generate ayah, hadith, dua, fact, action |
| Prayer notifications | 00:10 UTC | Schedule push notifications for prayer times |
| Reminder notifications | 00:15 UTC | Schedule Quran + daily content reminders |

## Webhooks

- **Health check**: `GET /health` — returns `{"status": "ok"}`

## Monitoring

- **Convex Dashboard**: [dashboard.convex.dev](https://dashboard.convex.dev) — function logs, DB usage, cron history
- **Vercel Dashboard**: [vercel.com/dashboard](https://vercel.com/dashboard) — build logs, analytics
