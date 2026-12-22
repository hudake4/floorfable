import {
  AnthropicError,
  APIConnectionError,
  APIError,
  APIUserAbortError,
  AuthenticationError,
  CredentialsError,
  RateLimitError,
} from "@anthropic-ai/sdk";

type Explanation = { matches: (error: Error) => boolean; status: number; describe: (error: Error) => string };

export class ClaudeError extends Error {
  override name = "ClaudeError";
  readonly status: number;

  constructor(message: string, status: number, options?: ErrorOptions) {
    super(message, options);
    this.status = status;
  }
}

const EXPLANATIONS_MOST_SPECIFIC_FIRST: Explanation[] = [
  {
    matches: (error) => error instanceof CredentialsError,
    status: 500,
    describe: () => "No Anthropic API key is set. Add ANTHROPIC_API_KEY to .env.local, then restart the app.",
  },
  {
    matches: (error) => error instanceof AuthenticationError,
    status: 500,
    describe: () => "Anthropic rejected the API key. Check ANTHROPIC_API_KEY in .env.local, then restart the app.",
  },
  {
    matches: (error) => error instanceof RateLimitError,
    status: 429,
    describe: () => "Too many plans are being read right now. Wait a minute and try again.",
  },
  {
    matches: (error) => error instanceof APIConnectionError,
    status: 502,
    describe: () => "Couldn't reach Claude. Check the internet connection and try again.",
  },
  {
    matches: (error) => error instanceof APIError,
    status: 502,
    describe: ({ message }) => `Claude couldn't take this request: ${message}`,
  },
  {
    matches: (error) => error instanceof AnthropicError,
    status: 502,
    describe: () => "The plan came back incomplete. Try again.",
  },
];

export function toClaudeError(error: unknown): unknown {
  if (!(error instanceof Error) || error instanceof ClaudeError || error instanceof APIUserAbortError) {
    return error;
  }
  const explanation = EXPLANATIONS_MOST_SPECIFIC_FIRST.find(({ matches }) => matches(error));
  return explanation ? new ClaudeError(explanation.describe(error), explanation.status, { cause: error }) : error;
}
