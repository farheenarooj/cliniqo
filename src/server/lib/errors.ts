import { NextResponse } from "next/server";
import { ZodError } from "zod";

export type ErrorCode =
  | "VALIDATION_ERROR"
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "SLOT_UNAVAILABLE"
  | "SLOT_TAKEN"
  | "CANCEL_WINDOW_PASSED"
  | "QUOTA_EXCEEDED"
  | "RATE_LIMITED"
  | "INTERNAL";

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly details?: Record<string, unknown>;

  constructor(
    code: ErrorCode,
    status: number,
    message?: string,
    details?: Record<string, unknown>
  ) {
    super(message ?? code);
    this.name = "AppError";
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export function errorResponse(err: unknown) {
  if (err instanceof AppError) {
    return NextResponse.json(
      {
        error: {
          code: err.code,
          message: err.message,
          ...(err.details ? { details: err.details } : {}),
        },
      },
      { status: err.status }
    );
  }

  if (err instanceof ZodError) {
    return NextResponse.json(
      {
        error: {
          code: "VALIDATION_ERROR",
          message: "Invalid request input.",
          details: { issues: err.issues },
        },
      },
      { status: 400 }
    );
  }

  console.error("[API Error]", err);
  return NextResponse.json(
    {
      error: {
        code: "INTERNAL",
        message: "Something went wrong. Try again.",
      },
    },
    { status: 500 }
  );
}
