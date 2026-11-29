# Clinic Appointment Booking System: Documentation

A web app where patients book clinic appointments in **two ways** from one chat widget on the clinic website:

1. **Manual:** browse doctors, pick a service, choose from available slots.
2. **AI-assisted:** chat naturally ("I need a dermatologist tomorrow evening") and the AI books it.

Both paths call the **same booking service**, so rules, validation, and double-booking protection exist in one place.

## Tech stack

| Concern | Choice |
|---|---|
| Frontend | Next.js (App Router) + TypeScript + Tailwind + shadcn/ui |
| Backend | Node.js runtime via Next.js Route Handlers (service layer kept framework-independent) |
| Database | Supabase Postgres |
| Auth | Supabase Auth (email OTP / phone OTP, staff email+password) |
| Calendar | Google Calendar API (per-doctor OAuth) |
| AI | LLM with tool calling via Vercel AI SDK (provider configurable) |
| Hosting | Vercel (+ Vercel Cron for reminders) |

## Document index

| # | File | Contents |
|---|---|---|
| 01 | [Product Requirements](01-product-requirements.md) | Users, features, user stories, scope |
| 02 | [Architecture](02-architecture.md) | System design, folder structure, data flow |
| 03 | [Database Schema](03-database-schema.md) | SQL, constraints, RLS policies |
| 04 | [Booking Engine](04-booking-engine.md) | Slot generation, concurrency, time zones |
| 05 | [API Reference](05-api-reference.md) | REST endpoints, errors |
| 06 | [AI Chat Agent](06-ai-chat-agent.md) | Tools, system prompt, code, safety |
| 07 | [Google Calendar Integration](07-google-calendar-integration.md) | OAuth, free/busy, event sync |
| 08 | [Calendly Evaluation](08-calendly-evaluation.md) | Can we use Calendly? Verdict and options |
| 09 | [Security & Compliance](09-security-and-compliance.md) | Auth, RLS, privacy, HIPAA/GDPR notes |
| 10 | [Deployment & Environment](10-deployment-vercel.md) | Env vars, Vercel, cron, monitoring |
| 11 | [Roadmap & Testing](11-roadmap-and-testing.md) | Milestones, test plan, launch checklist |
| 12 | [UI / UX Design](12-ui-ux-design.md) | Minimal light shadcn UI, screens, copy, animations |

## Quick answer: can we use the Calendly API?

**Yes, it is technically possible, but we recommend against making it the core.** Calendly now has a Scheduling API (`POST /invitees`) that can book events without redirects or iframes, but it requires a paid Calendly plan and ties availability to Calendly users and event types. For a multi-doctor clinic product that needs its own services, buffers, and clinic rules, a Supabase + Google Calendar design is more flexible and cheaper. Details in [08](08-calendly-evaluation.md).

## Core design principles

1. **One booking service, many front doors.** UI, AI, and admin all call the same code.
2. **The database is the source of truth.** Google Calendar is a synced mirror plus a source of "busy" time.
3. **The AI never touches the database directly.** It only calls validated tools; patient identity comes from the server session, never from the model.
4. **Double-booking is prevented by Postgres**, not just application code.
5. **Store UTC, display in the clinic's time zone.**
