import type { Appointment, BookingSource, TimeSlot } from "@/types";

export interface BookInput {
  clinicId: string;
  doctorId: string;
  serviceId: string;
  patientId: string;
  startsAt: string;
  reason?: string;
  source: BookingSource;
  conversationId?: string;
  idempotencyKey?: string;
}

/**
 * SchedulingProvider abstraction (see docs/08-calendly-evaluation.md).
 * NativeProvider (Supabase + Google Calendar) is the default implementation.
 */
export interface SchedulingProvider {
  getSlots(q: {
    clinicId: string;
    doctorId: string;
    serviceId: string;
    from: string;
    to: string;
  }): Promise<TimeSlot[]>;
  book(input: BookInput): Promise<{ appointment: Appointment; manageToken: string }>;
  cancel(appointmentId: string, opts?: { byStaff?: boolean; reason?: string }): Promise<Appointment>;
  reschedule(
    appointmentId: string,
    newStartsAt: string,
    opts?: { byStaff?: boolean }
  ): Promise<{ appointment: Appointment; manageToken: string }>;
}
