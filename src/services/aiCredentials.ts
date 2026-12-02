import { Platform } from "react-native";
import type * as SecureStoreTypes from "expo-secure-store";

import { resolveAiRuntimeConfig, type AiRuntimeConfig, type AiRuntimeSettingsInput } from "@/constants/aiProviders";
import { sha256String } from "@/utils/sha256";

type SecureStoreModule = Pick<
  typeof SecureStoreTypes,
  "getItemAsync" | "setItemAsync" | "deleteItemAsync" | "WHEN_UNLOCKED_THIS_DEVICE_ONLY"
>;

export const LEGACY_AI_API_KEY_SLOT = "dark-study.ai-api-key";

function credentialSlot({ provider, baseUrl }: Pick<AiRuntimeConfig, "provider" | "baseUrl">): string {
  return `${LEGACY_AI_API_KEY_SLOT}.${provider}.${sha256String(baseUrl)}`;
}

export function getAiCredentialSlot(settings?: AiRuntimeSettingsInput): string {
  return credentialSlot(resolveAiRuntimeConfig(settings));
}

// Web has no OS keystore. Keep credentials only for this session.
const webApiKeys = new Map<string, string>();
const slotsByKey = new Map<string, Set<string>>();

export function rememberAiKeySlot(key: string, slot: string): void {
  if (!key) return;
  const slots = slotsByKey.get(key) ?? new Set<string>();
  slots.add(slot);
  slotsByKey.set(key, slots);
}

/** A queued task may still carry an earlier key after the active provider changes. */
export function canUseAiApiKey(key: string, runtime: AiRuntimeConfig): boolean {
  const slots = slotsByKey.get(key);
  return !slots || slots.has(credentialSlot(runtime));
}

function getSecureStore(): SecureStoreModule | null {
  if (Platform.OS === "web") return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require("expo-secure-store") as Partial<SecureStoreModule> | null;
    if (
      mod &&
      typeof mod.getItemAsync === "function" &&
      typeof mod.setItemAsync === "function" &&
      typeof mod.deleteItemAsync === "function"
    ) {
      return mod as SecureStoreModule;
    }
    return null;
  } catch {
    return null;
  }
}

export async function getAiApiKey(slot = LEGACY_AI_API_KEY_SLOT): Promise<string> {
  const store = getSecureStore();
  if (!store) return webApiKeys.get(slot) ?? "";
  const value = await store.getItemAsync(slot);
  return value?.trim() ?? "";
}

export async function setAiApiKey(value: string, slot = LEGACY_AI_API_KEY_SLOT): Promise<void> {
  const key = value.trim();
  if (!key) {
    await deleteAiApiKey(slot);
    return;
  }
  const store = getSecureStore();
  if (!store) {
    webApiKeys.set(slot, key);
    return;
  }
  await store.setItemAsync(slot, key, {
    keychainAccessible: store.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
}

export async function deleteAiApiKey(slot = LEGACY_AI_API_KEY_SLOT): Promise<void> {
  const store = getSecureStore();
  if (store) {
    await store.deleteItemAsync(slot);
  } else {
    webApiKeys.delete(slot);
  }
}
