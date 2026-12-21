// OpenCode Go (https://opencode.ai/docs/go/) serves its model list at
// `<OPENCODE_GO_MODELS_BASE>/models`, one level above the OpenAI-compatible
// inference base. Every entry carries a `type`, tool support and its own API.

// On the Go plan, with tools and a 1M context; a safe pick for every chat scope.
export const OPENCODE_GO_DEFAULT_MODEL = "kimi-k3";

export interface OpenCodeGoModelEntry {
  id?: unknown;
  name?: unknown;
  type?: unknown;
  capabilities?: { tools?: { supported?: unknown } } | null;
}

/**
 * Whether a `/models` entry can run the assistant: a chat model that calls
 * tools. Decision and embedding models are left out.
 */
export function offersOpenCodeGoModel(entry: OpenCodeGoModelEntry | null | undefined): boolean {
  if (!entry || typeof entry.id !== "string" || !entry.id) return false;
  if (entry.type !== undefined && entry.type !== "chat") return false;
  return entry.capabilities?.tools?.supported !== false;
}

export interface OpenCodeGoModelOption {
  id: string;
  name: string;
  description: string;
}

/** Shown until the live list arrives, or when it can't be read. */
export const OPENCODE_GO_FALLBACK_MODELS: OpenCodeGoModelOption[] = [
  { id: OPENCODE_GO_DEFAULT_MODEL, name: "Kimi K3", description: "" },
];

/** The entries of a `/models` answer that can run the assistant, labelled by name. */
export function toOpenCodeGoModelOptions(payload: unknown): OpenCodeGoModelOption[] {
  const data = (payload as { data?: unknown } | null)?.data;
  if (!Array.isArray(data)) return [];
  const options: OpenCodeGoModelOption[] = [];
  const seen = new Set<string>();
  for (const entry of data as Array<OpenCodeGoModelEntry | null>) {
    if (!offersOpenCodeGoModel(entry)) continue;
    const id = entry!.id as string;
    if (seen.has(id)) continue;
    seen.add(id);
    const name = typeof entry!.name === "string" && entry!.name ? entry!.name : id;
    options.push({ id, name, description: "" });
  }
  return options;
}

/** Reads the public model list; it answers without a key. */
export async function fetchOpenCodeGoModels(
  modelsBase: string,
  signal?: AbortSignal
): Promise<OpenCodeGoModelOption[]> {
  const response = await fetch(`${modelsBase.replace(/\/+$/, "")}/models`, { signal });
  if (!response.ok) throw new Error(`OpenCode Go model list: ${response.status}`);
  return toOpenCodeGoModelOptions(await response.json());
}
