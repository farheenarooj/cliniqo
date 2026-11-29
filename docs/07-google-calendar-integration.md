# 07. Google Calendar Integration

## 1. What Google Calendar does here

1. **Reads** the doctor's busy time so personal events block patient slots (freeBusy).
2. **Writes** confirmed appointments as events on the doctor's calendar (create/update/delete).
3. *(Optional)* **Listens** for changes via push notifications to refresh availability.

The database stays the source of truth; Google is a mirror and a busy-time source.

## 2. Auth model: per-doctor OAuth (recommended)

| Option | Pros | Cons |
|---|---|---|
| **Per-doctor OAuth 2.0** (offline access) | Each doctor uses their own calendar; real busy time; revocable | Doctors must click "Connect Google" once |
| Shared clinic calendar via service account | No consent step | Doesn't read doctors' personal calendars; one calendar to manage |
| Google Workspace domain-wide delegation | Seamless for orgs | Requires Workspace admin; complex |

Use **per-doctor OAuth** for the MVP.

## 3. Google Cloud setup

1. Create a project in Google Cloud Console → enable **Google Calendar API**.
2. Configure the **OAuth consent screen** (External, add app name, privacy policy URL, support email).
3. Create **OAuth Client ID** → Web application.
   - Authorized redirect URI: `https://yourapp.com/api/google/callback` (plus `http://localhost:3000/api/google/callback` for dev).
4. Scopes (request the least needed):
   - `https://www.googleapis.com/auth/calendar.events`: create/edit events
   - `https://www.googleapis.com/auth/calendar.freebusy`: read busy time
   - (Or the narrower `calendar.events.owned` if sufficient; verify current scope names in Google's docs.)
5. While in "Testing" mode refresh tokens expire quickly (about 7 days) and only test users can connect. **Publish the app** (and complete Google's verification if using sensitive scopes) before real launch.

## 4. Connect flow

```ts
// /api/google/connect  → redirect
const url = oauth2.generateAuthUrl({
  access_type: "offline",          // get a refresh token
  prompt: "consent",               // ensure refresh token is returned
  scope: SCOPES,
  state: signState({ doctorId, userId }),   // CSRF protection, verified in callback
});

// /api/google/callback
const { tokens } = await oauth2.getToken(code);
await supabaseAdmin.from("google_connections").upsert({
  doctor_id,
  google_email,
  refresh_token_enc: encrypt(tokens.refresh_token!),   // AES-256-GCM, key from env
  access_token_enc: encrypt(tokens.access_token!),
  access_token_expires_at: new Date(tokens.expiry_date!),
});
```

**Token storage:** encrypt refresh tokens with AES-256-GCM using a key in `TOKEN_ENCRYPTION_KEY` (Vercel env). Never expose them to the client. No RLS policy on this table.

## 5. Free/busy

```ts
import { google } from "googleapis";

export async function getGoogleBusy(doctorId: string, timeMin: string, timeMax: string) {
  const auth = await authClientFor(doctorId);       // refreshes access token as needed
  if (!auth) return [];                             // not connected → DB only
  try {
    const cal = google.calendar({ version: "v3", auth });
    const { data } = await cal.freebusy.query({
      requestBody: { timeMin, timeMax, items: [{ id: "primary" }] },
    });
    return (data.calendars?.primary?.busy ?? []).map(b =>
      Interval.fromDateTimes(DateTime.fromISO(b.start!), DateTime.fromISO(b.end!)));
  } catch (e) {
    await markConnectionError(doctorId, e);         // e.g. invalid_grant → revoked
    return [];                                      // graceful degradation
  }
}
```

Cache results briefly (30–60 s). **Important:** since your own appointment events are also on the calendar, they appear as busy in freeBusy. That is fine (double subtraction is harmless), but make sure cancelled appointments' events are actually deleted.

## 6. Creating / updating / deleting events

```ts
await cal.events.insert({
  calendarId: "primary",
  requestBody: {
    summary: `${service.name}: ${patient.firstName}`,        // keep PHI minimal
    description: `Booking #${appt.id.slice(0, 8)}\nManage: ${dashboardUrl}`,
    start: { dateTime: appt.starts_at, timeZone: clinic.timezone },
    end:   { dateTime: appt.ends_at,   timeZone: clinic.timezone },
    extendedProperties: { private: { appointmentId: appt.id } },
    reminders: { useDefault: true },
  },
});
```
Save the returned `id` into `appointments.google_event_id`. Use `events.patch` for reschedule and `events.delete` for cancel.

**Privacy choices**
- Put only first name + service in the title (no diagnosis/reason).
- **Don't add the patient as an attendee** by default; Google's invitations expose the doctor's email and bypass your notification templates. Send your own email with an `.ics`/"Add to Google Calendar" link instead. (If you want patient invites, use `sendUpdates: "all"` and attendees, as an opt-in.)

## 7. Outbox & retries
Calendar writes run from the `outbox` table via `/api/cron/outbox`:
- Exponential backoff (1m, 5m, 30m, 2h, then alert).
- Idempotent: if `google_event_id` already exists, patch instead of insert. Use `extendedProperties.private.appointmentId` to look up orphans.
- Quota errors (403 `rateLimitExceeded`, 429): back off and retry.

## 8. Push notifications (optional, phase 2)

To react when a doctor edits their calendar:
1. `events.watch` with `address = https://yourapp.com/api/google/webhook`, a unique `id`, and a secret `token`.
2. The webhook receives a header-only ping (`X-Goog-Channel-ID`, `X-Goog-Resource-State`). Verify the channel/token, then do an incremental `events.list` with `syncToken` to see what changed (invalidate freeBusy cache).
3. Channels **expire** (typically within days to weeks). Renew daily via `/api/cron/renew-watch`.
4. The webhook URL must be public HTTPS (Vercel provides this).

For MVP you can skip this: a 30–60 s cache already keeps availability fresh enough.

## 9. Edge cases
- **Doctor moves/deletes the event in Google:** don't auto-cancel the patient's booking. Flag it in the dashboard for the receptionist.
- **`invalid_grant` (token revoked/expired):** mark connection `revoked`, notify the doctor, fall back to DB-only availability.
- **Multiple calendars:** let the doctor pick which calendars count as busy (`calendarList.list`), store IDs in `google_connections`.
- **All-day events:** treat as busy only if the doctor opts in (often "free" birthday events).
- **Time zones:** always send `timeZone` with `dateTime`.
