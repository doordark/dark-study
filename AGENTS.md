This is an Expo/React Native mobile application. Prioritize mobile-first patterns, performance, and cross-platform compatibility.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

Use `bunx` instead of `npx` if the project uses bun (`bun.lock` present).

```bash
npx expo install <package>  # ALWAYS use instead of npm/yarn/pnpm/bun add — resolves SDK-compatible versions
npx expo start              # start the dev server
npx expo lint               # lint
npx tsc --noEmit            # typecheck
npx expo-doctor             # diagnose dependency and config issues
npx expo install --fix      # fix incompatible package versions
```

Run lint and typecheck before declaring any task done.

## Navigation & Routing

- Use **Expo Router** for all navigation. Routes live in `src/app/` — every file there is a screen, `_layout.tsx` files define navigators. Keep non-route code (components, hooks, utils) outside `src/app/`.
- Import `Link`, `router`, and `useLocalSearchParams` from `expo-router`.
- Docs: https://docs.expo.dev/router/introduction.md

## Building with EAS

Use EAS to build, sign, and submit the app in the cloud (`eas build`, `eas submit`) and to ship over-the-air updates (`eas update`) — no local Xcode or Android Studio required. Run EAS CLI as `bunx eas-cli <command>` in Bun projects, or `npx eas-cli@latest <command>` otherwise; substitute that for bare `eas` in docs examples.
Docs: https://docs.expo.dev/eas/index.md

## Rules

- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx expo run:ios|android` locally, or `eas build --profile development`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md

## Dark Study Project Invariants

### Release Signing & Native Build Hygiene
- **Never commit keystore secrets**: `plugins/withReleaseSigning.js` must load signing credentials from `DARKSTUDY_RELEASE_*` env vars, Gradle properties, or gitignored `keystore/keystore.properties` — never hardcode passwords in tracked files.
- **Preserve `debug` signing & Windows CRLF**: In config plugins modifying Gradle files, always use `\r?\n` regexes and scope release signing changes strictly to `buildTypes.release` (never overwrite `buildTypes.debug`).
- **AGP 9+ locale filtering**: Use `androidResources { localeFilters.addAll(["en", "zh", "zh-rCN", "zh-rTW", "zh-rHK"]) }` instead of deprecated `defaultConfig.resourceConfigurations` (`.addAll(...)` avoids Groovy `ReadOnlyPropertyException`).
- **Minimal Android permissions**: Keep `"granularPermissions": ["photo"]` on `expo-media-library` in `app.json` so `READ_MEDIA_AUDIO` / `READ_MEDIA_VIDEO` are not injected.
- **Optional Expo Router deps**: Keep unused `expo-symbols`, `@expo-google-fonts/material-symbols`, and `@expo/ui` blocked in `metro.config.js` via the throwing stub `scripts/metro-disabled-optional.cjs` (do NOT use `{ type: "empty" }`, whose truthy `{}` breaks `if (!expoSymbols)` checks).

### Android 12–16 (targetSdk 36) & Runtime Safety
- **Foreground services**: `UpdateDownloadService` and `WhaleOverlayService` must return `START_NOT_STICKY`, exit cleanly on `intent == null`, and invoke 3-arg `startForeground(..., FGS_TYPE)` inside `onStartCommand` (never `onCreate`) wrapped in `try/catch` for `IllegalStateException`/`ForegroundServiceStartNotAllowedException`/`SecurityException`.
- **APK signature verification**: On API >= 28, pass `GET_SIGNING_CERTIFICATES or GET_SIGNATURES` to `getPackageArchiveInfo`/`getPackageInfo` and fall back to `info.signatures` when `signingInfo == null`.
- **OkHttp HTTPS policy**: In `plugins/withSchoolPortalHttp.js`, attach the HTTPS check via `addNetworkInterceptor` only (never `addInterceptor`, which breaks `ExpoFetch` `http://filesystem.local`), exempt loopback (`127.0.0.1`, `localhost`, `::1`) for local Ollama, and reuse a single shared `okhttp3.Cache`.
- **Storage & decompression safety**:
  - Never merge multi-module snapshots into a single AsyncStorage key (Android SQLite `CursorWindow` 2 MB read limit causes permanent boot lock); split per-key (`multiSet`/`multiGet`).
  - Never rely on `fflate.inflateSync(..., { out })` to abort decompression bombs; use streaming `fflate.Inflate` with a byte-count abort guard.
- **AI provider gating**: Check AI readiness via `isAiConfigured(settings)` (`src/constants/aiProviders.ts`) rather than bare `!apiKey` so keyless local Ollama works across all flows, and respect `webSearchEnabled` across all providers.

### Sprite Assets & Verification Gate
- **PNG-8 sprite discipline**: Save runtime sprite sheets (`assets/images/`, `assets/whale/`) as 256-color indexed PNG-8 (`mode=P`, `alpha < 16 -> 0`, `FASTOCTREE`, `dither=NONE`, 1px transparent `alpha == 0` cell borders) — never commit 32-bit `RGBA` sprite atlases. Do NOT run legacy 5-row scripts (`scripts/repack-smart-sprites.py`, `scripts/build-and-optimize-assets.py`) on 8×8 visitor atlases.
- **Mandatory check gate**: Before declaring fixes or releases done, run `npx tsc --noEmit`, `npx expo lint`, and `npm run check:optimization` (plus `gradlew.bat :app-updater:testDebugUnitTest` when editing `modules/app-updater/`).
