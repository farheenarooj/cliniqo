# 04. Booking Engine

Shared by the manual UI, the AI agent, and the staff dashboard.

## 1. Services

| Service | Responsibility |
|---|---|
| `availabilityService.getSlots()` | Compute free slots for a doctor/service/date range |
| `bookingService.create()` | Validate + insert appointment (idempotent, concurrency-safe) |
| `bookingService.reschedule()` | Cancel-and-rebook atomically |
| `bookingService.cancel()` | Enforce cancel window, update status, enqueue calendar delete |

## 2. Slot generation algorithm

Inputs: `doctorId`, `serviceId`, `fromDate`, `toDate` (clinic-local dates).

```
1. Load clinic (timezone, min_notice, max_advance), service (duration, buffer).
2. Clamp range: earliest = now + min_notice; latest = now + max_advance_days.
3. For each local date in range:
     a. Expand availability_rules for that weekday into windows
        (build with the clinic time zone so DST is handled).
     b. Add 'extra' exceptions overlapping the date.
4. Subtract:
     - 'block' exceptions
     - active appointments (use starts_at → blocked_until)
     - Google Calendar busy intervals (freeBusy)
5. Slice each remaining window into slots every `step` minutes
   (step = duration, or a clinic-configured grid like 15/30).
   A slot [s, s+duration) is valid only if [s, s+duration+buffer)
   fits fully inside a free window.
6. Drop slots earlier than `earliest`.
7. Return slots as UTC ISO strings + display label in clinic time zone.
```

### Reference implementation (Luxon)

```ts
// src/server/services/availability.ts
import { DateTime, Interval } from "luxon";

type Win = Interval;

export async function getSlots(opts: {
  doctorId: string; serviceId: string; from: string; to: string; // YYYY-MM-DD
}) {
  const { clinic, service, rules, exceptions, appts } = await loadData(opts);
  const zone = clinic.timezone;
  const now = DateTime.now().setZone(zone);
  const earliest = now.plus({ minutes: clinic.min_notice_minutes });
  const latest = now.plus({ days: clinic.max_advance_days });

  const busy: Interval[] = [
    ...exceptions.filter(e => e.kind === "block").map(toInterval),
    ...appts.map(a => Interval.fromDateTimes(
      DateTime.fromISO(a.starts_at), DateTime.fromISO(a.blocked_until))),
    ...(await getGoogleBusy(opts.doctorId, opts.from, opts.to)),
  ];

  const step = service.duration_minutes;           // or clinic grid
  const need = service.duration_minutes + service.buffer_minutes;
  const slots: { startsAt: string; label: string }[] = [];

  for (let d = DateTime.fromISO(opts.from, { zone });
       d <= DateTime.fromISO(opts.to, { zone }); d = d.plus({ days: 1 })) {

    const weekday = d.weekday % 7;                 // Luxon Mon=1..Sun=7 → 0=Sun
    let windows: Win[] = rules.filter(r => r.weekday === weekday).map(r => {
      const [sh, sm] = r.start_time.split(":").map(Number);
      const [eh, em] = r.end_time.split(":").map(Number);
      return Interval.fromDateTimes(
        d.set({ hour: sh, minute: sm }), d.set({ hour: eh, minute: em }));
    });

    windows = subtract(windows, busy);             // implement interval subtraction

    for (const w of windows) {
      for (let s = w.start!; s.plus({ minutes: need }) <= w.end!; s = s.plus({ minutes: step })) {
        if (s < earliest || s > latest) continue;
        slots.push({ startsAt: s.toUTC().toISO()!, label: s.toFormat("ccc d LLL, h:mm a") });
      }
    }
  }
  return slots;
}
```

> `subtract(windows, busy)` splits each window around any overlapping busy interval. Write unit tests for it (see [11](11-roadmap-and-testing.md)). Prefer the `luxon` or `date-fns-tz` libraries; do not do manual UTC-offset math.

### "Any available doctor"
Run `getSlots` for every doctor offering the service and merge by start time, keeping a `doctorId` per slot (pick the doctor with the fewest bookings that day to balance load).

## 3. Creating an appointment (concurrency-safe)

```ts
// src/server/services/booking.ts
export async function createAppointment(input: {
  clinicId: string; doctorId: string; serviceId: string; patientId: string;
  startsAt: string; reason?: string; source: "manual" | "ai" | "staff";
  conversationId?: string; idempotencyKey?: string;
}) {
  // 1. Re-validate that startsAt is a legitimate slot (never trust the client or the AI)
  const slots = await getSlots({ doctorId: input.doctorId, serviceId: input.serviceId,
    from: toLocalDate(input.startsAt), to: toLocalDate(input.startsAt) });
  if (!slots.some(s => s.startsAt === normalizeIso(input.startsAt)))
    throw new AppError("SLOT_UNAVAILABLE", 409);

  // 2. Anti-abuse: cap active future bookings per patient (e.g. 3)
  await assertPatientQuota(input.patientId);

  // 3. Insert via RPC; the DB exclusion constraint is the final arbiter
  const { token, hash } = newManageToken();
  const { data, error } = await supabaseAdmin.rpc("create_appointment", {
    p_clinic: input.clinicId, p_doctor: input.doctorId, p_service: input.serviceId,
    p_patient: input.patientId, p_starts: input.startsAt, p_reason: input.reason ?? null,
    p_source: input.source, p_token_hash: hash, p_conversation: input.conversationId ?? null,
  });
  if (error?.code === "23P01") throw new AppError("SLOT_TAKEN", 409);
  if (error) throw error;
  return { appointment: data, manageToken: token };
}
```

**Idempotency:** accept an `Idempotency-Key` header on `POST /api/appointments` and store it (unique index) so a double-click or network retry returns the original booking.

## 4. Slot tokens (for the AI path)

To stop the model from "inventing" times, `get_available_slots` returns each slot with a short-lived signed **slot token**:

```ts
// token = HMAC({doctorId, serviceId, startsAt, clinicId, exp: now+10min})
```

`book_appointment` accepts **only** a `slotToken`. The server verifies the signature and expiry, so the model can only book something your API offered.

## 5. Reschedule & cancel
- **Cancel:** allowed if `now < starts_at - cancel_window_hours` for patients (staff can override). Set `status='cancelled'`, enqueue `gcal_delete` and email.
- **Reschedule:** in one transaction: insert the new appointment (the overlap guard runs), then cancel the old one. If the insert fails, nothing changes.
- **Manage links:** emailed link `/manage/<token>`; the server hashes the token and compares it to `manage_token_hash`. Tokens are long, random, and single-appointment.

## 6. Time zones
- Store UTC. Clinic has an IANA zone. Patients' browsers show times **in the clinic's zone** with a label ("5:30 PM PKT") to avoid confusion.
- Build availability windows in the clinic zone **per date** so DST shifts are correct.
- The AI prompt includes "Today is {date} in {zone}" so "tomorrow evening" resolves correctly.

## 7. Pending holds (optional)
For payment-gated bookings, create `pending` appointments that expire after N minutes (cron sets `expired`). Pending rows still block the slot through the exclusion constraint.
