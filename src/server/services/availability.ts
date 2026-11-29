import { DateTime, Interval } from "luxon";
import type {
  Appointment,
  AvailabilityException,
  AvailabilityRule,
  Clinic,
  Service,
  TimeSlot,
} from "@/types";
import { getAvailabilityData, getClinicCatalog } from "@/server/db/dataSource";
import { AppError } from "@/server/lib/errors";
import { subtractIntervals } from "@/server/lib/time";

export interface ComputeSlotsInput {
  clinic: Clinic;
  service: Service;
  doctorId: string;
  doctorName?: string;
  rules: AvailabilityRule[];
  exceptions: AvailabilityException[];
  appointments: Appointment[];
  googleBusy?: Interval[];
  from: string; // YYYY-MM-DD in clinic timezone
  to: string; // YYYY-MM-DD in clinic timezone
  now?: DateTime;
}

/**
 * Pure slot computation engine (testable without DB).
 * Follows docs/04-booking-engine.md.
 */
export function computeSlotsForDoctor(input: ComputeSlotsInput): TimeSlot[] {
  const {
    clinic,
    service,
    doctorId,
    doctorName,
    rules,
    exceptions,
    appointments,
    googleBusy = [],
    from,
    to,
  } = input;

  const zone = clinic.timezone;
  const now = (input.now ?? DateTime.now()).setZone(zone);
  const earliest = now.plus({ minutes: clinic.min_notice_minutes });
  const latest = now.plus({ days: clinic.max_advance_days });

  const docRules = rules.filter((r) => r.doctor_id === doctorId);
  const docExceptions = exceptions.filter((e) => e.doctor_id === doctorId);
  const docAppts = appointments.filter((a) => a.doctor_id === doctorId);

  const busy: Interval[] = [
    ...docExceptions
      .filter((e) => e.kind === "block")
      .map((e) =>
        Interval.fromDateTimes(
          DateTime.fromISO(e.starts_at, { zone: "utc" }).setZone(zone),
          DateTime.fromISO(e.ends_at, { zone: "utc" }).setZone(zone)
        )
      ),
    ...docAppts.map((a) =>
      Interval.fromDateTimes(
        DateTime.fromISO(a.starts_at, { zone: "utc" }).setZone(zone),
        DateTime.fromISO(a.blocked_until, { zone: "utc" }).setZone(zone)
      )
    ),
    ...googleBusy,
  ];

  const extraIntervals = docExceptions
    .filter((e) => e.kind === "extra")
    .map((e) =>
      Interval.fromDateTimes(
        DateTime.fromISO(e.starts_at, { zone: "utc" }).setZone(zone),
        DateTime.fromISO(e.ends_at, { zone: "utc" }).setZone(zone)
      )
    );

  const step = service.duration_minutes;
  const need = service.duration_minutes + service.buffer_minutes;
  const slots: TimeSlot[] = [];

  const startDay = DateTime.fromISO(from, { zone }).startOf("day");
  const endDay = DateTime.fromISO(to, { zone }).startOf("day");

  if (!startDay.isValid || !endDay.isValid || endDay < startDay) {
    throw new AppError("VALIDATION_ERROR", 400, "Invalid date range.");
  }

  for (let d = startDay; d <= endDay; d = d.plus({ days: 1 })) {
    const weekday = d.weekday % 7; // Luxon Mon=1..Sun=7 -> 0=Sun
    const dayBounds = Interval.fromDateTimes(d, d.plus({ days: 1 }));

    let windows: Interval[] = docRules
      .filter((r) => r.weekday === weekday)
      .map((r) => {
        const [sh, sm] = r.start_time.split(":").map(Number);
        const [eh, em] = r.end_time.split(":").map(Number);
        return Interval.fromDateTimes(
          d.set({ hour: sh, minute: sm, second: 0, millisecond: 0 }),
          d.set({ hour: eh, minute: em, second: 0, millisecond: 0 })
        );
      })
      .filter((w) => w.isValid);

    for (const extra of extraIntervals) {
      const clipped = extra.intersection(dayBounds);
      if (clipped && clipped.isValid) {
        windows.push(clipped);
      }
    }

    windows = subtractIntervals(windows, busy);

    for (const w of windows) {
      for (
        let s = w.start!;
        s.plus({ minutes: need }) <= w.end!;
        s = s.plus({ minutes: step })
      ) {
        if (s < earliest || s > latest) continue;
        const endDt = s.plus({ minutes: service.duration_minutes });
        slots.push({
          doctorId,
          doctorName,
          serviceId: service.id,
          startsAt: s.toUTC().toISO()!,
          endsAt: endDt.toUTC().toISO()!,
          label: s.toFormat("ccc d LLL, h:mm a"),
          timeLabel: s.toFormat("h:mm a"),
          dateKey: s.toISODate()!,
        });
      }
    }
  }

  return slots;
}

export async function getSlots(opts: {
  clinicId: string;
  doctorId: string; // UUID or "any"
  serviceId: string;
  from: string; // YYYY-MM-DD
  to: string; // YYYY-MM-DD
  timeOfDay?: "morning" | "afternoon" | "evening" | "any";
}): Promise<{ timezone: string; slots: TimeSlot[] }> {
  const catalog = await getClinicCatalog(opts.clinicId);
  const offeringDoctorIds = catalog.doctorServices
    .filter((ds) => ds.service_id === opts.serviceId)
    .map((ds) => ds.doctor_id);

  const targetDoctors =
    opts.doctorId === "any"
      ? catalog.doctors.filter((d) => offeringDoctorIds.includes(d.id))
      : catalog.doctors.filter(
          (d) => d.id === opts.doctorId && offeringDoctorIds.includes(d.id)
        );

  if (targetDoctors.length === 0) {
    return { timezone: "Asia/Karachi", slots: [] };
  }

  const fromDt = DateTime.fromISO(opts.from, { zone: "utc" }).minus({ days: 1 });
  const toDt = DateTime.fromISO(opts.to, { zone: "utc" }).plus({ days: 2 });

  const { clinic, service, rules, exceptions, appointments } =
    await getAvailabilityData({
      clinicId: opts.clinicId,
      doctorIds: targetDoctors.map((d) => d.id),
      serviceId: opts.serviceId,
      rangeStartIso: fromDt.toISO()!,
      rangeEndIso: toDt.toISO()!,
    });

  // Validate max 14-day range per API spec
  const startDay = DateTime.fromISO(opts.from, { zone: clinic.timezone });
  const endDay = DateTime.fromISO(opts.to, { zone: clinic.timezone });
  if (endDay.diff(startDay, "days").days > 14) {
    throw new AppError("VALIDATION_ERROR", 400, "Date range cannot exceed 14 days.");
  }

  let allSlots: TimeSlot[] = [];

  if (opts.doctorId !== "any") {
    const doc = targetDoctors[0];
    allSlots = computeSlotsForDoctor({
      clinic,
      service,
      doctorId: doc.id,
      doctorName: doc.full_name,
      rules,
      exceptions,
      appointments,
      from: opts.from,
      to: opts.to,
    });
  } else {
    // Load-balance "any available" by picking the doctor with fewest bookings that day
    const byStartTime = new Map<string, TimeSlot & { load: number }>();
    const loadMap = new Map<string, number>();
    for (const a of appointments) {
      const dayKey = DateTime.fromISO(a.starts_at, { zone: "utc" })
        .setZone(clinic.timezone)
        .toISODate()!;
      const k = `${a.doctor_id}:${dayKey}`;
      loadMap.set(k, (loadMap.get(k) ?? 0) + 1);
    }

    for (const doc of targetDoctors) {
      const docSlots = computeSlotsForDoctor({
        clinic,
        service,
        doctorId: doc.id,
        doctorName: doc.full_name,
        rules,
        exceptions,
        appointments,
        from: opts.from,
        to: opts.to,
      });
      for (const s of docSlots) {
        const load = loadMap.get(`${doc.id}:${s.dateKey}`) ?? 0;
        const existing = byStartTime.get(s.startsAt);
        if (!existing || load < existing.load) {
          byStartTime.set(s.startsAt, { ...s, load });
        }
      }
    }

    allSlots = Array.from(byStartTime.values())
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
      .map((item) => ({
        doctorId: item.doctorId,
        doctorName: item.doctorName,
        serviceId: item.serviceId,
        startsAt: item.startsAt,
        endsAt: item.endsAt,
        label: item.label,
        timeLabel: item.timeLabel,
        dateKey: item.dateKey,
      }));
  }

  if (opts.timeOfDay && opts.timeOfDay !== "any") {
    allSlots = allSlots.filter((s) => {
      const hour = DateTime.fromISO(s.startsAt, { zone: "utc" })
        .setZone(clinic.timezone)
        .hour;
      if (opts.timeOfDay === "morning") return hour < 12;
      if (opts.timeOfDay === "afternoon") return hour >= 12 && hour < 17;
      if (opts.timeOfDay === "evening") return hour >= 17;
      return true;
    });
  }

  return { timezone: clinic.timezone, slots: allSlots };
}
