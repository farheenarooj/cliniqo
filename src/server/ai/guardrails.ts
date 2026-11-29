const EMERGENCY_PATTERNS = [
  /\bchest\s*pain\b/i,
  /\bcan'?t\s*breathe\b/i,
  /\bdifficulty\s*breathing\b/i,
  /\bshortness\s*of\s*breath\b/i,
  /\bsevere\s*bleeding\b/i,
  /\bheavy\s*bleeding\b/i,
  /\bstroke\b/i,
  /\bsuicid(e|al)\b/i,
  /\bkill\s*myself\b/i,
  /\bheart\s*attack\b/i,
  /\bunconscious\b/i,
  /\bseizure\b/i,
];

/**
 * Cheap pre-filter that runs BEFORE the LLM to short-circuit emergencies
 * with a fixed safety message (see docs/06-ai-chat-agent.md).
 */
export function detectEmergency(text: string): boolean {
  return EMERGENCY_PATTERNS.some((re) => re.test(text));
}

export function emergencyResponseText(emergencyNumber: string): string {
  return (
    `If you are experiencing a medical emergency, please call ${emergencyNumber} ` +
    `or go to the nearest emergency room immediately. I cannot assist with urgent medical situations.`
  );
}

const UUID_RE = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;

/**
 * Strips internal UUIDs from model text before returning to the user.
 */
export function sanitizeAssistantOutput(text: string): string {
  return text.replace(UUID_RE, "[ref]");
}
