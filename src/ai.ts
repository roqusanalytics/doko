// Shared by the Ask AI panel and Settings: AI preferences, conversation helpers, and ChatGPT sign-in.
import { readSetting, writeSetting } from "./preferences";
import type { StoredAiMessage } from "./recent";

export const PROVIDERS = { chatgpt: "ChatGPT", claude: "Claude", openrouter: "OpenRouter" } as const;

export type AiProvider = keyof typeof PROVIDERS;

const PROVIDER_KEY = "folio:ai-provider";
const KEY_REVISION_KEY = "folio:ai-key-revision";
const modelPrefKey = (provider: AiProvider) => `folio:ai-model:${provider}`;

export function savedProvider(): AiProvider {
  const saved = readSetting(PROVIDER_KEY);

  // SAFETY: Object.hasOwn checks that `saved` is a literal key of PROVIDERS.
  return saved && Object.hasOwn(PROVIDERS, saved) ? saved as AiProvider : "chatgpt";
}

export function savedModel(provider: AiProvider): string {
  return readSetting(modelPrefKey(provider)) ?? "";
}

export function savedKeyRevision(): string | null {
  return readSetting(KEY_REVISION_KEY);
}

// Storage events reach the other document tabs. The local event updates the panel beside Settings.
export const AI_PREFERENCES = "folio:ai-preferences";

export function subscribeAiPreferences(listener: () => void) {
  const sync = (event: StorageEvent) => { if (!event.key || event.key.startsWith("folio:ai-")) listener(); };

  window.addEventListener("storage", sync);
  window.addEventListener(AI_PREFERENCES, listener);

  return () => {
    window.removeEventListener("storage", sync);
    window.removeEventListener(AI_PREFERENCES, listener);
  };
}

function writeAiPreference(name: string, value: string) {
  writeSetting(name, value);
  window.dispatchEvent(new Event(AI_PREFERENCES));
}

export function setAiProvider(provider: AiProvider) {
  writeAiPreference(PROVIDER_KEY, provider);
}

export function setAiModel(provider: AiProvider, model: string) {
  writeAiPreference(modelPrefKey(provider), model);
}

export function bumpAiKeyRevision() {
  writeAiPreference(KEY_REVISION_KEY, crypto.randomUUID());
}

export const USAGE_URL = "https://chatgpt.com/settings/usage";
export const CLAUDE_CODE_URL = "https://claude.com/claude-code";

/** Runs the ChatGPT sign-in (it opens the browser); resolves once it's over with the refreshed status. */
export async function signInChatGPT(ai: FolioAi): Promise<{ status: AiStatus; error: string | null }> {
  const result = await ai.signInChatGPT();

  return { status: await ai.status(), error: result.ok ? null : result.error ?? "ChatGPT sign-in failed." };
}

/**
 * The conversation once an answer has ended, however it ended. An answer with no words and no error is dropped, so it
 * never shows "Thinking" after nothing is running; `dropIncomplete` also drops a partial answer (Markdown edits and
 * drawings are only usable whole).
 */
export function endedReply<T extends { role: string; content: string; error?: unknown; markdownReply?: string }>(
  list: T[],
  dropIncomplete: boolean,
): T[] {
  const last = list.at(-1);

  return last?.role === "assistant" && (dropIncomplete || (!last.content && !last.error && !last.markdownReply)) ? list.slice(0, -1) : list;
}

/** Filters out failed and empty answers before persisting AI history. */
export function storedAiMessages<T extends StoredAiMessage & { error?: unknown }>(messages: T[]): StoredAiMessage[] {
  return messages.flatMap(({ role, content, context, createdAt, drawingReply, markdownReply, markdownEditStatus, error }) =>
    !error && (content || markdownReply) ? [{ role, content, context, createdAt, drawingReply, markdownReply, markdownEditStatus }] : [],
  );
}
