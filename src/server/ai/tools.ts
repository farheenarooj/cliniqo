import { tool } from "ai";
import { z } from "zod";
import {
  getClinicById,
  getClinicCatalog,
  listAppointmentsForPatient,
} from "@/server/db/dataSource";
import { signSlot, verifySlot } from "@/server/lib/crypto";
import { getSlots } from "@/server/services/availability";
import {
  cancelAppointment,
  createAppointment,
  rescheduleAppointment,
} from "@/server/services/booking";

export function buildTools(ctx: {
  clinicId: string;
  patientId?: string;
  conversationId: string;
}) {
  return {
    list_services: tool({
      description: "List active clinic services with duration in minutes.",
      inputSchema: z.object({}),
      execute: async () => {
        const { services } = await getClinicCatalog(ctx.clinicId);
        return services.map((s) => ({
          id: s.id,
          name: s.name,
          durationMinutes: s.duration_minutes,
        }));
      },
    }),

    search_doctors: tool({
      description: "Search active doctors by optional specialty or name.",
      inputSchema: z.object({
        query: z.string().max(80).optional(),
      }),
      execute: async ({ query }) => {
        const { doctors, doctorServices } = await getClinicCatalog(ctx.clinicId);
        const q = query?.trim().toLowerCase();
        const filtered = q
          ? doctors.filter(
              (d) =>
                d.full_name.toLowerCase().includes(q) ||
                d.specialty.toLowerCase().includes(q)
            )
          : doctors;
        return filtered.map((d) => ({
          id: d.id,
          fullName: d.full_name,
          specialty: d.specialty,
          serviceIds: doctorServices
            .filter((ds) => ds.doctor_id === d.id)
            .map((ds) => ds.service_id),
        }));
      },
    }),

    get_available_slots: tool({
      description:
        "Get open appointment slots. Always call this before proposing any time. " +
        "Never state a time that was not returned by this tool.",
      inputSchema: z.object({
        serviceId: z.string().uuid(),
        doctorId: z.string().uuid().or(z.literal("any")),
        fromDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        toDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        timeOfDay: z
          .enum(["morning", "afternoon", "evening", "any"])
          .default("any"),
      }),
      execute: async (a) => {
        const { timezone, slots } = await getSlots({
          clinicId: ctx.clinicId,
          doctorId: a.doctorId,
          serviceId: a.serviceId,
          from: a.fromDate,
          to: a.toDate,
          timeOfDay: a.timeOfDay,
        });
        return {
          timezone,
          slots: slots.slice(0, 6).map((s) => ({
            doctorId: s.doctorId,
            doctorName: s.doctorName,
            serviceId: s.serviceId,
            startsAt: s.startsAt,
            label: s.label,
            timeLabel: s.timeLabel,
            slotToken: signSlot(s, ctx.clinicId),
          })),
        };
      },
    }),

    book_appointment: tool({
      description:
        "Book an appointment. Only call AFTER the patient has explicitly confirmed " +
        "doctor, service, date and time in their last message.",
      inputSchema: z.object({
        slotToken: z.string(),
        reason: z.string().max(200).optional(),
        patientConfirmed: z.literal(true),
      }),
      execute: async (a) => {
        if (!ctx.patientId) {
          return { status: "needs_verification" as const };
        }
        const slot = verifySlot(a.slotToken, ctx.clinicId);
        const { appointment, manageToken } = await createAppointment({
          clinicId: ctx.clinicId,
          patientId: ctx.patientId,
          doctorId: slot.doctorId,
          serviceId: slot.serviceId,
          startsAt: slot.startsAt,
          reason: a.reason,
          source: "ai",
          conversationId: ctx.conversationId,
        });
        return {
          status: "booked" as const,
          appointmentId: appointment.id,
          startsAt: appointment.starts_at,
          managePath: `/manage/${manageToken}`,
        };
      },
    }),

    list_my_appointments: tool({
      description: "List upcoming confirmed appointments for the verified patient.",
      inputSchema: z.object({}),
      execute: async () => {
        if (!ctx.patientId) {
          return { status: "needs_verification" as const };
        }
        const appts = await listAppointmentsForPatient(ctx.patientId);
        return { status: "ok" as const, appointments: appts };
      },
    }),

    cancel_appointment: tool({
      description: "Cancel one of the verified patient's own upcoming appointments.",
      inputSchema: z.object({
        appointmentId: z.string().uuid(),
        reason: z.string().max(200).optional(),
      }),
      execute: async ({ appointmentId, reason }) => {
        if (!ctx.patientId) {
          return { status: "needs_verification" as const };
        }
        const mine = await listAppointmentsForPatient(ctx.patientId);
        if (!mine.some((a) => a.id === appointmentId)) {
          return { status: "not_found" as const };
        }
        const updated = await cancelAppointment(appointmentId, { reason });
        return { status: "cancelled" as const, appointmentId: updated.id };
      },
    }),

    reschedule_appointment: tool({
      description: "Reschedule one of the verified patient's appointments to a new slotToken.",
      inputSchema: z.object({
        appointmentId: z.string().uuid(),
        newSlotToken: z.string(),
      }),
      execute: async ({ appointmentId, newSlotToken }) => {
        if (!ctx.patientId) {
          return { status: "needs_verification" as const };
        }
        const mine = await listAppointmentsForPatient(ctx.patientId);
        if (!mine.some((a) => a.id === appointmentId)) {
          return { status: "not_found" as const };
        }
        const slot = verifySlot(newSlotToken, ctx.clinicId);
        const { appointment } = await rescheduleAppointment(
          appointmentId,
          slot.startsAt
        );
        return {
          status: "rescheduled" as const,
          appointmentId: appointment.id,
          startsAt: appointment.starts_at,
        };
      },
    }),

    request_human_handoff: tool({
      description: "Provide the clinic reception phone number when the patient asks for a human.",
      inputSchema: z.object({}),
      execute: async () => {
        const clinic = await getClinicById(ctx.clinicId);
        return {
          clinicName: clinic.name,
          phone: clinic.phone ?? "Reception",
        };
      },
    }),
  };
}
