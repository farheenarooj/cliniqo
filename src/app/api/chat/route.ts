import crypto from "node:crypto";
import { anthropic } from "@ai-sdk/anthropic";
import {
  convertToModelMessages,
  createUIMessageStream,
  createUIMessageStreamResponse,
  stepCountIs,
  streamText,
  type UIMessage,
} from "ai";
import {
  detectEmergency,
  emergencyResponseText,
} from "@/server/ai/guardrails";
import { buildSystemPrompt } from "@/server/ai/prompt";
import { buildTools } from "@/server/ai/tools";
import { getClinicBySlug } from "@/server/db/dataSource";
import { errorResponse } from "@/server/lib/errors";
import { getPatientSessionFromCookies } from "@/server/lib/session";

export const runtime = "nodejs";
export const maxDuration = 60;

function extractLastUserText(messages: UIMessage[]): string {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.role !== "user") continue;
    if (Array.isArray(m.parts)) {
      return m.parts
        .filter((p): p is { type: "text"; text: string } => p.type === "text")
        .map((p) => p.text)
        .join(" ");
    }
  }
  return "";
}

function staticTextStreamResponse(text: string) {
  const id = crypto.randomUUID();
  const stream = createUIMessageStream({
    execute: ({ writer }) => {
      writer.write({ type: "text-start", id });
      writer.write({ type: "text-delta", id, delta: text });
      writer.write({ type: "text-end", id });
    },
  });
  return createUIMessageStreamResponse({ stream });
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const messages = (body.messages ?? []) as UIMessage[];
    const clinicSlug = (body.clinicSlug as string) || "city-care";
    const conversationId =
      (body.conversationId as string) || crypto.randomUUID();

    const clinic = await getClinicBySlug(clinicSlug);
    const session = await getPatientSessionFromCookies();
    const patientId =
      session && session.clinicId === clinic.id ? session.patientId : undefined;

    // 1. Emergency pre-filter before LLM
    const lastText = extractLastUserText(messages);
    if (lastText && detectEmergency(lastText)) {
      return staticTextStreamResponse(
        emergencyResponseText(clinic.emergency_number)
      );
    }

    // 2. Graceful fallback if LLM API key is not configured yet
    if (!process.env.ANTHROPIC_API_KEY) {
      return staticTextStreamResponse(
        "AI is unavailable right now. Use Slots to choose a time."
      );
    }

    const modelName = process.env.LLM_MODEL || "claude-haiku-4-5-20251001";
    const recentMessages = messages.slice(-12);

    const result = streamText({
      model: anthropic(modelName),
      system: buildSystemPrompt(clinic),
      messages: await convertToModelMessages(recentMessages),
      tools: buildTools({
        clinicId: clinic.id,
        patientId,
        conversationId,
      }),
      stopWhen: stepCountIs(6),
      temperature: 0.2,
      maxOutputTokens: 600,
    });

    return result.toUIMessageStreamResponse();
  } catch (err) {
    return errorResponse(err);
  }
}
