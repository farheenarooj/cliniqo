# 08. Calendly API Evaluation

**Question:** Can we use the Calendly API instead of building our own availability and booking logic?

**Short answer:** Yes, it is technically possible today, but it is **not recommended as the core** of this product. It is a reasonable *optional integration* for clinics that already use Calendly.

> Calendly's API platform is changing quickly. Verify plan requirements, pricing, and endpoint details at https://developer.calendly.com before committing.

## 1. What Calendly offers now

Historically, Calendly's API could read data and manage webhooks but could not create bookings. Booking meant sending users to Calendly's hosted page or an embed. That has changed: Calendly has a **Scheduling API** with these main endpoints:

| Endpoint | Purpose |
|---|---|
| `GET /event_type_available_times` | Fetch open times for an event type (limited to a 7-day window per request) |
| `POST /invitees` | Create a booking for an invitee at a given UTC `start_time`, with no redirect, iframe, or Calendly UI |
| `GET /scheduled_events`, webhooks | Read bookings and receive `invitee.created` / `invitee.canceled` events |

Calendly also publishes an **MCP server** for AI assistants. Their docs describe an AI-agent flow: map the user's intent to an event type, fetch available times, then `POST /invitees`.

The Create Event Invitee endpoint is documented as requiring a **paid Calendly plan**.

## 2. How it would work in our system

```
Patient ─► Widget ─► our API ─► Calendly API (available times / create invitee)
                          │
                          └─► Supabase (mirror of bookings via webhooks)
```

Each doctor would need a Calendly account (or you manage them via an organization), one **event type per service**, and OAuth to act for them.

## 3. Comparison

| Criteria | Own engine (Supabase + Google Calendar) | Calendly API as core |
|---|---|---|
| Availability logic | Fully custom (services, buffers, multi-doctor, "any doctor") | Defined by each Calendly user's event types/schedules |
| Cost | Supabase + Vercel + Google (free API) | **Paid Calendly seat per doctor** (plan requirement for booking endpoint) |
| Double-booking guard | Postgres exclusion constraint (you control it) | Calendly's internal logic (you can't add DB-level guarantees) |
| Multi-clinic SaaS | Natural: your tenancy model | Awkward: every clinic needs Calendly accounts/seats, OAuth per user |
| Data ownership | All in your DB | Split across Calendly and your DB |
| Patient privacy/PHI | You control storage & vendors | Another vendor holds patient names/emails (check BAA availability) |
| Branding/UX | 100% yours | Native-feeling via API, but Calendly emails/reminders/branding may apply |
| AI booking | Your tools → your service layer | AI tools → Calendly endpoints (works, per their docs) |
| Rate limits & outages | Yours | Dependent on Calendly (outage = no booking) |
| Time to MVP | Longer (build slot engine) | Shorter for a single-doctor clinic |
| Clinic-specific rules (cancel windows, quotas, receptionist booking) | Easy | Limited to what Calendly supports |
| Lock-in | None | High |

## 4. Verdict

**Do not build the product on Calendly** because:
1. **Cost scales per doctor** and you'd be reselling someone else's SaaS seats.
2. **Healthcare data** (patient names/emails/reasons) would flow through another vendor, adding compliance work.
3. **Your differentiators** (two booking modes, AI, clinic rules, receptionist tools) need control over availability and booking logic.
4. **Multi-doctor / multi-clinic** modeling is natural in your own schema and awkward in Calendly.

The effort you'd save (slot generation, about 1 to 2 weeks) is smaller than the constraints you'd take on. Google Calendar already covers the "doctor's real-life busy time" requirement.

## 5. When Calendly *does* make sense

- **A single clinic or doctor who already runs on Calendly** and wants the AI chat on top. Build an *adapter* (see below).
- **A fast prototype/demo** to validate the AI chat before building the engine.
- **Offering it as an optional "Calendly provider"** for customers who insist on it.

## 6. Recommended: provider abstraction (keeps the door open)

Design the service layer around an interface so Calendly can be added later without touching the UI or AI:

```ts
// src/server/providers/types.ts
export interface SchedulingProvider {
  getSlots(q: { doctorId: string; serviceId: string; from: string; to: string }): Promise<Slot[]>;
  book(input: BookInput): Promise<Appointment>;
  cancel(appointmentId: string): Promise<void>;
  reschedule(appointmentId: string, newStart: string): Promise<Appointment>;
}

// Implementations
//  - NativeProvider   (Supabase + Google Calendar) ← default, built in this project
//  - CalendlyProvider (Calendly Scheduling API)    ← optional, later
```

Choose the provider per clinic (`clinics.scheduling_provider`). Both the manual UI and the AI tools call `SchedulingProvider`, so adding Calendly later is an adapter task of roughly 1 to 2 weeks.

## 7. If you do build the Calendly adapter

1. Register an OAuth app in the Calendly developer portal; each doctor connects once.
2. Map `services.calendly_event_type_uri` and `doctors.calendly_user_uri`.
3. `getSlots`: call `event_type_available_times` in 7-day chunks, merge.
4. `book`: `POST /invitees` with `event_type`, `start_time` (UTC, trailing `Z`), invitee `name`, `email`, `timezone`.
5. Subscribe to webhooks (`invitee.created`, `invitee.canceled`) to mirror bookings into `appointments` so the dashboard stays unified.
6. Handle errors (slot gone, plan limits) by mapping to your `SLOT_TAKEN` code.
7. Confirm a BAA/data-processing agreement with Calendly if you handle regulated patient data.

## 8. Decision record

| Item | Decision |
|---|---|
| Core scheduling | Native engine (Supabase + Google Calendar) |
| Calendly | Not in MVP; keep a provider interface; revisit on customer demand |
| Revisit when | A paying clinic requires Calendly, or you need a quick demo |
