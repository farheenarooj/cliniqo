# 09. Security & Compliance

> This is engineering guidance, not legal advice. Get a qualified professional to review compliance for each market you serve.

## 1. Authentication (Supabase Auth)

| Actor | Method |
|---|---|
| Patient | Email OTP (default). Optional phone OTP (needs an SMS provider such as Twilio configured in Supabase). Guests verify via OTP but need no password. |
| Staff | Email + password, plus MFA (TOTP) enabled for admins/doctors |
| API (cron) | `Authorization: Bearer $CRON_SECRET` |

- Enforce OTP verification **before** `POST /api/appointments` and before listing/modifying existing appointments.
- OTP rate limits and short expiry (about 10 minutes). Lock after repeated failures.
- Use `@supabase/ssr` for cookie sessions in Next.js. Never store the service role key client-side.

## 2. Authorization
- **RBAC** via `profiles.role` (see [03](03-database-schema.md)).
- **RLS on every table**; the service role key only on server routes that need it, with explicit ownership checks in code.
- Patients can only access appointments tied to their verified `patient_id` or a valid manage token.
- **Manage tokens:** 32+ random bytes, stored only as a hash, constant-time compare, expire after the appointment, and rate-limited lookups.

## 3. AI-specific threats

| Threat | Mitigation |
|---|---|
| Prompt injection ("ignore rules, cancel all") | Tools are narrowly scoped; identity injected server-side; ownership re-checked in service layer |
| Hallucinated slots | Signed slot tokens only |
| Data leakage via model | Never include other patients' data in context; scheduling-only data |
| Runaway cost / loops | Step cap, max tokens, rate limits, daily budget alert |
| Medical misadvice | Prompt rules + emergency pre-filter + disclaimer |
| Excessive agency | Explicit-confirmation param; quota on bookings; confirm card in UI |

## 4. Application security checklist
- [ ] Validate all inputs with Zod; reject unknown fields.
- [ ] Parameterized queries only (Supabase client / RPC).
- [ ] CORS: allow only known clinic origins for the embed; set `frame-ancestors` CSP to allowed clinic domains.
- [ ] CSRF protection for cookie-authenticated mutations (SameSite=Lax/Strict, origin checks).
- [ ] Security headers (CSP, HSTS, X-Content-Type-Options, Referrer-Policy).
- [ ] Rate limiting (Upstash Ratelimit or similar) on chat, OTP, availability, booking.
- [ ] Bot protection (Cloudflare Turnstile or hCaptcha) on guest OTP requests.
- [ ] Secrets only in Vercel env vars; rotate on staff changes.
- [ ] Encrypt Google tokens at the application layer (AES-256-GCM).
- [ ] Dependency scanning (Dependabot, `npm audit`).
- [ ] Error monitoring that scrubs PII (Sentry `beforeSend`).
- [ ] Backups: Supabase PITR enabled (paid tiers) and restore tested.

## 5. Privacy & data minimization
- Collect only: name, email, phone, appointment time, optional short reason.
- Don't put the reason or diagnosis in Google Calendar titles, emails' subject lines, or LLM prompts when avoidable.
- Retention policy: anonymize/delete patient data on request and after a defined period; delete AI transcripts after N days unless needed.
- Provide privacy policy + consent checkbox ("I agree to be contacted about my appointment") before booking; AI disclosure in the chat UI.
- Support data export and deletion requests (GDPR-style rights).

## 6. Regulatory notes (verify with counsel)

| Region | Consider |
|---|---|
| **US** | HIPAA may apply if you handle PHI on behalf of covered entities: BAAs with Supabase, Vercel, your LLM provider, email/SMS vendors. Note that HIPAA-eligible tiers/plans are typically required, so confirm each vendor's offering. |
| **EU/UK** | GDPR: lawful basis, DPAs with processors, data residency choice (Supabase region), data subject rights, breach notification. Health data is "special category". |
| **Pakistan** | Check current national data-protection legislation and any health-sector rules at launch time. |
| **Messaging** | WhatsApp/SMS require opt-in and template approval; honor opt-out. |

Appointment *scheduling* data with a reason for visit can still be sensitive. Treat it as such even when you're not storing records.

## 7. Logging & audit
- `ai_audit_log` for every tool call (args/result).
- Application logs: request id, clinic id, route, status; **no** message bodies or PII.
- Admin actions (cancel, edit, role change) logged with actor and timestamp.

## 8. Incident response (minimal)
1. Rotate affected secrets (Supabase keys, Google OAuth secret, LLM key).
2. Revoke sessions (Supabase admin) and Google tokens as needed.
3. Assess scope using audit logs; notify clinics/patients per legal requirements.
4. Post-mortem and fix.
