import { DateTime } from "luxon";
import type { Appointment, BookingSource } from "@/types";
import {
  countActiveFutureAppointments,
  findAppointmentById,
  findAppointmentByManageTokenHash,
  getClinicById,
  insertAppointmentRecord,
  updateAppointmentStatus,
} from "@/server/db/dataSource";
import { hashManageToken, newManageToken } from "@/server/lib/crypto";
import { AppError } from "@/server/lib/errors";
import { normalizeUtcIso, toLocalDate } from "@/server/lib/time";
import { getSlots } from "./availability";

const MAX_ACTIVE_BOOKINGS_PER_PATIENT = 3;

export async function createAppointment(input: {
  clinicId: string;
  doctorId: string;
  serviceId: string;
  patientId: string;
  startsAt: string;
  reason?: string;
  source: BookingSource;
  conversationId?: string;
  idempotencyKey?: string;
}): Promise<{ appointment: Appointment; manageToken: string }> {
  const clinic = await getClinicById(input.clinicId);
  const localDate = toLocalDate(input.startsAt, clinic.timezone);

  // 1. Re-validate that startsAt is a legitimate open slot
  const { slots } = await getSlots({
    clinicId: input.clinicId,
    doctorId: input.doctorId,
    serviceId: input.serviceId,
    from: localDate,
    to: localDate,
  });

  const targetIso = normalizeUtcIso(input.startsAt);
  if (!slots.some((s) => normalizeUtcIso(s.startsAt) === targetIso)) {
    throw new AppError("SLOT_UNAVAILABLE", 409, "That slot is no longer available.");
  }

  // 2. Anti-abuse: cap active future bookings per patient
  const activeCount = await countActiveFutureAppointments(input.patientId);
  if (activeCount >= MAX_ACTIVE_BOOKINGS_PER_PATIENT) {
    throw new AppError(
      "QUOTA_EXCEEDED",
      429,
      "Too many active bookings. Cancel one before booking another."
    );
  }

  // 3. Insert via atomic DB function / exclusion constraint
  const { token, hash } = newManageToken();
  const appointment = await insertAppointmentRecord({
    clinicId: input.clinicId,
    doctorId: input.doctorId,
    serviceId: input.serviceId,
    patientId: input.patientId,
    startsAt: targetIso,
    reason: input.reason,
    source: input.source,
    tokenHash: hash,
    conversationId: input.conversationId,
    idempotencyKey: input.idempotencyKey,
  });

  return { appointment, manageToken: token };
}

export async function getAppointmentByManageToken(
  token: string
): Promise<Appointment> {
  const hash = hashManageToken(token);
  const appt = await findAppointmentByManageTokenHash(hash);
  if (!appt) {
    throw new AppError("NOT_FOUND", 404, "Appointment not found.");
  }
  return appt;
}

export async function cancelAppointment(
  appointmentId: string,
  opts?: { byStaff?: boolean; reason?: string }
): Promise<Appointment> {
  const appt = await findAppointmentById(appointmentId);
  if (!appt) {
    throw new AppError("NOT_FOUND", 404, "Appointment not found.");
  }
  if (appt.status === "cancelled") {
    return appt;
  }

  if (!opts?.byStaff) {
    const clinic = await getClinicById(appt.clinic_id);
    const cutoff = DateTime.fromISO(appt.starts_at, { zone: "utc" }).minus({
      hours: clinic.cancel_window_hours,
    });
    if (DateTime.utc() >= cutoff) {
      throw new AppError(
        "CANCEL_WINDOW_PASSED",
        422,
        `Cannot cancel within ${clinic.cancel_window_hours} hours of the appointment.`
      );
    }
  }

  return updateAppointmentStatus(appt.id, {
    status: "cancelled",
    cancelled_at: new Date().toISOString(),
    cancel_reason: opts?.reason ?? null,
  });
}

export async function rescheduleAppointment(
  appointmentId: string,
  newStartsAt: string,
  opts?: { byStaff?: boolean }
): Promise<{ appointment: Appointment; manageToken: string }> {
  const oldAppt = await findAppointmentById(appointmentId);
  if (!oldAppt) {
    throw new AppError("NOT_FOUND", 404, "Appointment not found.");
  }

  if (!opts?.byStaff) {
    const clinic = await getClinicById(oldAppt.clinic_id);
    const cutoff = DateTime.fromISO(oldAppt.starts_at, { zone: "utc" }).minus({
      hours: clinic.cancel_window_hours,
    });
    if (DateTime.utc() >= cutoff) {
      throw new AppError(
        "CANCEL_WINDOW_PASSED",
        422,
        `Cannot reschedule within ${clinic.cancel_window_hours} hours of the appointment.`
      );
    }
  }

  // Insert new appointment first; if it fails (e.g. SLOT_TAKEN), old appointment stays intact.
  const created = await createAppointment({
    clinicId: oldAppt.clinic_id,
    doctorId: oldAppt.doctor_id,
    serviceId: oldAppt.service_id,
    patientId: oldAppt.patient_id,
    startsAt: newStartsAt,
    reason: oldAppt.reason ?? undefined,
    source: oldAppt.source,
    conversationId: oldAppt.conversation_id ?? undefined,
  });

  await updateAppointmentStatus(oldAppt.id, {
    status: "cancelled",
    cancelled_at: new Date().toISOString(),
    cancel_reason: "Rescheduled",
  });

  return created;
}
