# 01. Product Requirements

## 1. Goals
- Let patients book, reschedule, and cancel appointments in under a minute.
- Offer a conversational AI path without making it mandatory.
- Reduce receptionist workload and no-shows.

## 2. Users & roles

| Role | Description | Permissions |
|---|---|---|
| Patient | Books for self (guest or registered) | Own appointments only |
| Receptionist | Staff at a clinic | Manage all appointments in own clinic |
| Doctor | Provider | View own schedule, manage own availability |
| Clinic admin | Owner/manager | Everything in own clinic, incl. doctors, services, settings |
| Super admin | You (SaaS operator) | Cross-clinic (if multi-tenant) |

## 3. Functional requirements

### 3.1 Patient booking widget (embedded on clinic website)
- **FR-1:** Widget opens with two options: **"Choose a slot"** and **"Book with AI"**.
- **FR-2 (manual):** Select service → doctor (or "any available") → date → slot → patient details → confirm.
- **FR-3 (AI):** Free-text chat; AI asks follow-ups, shows slot options as tappable buttons, summarizes, asks for explicit confirmation, then books.
- **FR-4:** User can switch between modes at any time without losing selections.
- **FR-5:** Identity verification via OTP (email, optionally phone) before a booking is finalized.
- **FR-6:** Confirmation screen + email (and optional SMS/WhatsApp) with add-to-calendar link and manage link.
- **FR-7:** Reschedule and cancel via secure link or logged-in account, respecting the cancellation window.

### 3.2 Staff dashboard
- **FR-8:** Calendar/list view of appointments with filters (doctor, status, date).
- **FR-9:** Create, edit, cancel appointments on behalf of patients.
- **FR-10:** Manage doctors, services (name, duration, buffer, price), weekly availability, leaves/exceptions.
- **FR-11:** Connect a doctor's Google Calendar (OAuth).
- **FR-12:** View AI conversation transcripts linked to bookings (audit).

### 3.3 Calendar sync
- **FR-13:** Confirmed bookings create an event on the doctor's Google Calendar; reschedule/cancel update or delete it.
- **FR-14:** Busy time on the doctor's Google Calendar blocks slots in the booking engine.

### 3.4 Notifications
- **FR-15:** Confirmation, 24h reminder, 2h reminder, cancellation/reschedule notices.

## 4. Non-functional requirements
- **Correctness:** zero double bookings under concurrent requests.
- **Performance:** slot lookup p95 < 800 ms; first AI token < 2 s.
- **Availability:** graceful degradation. If Google Calendar or the AI is down, manual booking still works.
- **Security/privacy:** see [09](09-security-and-compliance.md).
- **Accessibility:** WCAG 2.1 AA for the widget.
- **Mobile-first** responsive widget.

## 5. Appointment lifecycle

```
pending ──► confirmed ──► completed
   │            │
   │            ├──► cancelled
   │            ├──► no_show
   └──► expired └──► rescheduled (old row) → new confirmed row
```

## 6. User stories
- *As a patient,* I want to see only slots that are truly free so I don't get a "sorry, taken" later.
- *As a patient,* I want to type "next Tuesday morning with Dr. Khan" and get options.
- *As a receptionist,* I want AI bookings to appear exactly like manual ones.
- *As a doctor,* I want my personal Google Calendar events to block patient slots.
- *As an admin,* I want to see which bookings came from AI vs manual.

## 7. Scope

**MVP (in):** widget with both modes, one clinic (multi-clinic-ready schema), Google Calendar sync, email notifications, admin dashboard basics.

**Later (out of MVP):** WhatsApp bot, voice agent, payments, waitlist auto-fill, multi-language AI, analytics.

## 8. Out of scope / explicit limits
- The AI **does not** diagnose or give medical advice.
- No storing of medical records. Only scheduling data and a short free-text "reason for visit".
