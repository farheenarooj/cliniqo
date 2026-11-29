export type UserRole =
  | "patient"
  | "receptionist"
  | "doctor"
  | "clinic_admin"
  | "super_admin";

export type AppointmentStatus =
  | "pending"
  | "confirmed"
  | "cancelled"
  | "completed"
  | "no_show"
  | "expired";

export type BookingSource = "manual" | "ai" | "staff";

export interface Clinic {
  id: string;
  name: string;
  slug: string;
  timezone: string;
  min_notice_minutes: number;
  max_advance_days: number;
  cancel_window_hours: number;
  brand_color?: string | null;
  emergency_number: string;
  phone?: string | null;
  scheduling_provider: string;
}

export interface Doctor {
  id: string;
  clinic_id: string;
  profile_id?: string | null;
  full_name: string;
  specialty: string;
  bio?: string | null;
  is_active: boolean;
}

export interface Service {
  id: string;
  clinic_id: string;
  name: string;
  duration_minutes: number;
  buffer_minutes: number;
  price_minor?: number | null;
  is_active: boolean;
}

export interface AvailabilityRule {
  id: string;
  doctor_id: string;
  weekday: number; // 0 = Sunday .. 6 = Saturday
  start_time: string; // HH:mm or HH:mm:ss
  end_time: string;
}

export interface AvailabilityException {
  id: string;
  doctor_id: string;
  starts_at: string;
  ends_at: string;
  kind: "block" | "extra";
  reason?: string | null;
}

export interface Patient {
  id: string;
  clinic_id: string;
  user_id?: string | null;
  full_name: string;
  email?: string | null;
  phone?: string | null;
  email_verified_at?: string | null;
}

export interface Appointment {
  id: string;
  clinic_id: string;
  doctor_id: string;
  service_id: string;
  patient_id: string;
  starts_at: string;
  ends_at: string;
  blocked_until: string;
  status: AppointmentStatus;
  source: BookingSource;
  reason?: string | null;
  manage_token_hash: string;
  idempotency_key?: string | null;
  google_event_id?: string | null;
  conversation_id?: string | null;
  cancelled_at?: string | null;
  cancel_reason?: string | null;
  created_at: string;
}

export interface TimeSlot {
  doctorId: string;
  doctorName?: string;
  serviceId: string;
  startsAt: string; // UTC ISO
  endsAt: string; // UTC ISO
  label: string; // e.g. "Tue 1 Dec, 5:30 PM"
  timeLabel: string; // e.g. "5:30 PM"
  dateKey: string; // YYYY-MM-DD in clinic timezone
}
