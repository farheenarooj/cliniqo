# 02. Architecture

## 1. High-level diagram

```
                ┌───────────────────────────────────────────┐
                │         Clinic website (any site)          │
                │   <script> embed or iframe → /widget       │
                └───────────────┬───────────────────────────┘
                                │
                ┌───────────────▼───────────────────────────┐
                │          Next.js app on Vercel             │
                │  ┌──────────────┐   ┌───────────────────┐  │
                │  │ Widget UI     │   │ Admin dashboard    │  │
                │  │ (slots | AI)  │   │ (staff)            │  │
                │  └──────┬───────┘   └─────────┬─────────┘  │
                │         │  Route Handlers (Node runtime)   │
                │  ┌──────▼──────────────────────▼─────────┐  │
                │  │            Service layer               │  │
                │  │  bookingService  availabilityService   │  │
                │  │  calendarService notificationService   │  │
                │  └──────┬───────────────┬────────────────┘  │
                │         │               │                   │
                │  ┌──────▼─────┐  ┌──────▼──────────┐        │
                │  │ AI agent    │  │ REST API         │        │
                │  │ /api/chat   │  │ /api/*           │        │
                │  └──────┬─────┘  └──────────────────┘        │
                └─────────┼───────────────┬───────────────────┘
                          │               │
          ┌───────────────▼──┐   ┌────────▼─────────┐   ┌──────────────────┐
          │ LLM provider      │   │ Supabase          │   │ Google Calendar   │
          │ (tool calling)    │   │ Postgres + Auth   │   │ API (OAuth)       │
          └──────────────────┘   └──────────────────┘   └──────────────────┘
                                          ▲
                                  Vercel Cron (reminders, token refresh,
                                  calendar watch renewal)
```

## 2. Key architectural decisions

| Decision | Rationale |
|---|---|
| **Single Next.js repo**, Node.js runtime in Route Handlers | Simplest deploy on Vercel; you still write "Node.js backend" code. Use `export const runtime = 'nodejs'` on routes using Google/Supabase service role. |
| **Framework-independent service layer** in `src/server/` | If you outgrow Vercel functions, move to Express/Fastify with minimal change. |
| **Postgres exclusion constraint** for overlap | Concurrency-safe regardless of how many app instances run. |
| **AI = tool-calling client of the service layer** | AI cannot do anything a normal API user can't. |
| **Server-injected identity** | `patient_id`/`clinic_id` come from the session, never from model arguments. |
| **Google Calendar as mirror + busy source** | DB stays authoritative; calendar outages don't block booking. |
| **Async side-effects** (calendar write, emails) | Booking succeeds first; side-effects are retried via an outbox table. |

## 3. Recommended folder structure

```
clinic-booking/
├─ src/
│  ├─ app/
│  │  ├─ (public)/widget/page.tsx        # embeddable widget
│  │  ├─ (public)/manage/[token]/page.tsx# reschedule / cancel
│  │  ├─ (dashboard)/dashboard/...       # staff UI
│  │  └─ api/
│  │     ├─ clinics/[id]/doctors/route.ts
│  │     ├─ availability/route.ts
│  │     ├─ appointments/route.ts
│  │     ├─ appointments/[id]/route.ts
│  │     ├─ chat/route.ts                # AI endpoint (streaming)
│  │     ├─ auth/otp/request/route.ts
│  │     ├─ auth/otp/verify/route.ts
│  │     ├─ google/connect/route.ts
│  │     ├─ google/callback/route.ts
│  │     ├─ google/webhook/route.ts
│  │     └─ cron/{reminders,outbox,renew-watch}/route.ts
│  ├─ components/
│  │  ├─ widget/{ModeSwitch,SlotPicker,ChatPanel,SlotChips,ConfirmCard}.tsx
│  │  └─ ui/                              # shadcn
│  ├─ server/
│  │  ├─ services/{booking,availability,calendar,notification,patient}.ts
│  │  ├─ ai/{agent.ts,tools.ts,prompt.ts,guardrails.ts}
│  │  ├─ db/{supabaseAdmin.ts,queries.ts}
│  │  ├─ google/{oauth.ts,client.ts,freebusy.ts,events.ts}
│  │  └─ lib/{time.ts,errors.ts,ratelimit.ts,crypto.ts,validation.ts}
│  └─ types/
├─ supabase/
│  ├─ migrations/
│  └─ seed.sql
├─ docs/                                  # these md files
├─ vercel.json                            # cron schedule
└─ .env.local
```

## 4. Data flows

### 4.1 Manual booking
1. Widget calls `GET /api/availability?doctorId&serviceId&from&to`.
2. `availabilityService` computes slots (see [04](04-booking-engine.md)).
3. Patient picks slot, verifies email OTP, submits `POST /api/appointments`.
4. `bookingService.create()` runs the insert in a transaction. Overlap triggers `SLOT_TAKEN` (409).
5. Row inserted to `outbox` → cron/worker creates the Google event + sends email.

### 4.2 AI booking
1. Widget streams to `POST /api/chat` with the message history.
2. Server builds the system prompt and tool list; **injects** `clinicId` and the verified `patientId` (if any) into tool executors.
3. Model calls `search_doctors` → `get_available_slots` → shows slot chips.
4. Patient clicks a chip (or says "5:30"); model summarizes and asks for "yes".
5. Model calls `book_appointment({ slotToken })`. The server validates the **slot token** and calls the same `bookingService.create()`.
6. Result streams back as a confirmation card.

### 4.3 Google Calendar → availability
`availabilityService` calls Google **freeBusy** (cached ~60 s) for the doctor's connected calendar and subtracts busy intervals.

## 5. Caching & performance
- Cache freeBusy per `(doctorId, day)` for 30–60 s (Vercel KV/Upstash or in-memory per request for MVP).
- Slot computation is pure CPU over small data. Fetch rules + existing appointments in two queries.
- Use Supabase connection pooler (port 6543) for serverless.

## 6. Failure modes

| Failure | Behavior |
|---|---|
| Google API down | Availability falls back to DB-only; show no warning to patient; log + alert staff. |
| LLM down / slow | Chat shows "AI unavailable, use Choose a slot" and switches mode. |
| Calendar write fails | Appointment stays confirmed; outbox retries with backoff; admin alert after N failures. |
| Overlap on insert | 409 `SLOT_TAKEN`; UI/AI refetches slots and offers alternatives. |
