/**
 * RULE-073 (CR-003): text in PNG/JPG images is extracted only when the AI model connected for the agents can
 * read images. Providers do not list this capability consistently, so it is decided from the provider and the
 * model id. Unknown models count as "cannot read images": the image is then stored as "no text extracted"
 * and the owner is told why, which is the safe outcome (agents never claim to have read it).
 */
const VISION_PATTERNS: Record<string, RegExp> = {
  anthropic: /claude-(?:3|4|opus|sonnet|haiku)/iu,
  openai: /gpt-4o|gpt-4\.1|gpt-4-turbo|gpt-5|chatgpt-4o|^o[134](?:-|$)|vision/iu,
  google: /gemini/iu,
  // Its guide (console.groq.com/docs/vision.md, 2026-12-31).
  groq: /qwen3\.8-27b|muse-spark|llama-4|vision/iu,
};

const GENERIC =
  /vision|[-_/]vl\b|vl[-_]|llava|pixtral|llama-4|gemma-3|gpt-4o|gpt-4\.1|gpt-5|claude-(?:3|4|opus|sonnet|haiku)|gemini/iu;

export function canReadImages(provider: string, modelId: string): boolean {
  const pattern = VISION_PATTERNS[provider] ?? GENERIC;
  return pattern.test(modelId);
}
