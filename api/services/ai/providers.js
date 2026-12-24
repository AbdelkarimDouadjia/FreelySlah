// AI providers behind one small interface, so the rest of the app doesn't depend on a vendor:
//
//   provider.name                                  "anthropic", …
//   provider.structured({ system, prompt, schema, signal }) → a plain object matching the zod schema, or
//                                                     null when the model refuses or returns nothing usable
//
// Callers always validate the result again and fall back to the rules on null or on any error.
// To add a provider, implement `structured` with that vendor's SDK and register it in `make`.
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import env from "../../config/env.js";

const anthropicProvider = () => {
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, timeout: env.AI_TIMEOUT_MS, maxRetries: 1 });
  return {
    name: "anthropic",
    model: env.ANTHROPIC_MODEL,
    structured: async ({ system, prompt, schema, maxTokens = 16000, signal }) => {
      const response = await client.beta.messages.parse({
        model: env.ANTHROPIC_MODEL,
        max_tokens: maxTokens,
        // Retries on another model if a safety classifier declines the request
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: { effort: "low", format: betaZodOutputFormat(schema) },
        system,
        messages: [{ role: "user", content: prompt }],
      }, { signal });
      if (response.stop_reason === "refusal" || response.stop_reason === "max_tokens") return null;
      return response.parsed_output ?? null;
    },
  };
};

const make = {
  anthropic: () => (env.ANTHROPIC_API_KEY ? anthropicProvider() : null),
};

let cached;
let override;

/** The configured provider, or null when analysis must use the rules only. */
export const activeProvider = () => {
  if (override !== undefined) return override;
  if (env.AI_PROVIDER === "rules") return null;
  cached ??= make.anthropic(); // "auto" and "anthropic": the only vendor for now
  return cached;
};

/** Tests inject a fake provider (or null); pass undefined to restore the configured one. */
export const setProviderForTests = (provider) => {
  override = provider;
};
