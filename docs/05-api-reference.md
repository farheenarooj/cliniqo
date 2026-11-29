# 05. API Reference

Base path: `/api`. JSON in/out. Validate every body with **Zod**. Errors share one shape:

```json
{ "error": { "code": "SLOT_TAKEN", "message": "That slot was just booked.", "details": {} } }
```

## 1. Error codes

| Code | HTTP | Meaning |
|---|---|---|
| `VALIDATION_ERROR` | 400 | Bad input |
| `UNAUTHENTICATED` | 401 | Missing/invalid session |
| `FORBIDDEN` | 403 | Role/ownership failure |
| `NOT_FOUND` | 404 | Resource missing |
| `SLOT_UNAVAILABLE` | 409 | Not a valid open slot |
| `SLOT_TAKEN` | 409 | Lost the race (exclusion violation) |
| `CANCEL_WINDOW_PASSED` | 422 | Too late to self-cancel |
| `QUOTA_EXCEEDED` | 429 | Too many active bookings |
| `RATE_LIMITED` | 429 | Throttled |
| `INTERNAL` | 500 | Unexpected |

## 2. Public (widget) endpoints

### `GET /api/clinics/:slug`
Clinic info, time zone, services, doctors.

### `GET /api/availability`
Query: `doctorId` (or `any`), `serviceId`, `from`, `to` (YYYY-MM-DD, max 14-day range)

```json
{
  "timezone": "Asia/Karachi",
  "slots": [
    { "doctorId": "…", "startsAt": "2026-12-01T12:30:00Z", "label": "Tue 1 Dec, 5:30 PM" }
  ]
}
```

### `POST /api/auth/otp/request`
`{ "email": "a@b.com", "clinicId": "…" }`. Sends an OTP via Supabase Auth. Rate-limited (5/hour per email+IP).

### `POST /api/auth/otp/verify`
`{ "email": "…", "token": "123456" }`. Creates or links a `patients` row and sets the session cookie.

### `POST /api/appointments`
Headers: `Idempotency-Key: <uuid>`. Requires a verified patient session.

```json
{
  "doctorId": "…", "serviceId": "…", "startsAt": "2026-12-01T12:30:00Z",
  "reason": "Skin rash", "patient": { "fullName": "Ali Raza", "phone": "+92300…" }
}
```
`201` → `{ "appointment": {…}, "manageUrl": "https://…/manage/<token>" }`

### `GET /api/appointments/manage/:token`
Look up an appointment by secure token.

### `POST /api/appointments/manage/:token/cancel`
### `POST /api/appointments/manage/:token/reschedule`
`{ "startsAt": "…" }`

### `POST /api/chat`
AI endpoint. Streaming (Vercel AI SDK protocol). See [06](06-ai-chat-agent.md).

```json
{ "messages": [ { "role": "user", "content": "Dermatologist tomorrow evening?" } ],
  "conversationId": "…" }
```

## 3. Staff endpoints (Supabase session + role)

| Method | Path | Roles |
|---|---|---|
| GET | `/api/dashboard/appointments?from&to&doctorId&status` | receptionist, doctor (own), admin |
| POST | `/api/dashboard/appointments` | receptionist, admin |
| PATCH | `/api/dashboard/appointments/:id` | receptionist, admin |
| CRUD | `/api/dashboard/doctors`, `/services`, `/availability-rules`, `/exceptions` | admin (doctor: own availability) |
| GET | `/api/dashboard/ai-conversations/:id` | admin, receptionist |

## 4. Google endpoints

| Method | Path | Notes |
|---|---|---|
| GET | `/api/google/connect?doctorId=` | Redirects to Google consent (state = signed doctorId) |
| GET | `/api/google/callback` | Exchanges code, stores encrypted refresh token |
| POST | `/api/google/webhook` | Google push notifications (verify channel id/token) |
| DELETE | `/api/google/disconnect?doctorId=` | Revokes + deletes tokens |

## 5. Cron endpoints (secured by `Authorization: Bearer $CRON_SECRET`)

| Path | Schedule | Job |
|---|---|---|
| `/api/cron/outbox` | every minute | Process outbox (calendar writes, emails) with retries |
| `/api/cron/reminders` | every 15 min | Send 24h/2h reminders |
| `/api/cron/renew-watch` | daily | Renew Google watch channels expiring < 48h |
| `/api/cron/expire-pending` | every 5 min | Expire stale `pending` appointments |

## 6. Rate limits (suggested)

| Route | Limit |
|---|---|
| `/api/chat` | 20 msgs/min/IP, 100 msgs/day/session |
| `/api/availability` | 60/min/IP |
| OTP request | 5/hour/email, 20/hour/IP |
| `POST /api/appointments` | 10/hour/patient |
