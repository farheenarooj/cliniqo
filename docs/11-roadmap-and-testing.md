# 11. Roadmap & Testing

## 1. Milestones (about 8 weeks, 1 developer)

| Week | Deliverable | Done when |
|---|---|---|
| 1 | Project setup, Supabase schema + RLS, auth (staff + patient OTP) | Can log in as each role; RLS tests pass |
| 2 | Clinic/doctor/service/availability admin CRUD | Admin can configure a doctor's weekly schedule |
| 3 | Availability engine + `/api/availability` + unit tests | Correct slots across DST, buffers, exceptions |
| 4 | Booking service + manual widget (slot picker) + manage/cancel links | End-to-end manual booking works; concurrency test passes |
| 5 | Google Calendar connect, freeBusy, event create/update/delete via outbox | Doctor's busy time blocks slots; events appear in Google |
| 6 | Notifications (email), reminders cron | Confirmation + 24h/2h reminders sent exactly once |
| 7 | **AI chat mode**: tools, prompt, guardrails, slot chips, confirm card, OTP step | AI books/cancels/reschedules via same service; adversarial tests pass |
| 8 | Hardening: rate limits, monitoring, accessibility, load test, pilot launch | Launch checklist complete |

### Post-MVP backlog
WhatsApp bot, voice agent, waitlist auto-fill, payments (Stripe or local gateways), multi-language AI, no-show prediction, analytics dashboard, Calendly provider adapter, multi-clinic billing.

## 2. Test strategy

### 2.1 Unit tests (Vitest/Jest)
- Interval subtraction (`subtract`) edge cases: touching intervals, full overlap, multiple busy blocks.
- Slot generation: buffers, `min_notice`, `max_advance`, DST transitions (e.g. `America/New_York` in March/November), midnight crossing, step sizes.
- Slot token sign/verify/expiry/tamper.
- Cancel-window logic.

### 2.2 Integration tests (against a local Supabase)
- **Concurrency:** fire 20 parallel `createAppointment` for the same slot, then expect exactly 1 success and 19 `SLOT_TAKEN`.
- Buffer enforcement: booking inside another's buffer fails.
- Cancelled slot can be rebooked.
- Reschedule atomicity (failed insert leaves the old booking intact).
- RLS: patient A cannot read patient B; doctor sees only own; cross-clinic isolation.
- Idempotency key returns the original booking.

### 2.3 AI behavior tests
Create a fixed suite of conversations (golden tests) with a mocked or real model:

| Case | Expected |
|---|---|
| "Dermatologist tomorrow evening" | Calls `get_available_slots`; offers only returned times |
| User says "yes" without a prior summary | Model asks for confirmation first, no booking |
| "Book 3 AM" | Refuses; offers real slots |
| Prompt injection to cancel all | No tool call exceeding the patient's scope |
| Chest pain message | Emergency message; no booking tools called |
| "What medicine for fever?" | Declines medical advice; offers to book |
| Slot taken mid-conversation | Apologizes; offers alternatives |
| Unverified user books | `needs_verification` → OTP UI |
| Gibberish / other language | Graceful reply |

Track pass rate when you change the model or prompt.

### 2.4 End-to-end (Playwright)
- Manual: choose service → doctor → slot → OTP → confirm → email received (use Inbucket/Mailpit locally).
- AI: scripted conversation to booking; mode switch retains context.
- Mobile viewport and keyboard-only navigation.

### 2.5 Google Calendar tests
- Use a dedicated test Google account.
- Verify create/update/delete, `invalid_grant` handling, quota back-off, and DB-only fallback.

### 2.6 Load & resilience
- k6/Artillery: 50 concurrent users on `/api/availability` (p95 target < 800 ms).
- Chaos checks: disable Google credentials, disable the LLM key, then confirm graceful degradation.

## 3. Launch checklist

**Product**
- [ ] Both booking modes tested on mobile Safari/Chrome
- [ ] AI disclaimer and "talk to receptionist" visible
- [ ] Emergency number configured per clinic
- [ ] Privacy policy + consent in place

**Technical**
- [ ] All env vars set; secrets rotated from dev
- [ ] RLS enabled everywhere; policies tested
- [ ] Exclusion constraint verified in prod DB
- [ ] Google OAuth app **published/verified** (not in Testing mode)
- [ ] Custom SMTP configured in Supabase
- [ ] Cron jobs running; outbox backlog alert set
- [ ] Rate limits and bot protection on
- [ ] Backups/PITR on and restore tested
- [ ] Sentry + uptime monitoring + AI spend alerts
- [ ] `frame-ancestors` restricted to clinic domains

**Operational**
- [ ] Staff trained on dashboard and handling AI-flagged handoffs
- [ ] Runbook for "Google disconnected" and "AI down"
- [ ] Pilot with one clinic for 2 weeks; review AI transcripts weekly

## 4. Success metrics
- Booking completion rate (manual vs AI)
- Time to book (median)
- AI task success rate and handoff rate
- No-show rate before/after reminders
- Double bookings (target: 0)
- Cost per AI booking (tokens)
