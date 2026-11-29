import crypto from "node:crypto";
import { DateTime } from "luxon";
import type {
  Appointment,
  AvailabilityException,
  AvailabilityRule,
  BookingSource,
  Clinic,
  Doctor,
  Patient,
  Service,
} from "@/types";
import { AppError } from "@/server/lib/errors";
import { getSupabaseAdmin, isSupabaseConfigured } from "./supabaseAdmin";

// In-memory store for local development / demo before Supabase is connected.
const demoClinic: Clinic = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "City Care Clinic",
  slug: "city-care",
  timezone: "Asia/Karachi",
  min_notice_minutes: 60,
  max_advance_days: 60,
  cancel_window_hours: 4,
  brand_color: null,
  emergency_number: "1122",
  phone: "+92 21 3555 0140",
  scheduling_provider: "native",
};

const demoDoctors: Doctor[] = [
  {
    id: "22222222-2222-4222-8222-222222222201",
    clinic_id: demoClinic.id,
    full_name: "Dr. Ayesha Khan",
    specialty: "Dermatology",
    bio: "Consultant Dermatologist, 10 years clinical experience.",
    is_active: true,
  },
  {
    id: "22222222-2222-4222-8222-222222222202",
    clinic_id: demoClinic.id,
    full_name: "Dr. Bilal Ahmed",
    specialty: "General Medicine",
    bio: "Family and internal medicine physician.",
    is_active: true,
  },
  {
    id: "22222222-2222-4222-8222-222222222203",
    clinic_id: demoClinic.id,
    full_name: "Dr. Sara Malik",
    specialty: "Pediatrics",
    bio: "Pediatric care and routine child wellness.",
    is_active: true,
  },
];

const demoServices: Service[] = [
  {
    id: "33333333-3333-4333-8333-333333333301",
    clinic_id: demoClinic.id,
    name: "Dermatology Consultation",
    duration_minutes: 20,
    buffer_minutes: 5,
    price_minor: 350000,
    is_active: true,
  },
  {
    id: "33333333-3333-4333-8333-333333333302",
    clinic_id: demoClinic.id,
    name: "General Checkup",
    duration_minutes: 20,
    buffer_minutes: 5,
    price_minor: 250000,
    is_active: true,
  },
  {
    id: "33333333-3333-4333-8333-333333333303",
    clinic_id: demoClinic.id,
    name: "Pediatric Consultation",
    duration_minutes: 25,
    buffer_minutes: 5,
    price_minor: 300000,
    is_active: true,
  },
  {
    id: "33333333-3333-4333-8333-333333333304",
    clinic_id: demoClinic.id,
    name: "Follow-up Visit",
    duration_minutes: 15,
    buffer_minutes: 0,
    price_minor: 150000,
    is_active: true,
  },
];

const demoDoctorServices: Array<{ doctor_id: string; service_id: string }> = [
  { doctor_id: demoDoctors[0].id, service_id: demoServices[0].id },
  { doctor_id: demoDoctors[0].id, service_id: demoServices[3].id },
  { doctor_id: demoDoctors[1].id, service_id: demoServices[1].id },
  { doctor_id: demoDoctors[1].id, service_id: demoServices[3].id },
  { doctor_id: demoDoctors[2].id, service_id: demoServices[2].id },
  { doctor_id: demoDoctors[2].id, service_id: demoServices[3].id },
];

const demoRules: AvailabilityRule[] = [];
for (const doc of demoDoctors) {
  for (const weekday of [1, 2, 3, 4, 5]) {
    demoRules.push(
      {
        id: `${doc.id}-${weekday}-am`,
        doctor_id: doc.id,
        weekday,
        start_time: "09:00",
        end_time: "13:00",
      },
      {
        id: `${doc.id}-${weekday}-pm`,
        doctor_id: doc.id,
        weekday,
        start_time: "16:00",
        end_time: "20:00",
      }
    );
  }
  demoRules.push({
    id: `${doc.id}-6-am`,
    doctor_id: doc.id,
    weekday: 6,
    start_time: "10:00",
    end_time: "14:00",
  });
}

const demoExceptions: AvailabilityException[] = [];
const demoPatients: Patient[] = [];
const demoAppointments: Appointment[] = [];

export async function getClinicBySlug(slug: string): Promise<Clinic> {
  if (!isSupabaseConfigured()) {
    if (slug !== demoClinic.slug) {
      throw new AppError("NOT_FOUND", 404, "Clinic not found.");
    }
    return demoClinic;
  }
  const sb = getSupabaseAdmin();
  const { data, error } = await sb
    .from("clinics")
    .select("*")
    .eq("slug", slug)
    .single();
  if (error || !data) throw new AppError("NOT_FOUND", 404, "Clinic not found.");
  return data as Clinic;
}

export async function getClinicById(clinicId: string): Promise<Clinic> {
  if (!isSupabaseConfigured()) {
    if (clinicId !== demoClinic.id) {
      throw new AppError("NOT_FOUND", 404, "Clinic not found.");
    }
    return demoClinic;
  }
  const sb = getSupabaseAdmin();
  const { data, error } = await sb
    .from("clinics")
    .select("*")
    .eq("id", clinicId)
    .single();
  if (error || !data) throw new AppError("NOT_FOUND", 404, "Clinic not found.");
  return data as Clinic;
}

export async function getClinicCatalog(clinicId: string): Promise<{
  doctors: Doctor[];
  services: Service[];
  doctorServices: Array<{ doctor_id: string; service_id: string }>;
}> {
  if (!isSupabaseConfigured()) {
    return {
      doctors: demoDoctors.filter((d) => d.clinic_id === clinicId && d.is_active),
      services: demoServices.filter((s) => s.clinic_id === clinicId && s.is_active),
      doctorServices: demoDoctorServices,
    };
  }
  const sb = getSupabaseAdmin();
  const [docsRes, svcsRes] = await Promise.all([
    sb.from("doctors").select("*").eq("clinic_id", clinicId).eq("is_active", true),
    sb.from("services").select("*").eq("clinic_id", clinicId).eq("is_active", true),
  ]);
  if (docsRes.error) throw docsRes.error;
  if (svcsRes.error) throw svcsRes.error;
  const doctorIds = (docsRes.data ?? []).map((d: Doctor) => d.id);
  const dsRes =
    doctorIds.length > 0
      ? await sb.from("doctor_services").select("*").in("doctor_id", doctorIds)
      : { data: [], error: null };
  if (dsRes.error) throw dsRes.error;

  return {
    doctors: (docsRes.data ?? []) as Doctor[],
    services: (svcsRes.data ?? []) as Service[],
    doctorServices: (dsRes.data ?? []) as Array<{ doctor_id: string; service_id: string }>,
  };
}

export async function getAvailabilityData(opts: {
  clinicId: string;
  doctorIds: string[];
  serviceId: string;
  rangeStartIso: string;
  rangeEndIso: string;
}): Promise<{
  clinic: Clinic;
  service: Service;
  rules: AvailabilityRule[];
  exceptions: AvailabilityException[];
  appointments: Appointment[];
}> {
  if (!isSupabaseConfigured()) {
    const clinic = await getClinicById(opts.clinicId);
    const service = demoServices.find(
      (s) => s.id === opts.serviceId && s.clinic_id === opts.clinicId && s.is_active
    );
    if (!service) throw new AppError("NOT_FOUND", 404, "Service not found.");

    const rules = demoRules.filter((r) => opts.doctorIds.includes(r.doctor_id));
    const exceptions = demoExceptions.filter(
      (e) =>
        opts.doctorIds.includes(e.doctor_id) &&
        e.ends_at > opts.rangeStartIso &&
        e.starts_at < opts.rangeEndIso
    );
    const appointments = demoAppointments.filter(
      (a) =>
        opts.doctorIds.includes(a.doctor_id) &&
        (a.status === "pending" || a.status === "confirmed") &&
        a.blocked_until > opts.rangeStartIso &&
        a.starts_at < opts.rangeEndIso
    );
    return { clinic, service, rules, exceptions, appointments };
  }

  const sb = getSupabaseAdmin();
  const [clinic, svcRes, rulesRes, excRes, apptRes] = await Promise.all([
    getClinicById(opts.clinicId),
    sb
      .from("services")
      .select("*")
      .eq("id", opts.serviceId)
      .eq("clinic_id", opts.clinicId)
      .eq("is_active", true)
      .single(),
    sb.from("availability_rules").select("*").in("doctor_id", opts.doctorIds),
    sb
      .from("availability_exceptions")
      .select("*")
      .in("doctor_id", opts.doctorIds)
      .gt("ends_at", opts.rangeStartIso)
      .lt("starts_at", opts.rangeEndIso),
    sb
      .from("appointments")
      .select("*")
      .in("doctor_id", opts.doctorIds)
      .in("status", ["pending", "confirmed"])
      .gt("blocked_until", opts.rangeStartIso)
      .lt("starts_at", opts.rangeEndIso),
  ]);

  if (svcRes.error || !svcRes.data) {
    throw new AppError("NOT_FOUND", 404, "Service not found.");
  }
  if (rulesRes.error) throw rulesRes.error;
  if (excRes.error) throw excRes.error;
  if (apptRes.error) throw apptRes.error;

  return {
    clinic,
    service: svcRes.data as Service,
    rules: (rulesRes.data ?? []) as AvailabilityRule[],
    exceptions: (excRes.data ?? []) as AvailabilityException[],
    appointments: (apptRes.data ?? []) as Appointment[],
  };
}

export async function upsertPatient(input: {
  clinicId: string;
  fullName: string;
  email: string;
  phone?: string;
  emailVerified?: boolean;
}): Promise<Patient> {
  const emailNorm = input.email.trim().toLowerCase();
  if (!isSupabaseConfigured()) {
    const existing = demoPatients.find(
      (p) => p.clinic_id === input.clinicId && p.email === emailNorm
    );
    if (existing) {
      existing.full_name = input.fullName || existing.full_name;
      if (input.phone) existing.phone = input.phone;
      if (input.emailVerified) existing.email_verified_at = new Date().toISOString();
      return existing;
    }
    const created: Patient = {
      id: crypto.randomUUID(),
      clinic_id: input.clinicId,
      full_name: input.fullName,
      email: emailNorm,
      phone: input.phone ?? null,
      email_verified_at: input.emailVerified ? new Date().toISOString() : null,
    };
    demoPatients.push(created);
    return created;
  }

  const sb = getSupabaseAdmin();
  const { data, error } = await sb
    .from("patients")
    .upsert(
      {
        clinic_id: input.clinicId,
        email: emailNorm,
        full_name: input.fullName,
        phone: input.phone ?? null,
        ...(input.emailVerified ? { email_verified_at: new Date().toISOString() } : {}),
      },
      { onConflict: "clinic_id,email" }
    )
    .select("*")
    .single();
  if (error) throw error;
  return data as Patient;
}

export async function countActiveFutureAppointments(patientId: string): Promise<number> {
  const nowIso = new Date().toISOString();
  if (!isSupabaseConfigured()) {
    return demoAppointments.filter(
      (a) =>
        a.patient_id === patientId &&
        (a.status === "pending" || a.status === "confirmed") &&
        a.starts_at >= nowIso
    ).length;
  }
  const sb = getSupabaseAdmin();
  const { count, error } = await sb
    .from("appointments")
    .select("*", { count: "exact", head: true })
    .eq("patient_id", patientId)
    .in("status", ["pending", "confirmed"])
    .gte("starts_at", nowIso);
  if (error) throw error;
  return count ?? 0;
}

export async function insertAppointmentRecord(input: {
  clinicId: string;
  doctorId: string;
  serviceId: string;
  patientId: string;
  startsAt: string;
  reason?: string;
  source: BookingSource;
  tokenHash: string;
  conversationId?: string;
  idempotencyKey?: string;
}): Promise<Appointment> {
  if (!isSupabaseConfigured()) {
    if (input.idempotencyKey) {
      const existing = demoAppointments.find(
        (a) =>
          a.clinic_id === input.clinicId &&
          a.idempotency_key === input.idempotencyKey
      );
      if (existing) return existing;
    }

    const svc = demoServices.find(
      (s) => s.id === input.serviceId && s.clinic_id === input.clinicId && s.is_active
    );
    if (!svc) throw new AppError("NOT_FOUND", 404, "Service not found.");

    const offers = demoDoctorServices.some(
      (ds) => ds.doctor_id === input.doctorId && ds.service_id === input.serviceId
    );
    if (!offers) {
      throw new AppError("VALIDATION_ERROR", 400, "Doctor does not offer this service.");
    }

    const startDt = DateTime.fromISO(input.startsAt, { zone: "utc" });
    const endDt = startDt.plus({ minutes: svc.duration_minutes });
    const blockedDt = endDt.plus({ minutes: svc.buffer_minutes });

    const startsIso = startDt.toISO()!;
    const endsIso = endDt.toISO()!;
    const blockedIso = blockedDt.toISO()!;

    // Simulate Postgres exclusion constraint
    const conflict = demoAppointments.some(
      (a) =>
        a.doctor_id === input.doctorId &&
        (a.status === "pending" || a.status === "confirmed") &&
        a.starts_at < blockedIso &&
        a.blocked_until > startsIso
    );
    if (conflict) {
      throw new AppError("SLOT_TAKEN", 409, "Just taken. Pick another.");
    }

    const row: Appointment = {
      id: crypto.randomUUID(),
      clinic_id: input.clinicId,
      doctor_id: input.doctorId,
      service_id: input.serviceId,
      patient_id: input.patientId,
      starts_at: startsIso,
      ends_at: endsIso,
      blocked_until: blockedIso,
      status: "confirmed",
      source: input.source,
      reason: input.reason ?? null,
      manage_token_hash: input.tokenHash,
      idempotency_key: input.idempotencyKey ?? null,
      google_event_id: null,
      conversation_id: input.conversationId ?? null,
      cancelled_at: null,
      cancel_reason: null,
      created_at: new Date().toISOString(),
    };
    demoAppointments.push(row);
    return row;
  }

  const sb = getSupabaseAdmin();
  const { data, error } = await sb.rpc("create_appointment", {
    p_clinic: input.clinicId,
    p_doctor: input.doctorId,
    p_service: input.serviceId,
    p_patient: input.patientId,
    p_starts: input.startsAt,
    p_reason: input.reason ?? null,
    p_source: input.source,
    p_token_hash: input.tokenHash,
    p_conversation: input.conversationId ?? null,
    p_idempotency_key: input.idempotencyKey ?? null,
  });

  if (error?.code === "23P01") {
    throw new AppError("SLOT_TAKEN", 409, "Just taken. Pick another.");
  }
  if (error) throw error;
  return data as Appointment;
}

export async function findAppointmentByManageTokenHash(
  tokenHash: string
): Promise<Appointment | null> {
  if (!isSupabaseConfigured()) {
    return demoAppointments.find((a) => a.manage_token_hash === tokenHash) ?? null;
  }
  const sb = getSupabaseAdmin();
  const { data, error } = await sb
    .from("appointments")
    .select("*")
    .eq("manage_token_hash", tokenHash)
    .single();
  if (error || !data) return null;
  return data as Appointment;
}

export async function findAppointmentById(id: string): Promise<Appointment | null> {
  if (!isSupabaseConfigured()) {
    return demoAppointments.find((a) => a.id === id) ?? null;
  }
  const sb = getSupabaseAdmin();
  const { data, error } = await sb
    .from("appointments")
    .select("*")
    .eq("id", id)
    .single();
  if (error || !data) return null;
  return data as Appointment;
}

export async function updateAppointmentStatus(
  id: string,
  patch: Partial<Pick<Appointment, "status" | "cancelled_at" | "cancel_reason">>
): Promise<Appointment> {
  if (!isSupabaseConfigured()) {
    const appt = demoAppointments.find((a) => a.id === id);
    if (!appt) throw new AppError("NOT_FOUND", 404, "Appointment not found.");
    Object.assign(appt, patch);
    return appt;
  }
  const sb = getSupabaseAdmin();
  const { data, error } = await sb
    .from("appointments")
    .update(patch)
    .eq("id", id)
    .select("*")
    .single();
  if (error) throw error;
  return data as Appointment;
}

export async function listAppointmentsForClinic(
  clinicId: string
): Promise<Appointment[]> {
  if (!isSupabaseConfigured()) {
    return demoAppointments
      .filter((a) => a.clinic_id === clinicId)
      .sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  }
  const sb = getSupabaseAdmin();
  const { data, error } = await sb
    .from("appointments")
    .select("*")
    .eq("clinic_id", clinicId)
    .order("starts_at", { ascending: true });
  if (error) throw error;
  return (data ?? []) as Appointment[];
}

export async function listAppointmentsForPatient(
  patientId: string
): Promise<Appointment[]> {
  if (!isSupabaseConfigured()) {
    return demoAppointments
      .filter((a) => a.patient_id === patientId && a.status === "confirmed")
      .sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  }
  const sb = getSupabaseAdmin();
  const { data, error } = await sb
    .from("appointments")
    .select("*")
    .eq("patient_id", patientId)
    .eq("status", "confirmed")
    .order("starts_at", { ascending: true });
  if (error) throw error;
  return (data ?? []) as Appointment[];
}
