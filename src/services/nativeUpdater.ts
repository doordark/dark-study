import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";

export interface NativeUpdateSnapshot {
  id: string;
  release: string;
  phase: "downloading" | "verifying" | "downloaded" | "available";
  message: string;
  bytes: number;
  size: number;
}

interface NativeUpdater {
  getState(): Promise<NativeUpdateSnapshot | null>;
  start(release: string, urls: string[], size: number, sha256: string): Promise<NativeUpdateSnapshot>;
  resume(): Promise<void>;
  cancel(id: string): Promise<void>;
  prepareInstall(id: string): Promise<string | null>;
}

export const nativeUpdater = Platform.OS === "android"
  ? requireOptionalNativeModule<NativeUpdater>("DarkStudyUpdater")
  : null;
