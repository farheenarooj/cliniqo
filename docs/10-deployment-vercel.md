# 10. Deployment & Environment (Vercel + Supabase)

## 1. Environments

| Env | Next.js | Supabase | Google OAuth redirect |
|---|---|---|---|
| Local | `npm run dev` | Supabase CLI (`supabase start`) or a dev project | `http://localhost:3000/api/google/callback` |
| Preview | Vercel preview deploys per PR | Shared staging project | Add a stable staging domain (OAuth doesn't allow wildcard preview URLs) |
| Production | Vercel production | Production project | `https://app.yourdomain.com/api/google/callback` |

Use **separate Supabase projects** for staging and production.

## 2. Environment variables

```bash
# App
NEXT_PUBLIC_APP_URL=https://app.yourdomain.com

# Supabase
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=          # server only, never NEXT_PUBLIC_
DATABASE_URL=                       # pooled connection string (port 6543) if using direct SQL

# Google
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
GOOGLE_REDIRECT_URI=https://app.yourdomain.com/api/google/callback
TOKEN_ENCRYPTION_KEY=               # 32-byte base64 key for AES-256-GCM

# AI
LLM_PROVIDER=anthropic
LLM_MODEL=                          # set per provider docs, e.g. a fast Claude Sonnet/Haiku model
ANTHROPIC_API_KEY=                  # or OPENAI_API_KEY / GOOGLE_GENERATIVE_AI_API_KEY

# Security
SLOT_TOKEN_SECRET=                  # HMAC secret for slot tokens
CRON_SECRET=                        # Vercel sends this as a Bearer token to cron routes
UPSTASH_REDIS_REST_URL=             # rate limiting / caching
UPSTASH_REDIS_REST_TOKEN=

# Email / SMS
RESEND_API_KEY=
EMAIL_FROM="City Care <bookings@yourdomain.com>"
TWILIO_ACCOUNT_SID=                 # optional
TWILIO_AUTH_TOKEN=
```

Validate at startup with a Zod `env.ts` so a missing variable fails the build, not production.

## 3. Supabase setup steps
1. Create project → choose a region close to your users.
2. Run migrations from `supabase/migrations` (`supabase db push`).
3. Enable extensions: `btree_gist`, `pgcrypto`.
4. **Auth settings:** enable Email provider with OTP; configure SMTP (custom SMTP for production, since the default has strict rate limits); set Site URL and redirect URLs; enable MFA for staff.
5. (Optional) Phone auth: configure Twilio.
6. Confirm RLS is enabled on all tables; run the policy tests.
7. Turn on backups/PITR (plan-dependent).

## 4. Vercel setup steps
1. Import the GitHub repo; framework preset: Next.js.
2. Add env vars for Production and Preview.
3. Set function region close to the Supabase region (reduces DB latency).
4. Add the custom domain; HTTPS is automatic.
5. Set `export const runtime = "nodejs"` and `maxDuration` on `/api/chat` and Google routes.

## 5. Cron jobs (`vercel.json`)

```json
{
  "crons": [
    { "path": "/api/cron/outbox",         "schedule": "* * * * *" },
    { "path": "/api/cron/reminders",      "schedule": "*/15 * * * *" },
    { "path": "/api/cron/expire-pending", "schedule": "*/5 * * * *" },
    { "path": "/api/cron/renew-watch",    "schedule": "0 3 * * *" }
  ]
}
```

> **Plan limits:** Vercel's cron frequency and function duration depend on your plan (Hobby is limited to infrequent cron runs, e.g. daily). Check current limits at https://vercel.com/docs/cron-jobs. If per-minute cron isn't available, alternatives are **Supabase `pg_cron` + `pg_net`** calling your routes, Supabase Edge Functions on a schedule, or an external scheduler such as Upstash QStash.

Cron route guard:

```ts
export async function GET(req: Request) {
  if (req.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`)
    return new Response("Unauthorized", { status: 401 });
  await processOutbox();
  return Response.json({ ok: true });
}
```

## 6. Embedding the widget on a clinic site

**Option A: iframe (simplest, most isolated)**
```html
<iframe src="https://app.yourdomain.com/widget?clinic=city-care"
        style="border:0;width:100%;max-width:420px;height:640px" title="Book an appointment"></iframe>
```

**Option B: floating launcher script**
```html
<script src="https://app.yourdomain.com/embed.js" data-clinic="city-care" async></script>
```
`embed.js` injects a floating button that opens the iframe in a panel. Configure `Content-Security-Policy: frame-ancestors` on `/widget` to allow only registered clinic domains. Cookies in cross-site iframes need `SameSite=None; Secure` and may be blocked by browsers' third-party-cookie rules, so test Safari. Fallback: open the widget in a new tab or use a short-lived token passed via `postMessage`.

## 7. CI/CD
- GitHub Actions: lint, typecheck, unit tests, Playwright e2e against a Supabase test project, on every PR.
- Vercel preview deploys for review; production deploys from `main`.
- Migrations run via `supabase db push` in a gated workflow, **before** the app deploy; keep migrations backward-compatible.

## 8. Monitoring & observability
- **Sentry** for errors (scrub PII).
- **Vercel Analytics / Speed Insights** for performance.
- Structured logs with request ids; alert on: booking failure rate, outbox backlog > N, Google `invalid_grant` spikes, LLM error rate, AI token spend per day.
- Uptime check on `/api/health` (DB ping + version).
- Dashboard metrics: bookings by source (manual vs AI), AI completion rate, drop-off step, no-show rate.

## 9. Cost notes (verify current pricing)
- Supabase and Vercel have free tiers suitable for development and a pilot; production usually needs paid tiers for backups, higher limits, and cron frequency.
- Google Calendar API usage is free within quota.
- LLM cost is per token: keep prompts short, cap steps, use a fast model, set a daily spend limit with the provider.
- Email (Resend) and SMS/WhatsApp (Twilio/Meta) are per-message.
