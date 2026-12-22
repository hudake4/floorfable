import Anthropic from "@anthropic-ai/sdk";
import type { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { PreparedImage } from "./image.ts";

export type Effort = "low" | "medium" | "high";
export type Settings = { model: string; effort: Effort };
export type Cost = { dollars: number; inputTokens: number; cachedTokens: number; outputTokens: number };

type Format<T> = Pick<ReturnType<typeof betaZodOutputFormat>, "type" | "schema"> & { parse: (text: string) => T };
type Content = Anthropic.Beta.BetaContentBlockParam;
type Question<T> = { settings: Settings; system: string; format: Format<T>; content: Content[]; signal?: AbortSignal };

/** A problem worth showing to the person using the app, in words they can act on. */
export class ClaudeError extends Error {
  readonly status: number;
  constructor(message: string, status: number, options?: ErrorOptions) {
    super(message, options);
    this.status = status;
  }
}

/** Dollars per million tokens. https://platform.claude.com/docs/en/about-claude/pricing */
const PRICES: Record<string, { input: number; output: number; cacheRead: number }> = {
  "claude-opus-5-6": { input: 4, output: 20, cacheRead: 0.2 },
  "claude-sonnet-5-6": { input: 2, output: 10, cacheRead: 0.1 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5, cacheRead: 0.01 },
};

/** Asks for an answer in a fixed format, and turns every way it can fail into a ClaudeError. */
export async function askClaude<T>(question: Question<T>): Promise<Cost & { answer: T }> {
  try {
    const messages = [await send(question)];
    // Now and then the output doesn't match the schema; asking again usually works.
    if (messages[0]!.stop_reason === "schema_enforcement_failed") messages.push(await send(question));
    const message = messages.at(-1)!;

    if (message.stop_reason === "refusal") {
      throw new ClaudeError("Claude declined to read this picture. Try a different one.", 422);
    }
    if (message.stop_reason === "max_tokens") {
      throw new ClaudeError("This plan is too detailed to read in one go. Crop it to a single floor.", 422);
    }
    const text = message.content.findLast((block) => block.type === "text")?.text;
    if (message.stop_reason !== "end_turn" || !text) {
      throw new ClaudeError("The plan came back incomplete. Try again.", 502);
    }
    return { answer: question.format.parse(text), ...addUp(messages, question.settings.model) };
  } catch (error) {
    throw explain(error);
  }
}

export function picture(image: PreparedImage): Content {
  return {
    type: "image",
    source: { type: "base64", media_type: image.mediaType, data: image.data },
    transformations: { oversized_image: "error" },
  };
}

export const describeCost = ({ model }: Settings, cost: Cost) =>
  `${model}: $${cost.dollars.toFixed(4)} (${cost.inputTokens} tokens in, ${cost.cachedTokens} of them discounted, ${cost.outputTokens} out)`;

function addUp(messages: Anthropic.Beta.BetaMessage[], requested: string): Cost {
  const total = { dollars: 0, inputTokens: 0, cachedTokens: 0, outputTokens: 0 };
  for (const { model, usage } of messages) {
    const price = PRICES[model] ?? PRICES[requested] ?? PRICES["claude-opus-5-6"]!;
    const written = usage.cache_creation_input_tokens ?? 0;
    const cached = usage.cache_read_input_tokens ?? 0;
    total.inputTokens += usage.input_tokens + written + cached;
    total.cachedTokens += cached;
    total.outputTokens += usage.output_tokens;
    total.dollars +=
      (usage.input_tokens * price.input + written * price.input * 1.25 + cached * price.cacheRead + usage.output_tokens * price.output) / 1e6;
  }
  return total;
}

function send<T>({ settings: { model, effort }, system, format, content, signal }: Question<T>) {
  // With no arguments the SDK finds ANTHROPIC_API_KEY or an `ant auth login` sign-in.
  const client = new Anthropic();
  return client.beta.messages
    .stream(
      {
        model,
        max_tokens: 32_000,
        // Haiku has no fallback model to hand a declined request to.
        ...(model.includes("haiku") ? {} : { betas: ["server-side-fallback-2026-07-01" as const], fallbacks: "default" as const }),
        // The instructions never change, so requests within five minutes of each other share them at a discount.
        system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
        // Only the schema goes in here. Given the parser too, the SDK would throw on
        // cut-off JSON before askClaude could see why Claude stopped.
        output_config: { effort, format: { type: format.type, schema: format.schema } },
        messages: [{ role: "user", content }],
      },
      { signal },
    )
    .finalMessage();
}

function explain(error: unknown): unknown {
  if (error instanceof ClaudeError || error instanceof Anthropic.APIUserAbortError) return error;
  const because = { cause: error };
  if (error instanceof Anthropic.CredentialsError) {
    return new ClaudeError("No Anthropic API key is set. Add ANTHROPIC_API_KEY to .env.local, then restart the app.", 500, because);
  }
  if (error instanceof Anthropic.AuthenticationError) {
    return new ClaudeError("Anthropic rejected the API key. Check ANTHROPIC_API_KEY in .env.local, then restart the app.", 500, because);
  }
  if (error instanceof Anthropic.RateLimitError) {
    return new ClaudeError("Too many plans are being read right now. Wait a minute and try again.", 429, because);
  }
  if (error instanceof Anthropic.APIConnectionError) {
    return new ClaudeError("Couldn't reach Claude. Check the internet connection and try again.", 502, because);
  }
  if (error instanceof Anthropic.APIError) {
    return new ClaudeError(`Claude couldn't take this request: ${error.message}`, 502, because);
  }
  if (error instanceof Anthropic.AnthropicError) {
    // format.parse throws this when the JSON doesn't fit the schema.
    return new ClaudeError("The plan came back incomplete. Try again.", 502, because);
  }
  return error;
}
