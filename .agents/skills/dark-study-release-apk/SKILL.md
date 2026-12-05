---
name: dark-study-release-apk
description: >-
  Build, slim losslessly, and deep-audit Dark Study Android release APKs (Expo 58 / RN 0.88 / AGP 9.2.1).
  Use when bumping versions, auditing APK size bloat, optimizing sprite/icon assets without cutting features,
  or verifying a release APK before sharing for device testing.
---

# Dark Study Release APK Build, Slimming & Audit Runbook

## 1. Pre-Release Version & Hygiene Checklist
1. Bump version consistently across:
   - `app.json` (`expo.version` and increment `expo.android.versionCode`)
   - `package.json` (`version`)
   - `package-lock.json` (top-level `version` and `packages[""].version`)
2. Confirm signing hygiene:
   - `git check-ignore keystore/keystore.properties` succeeds and `keystore/keystore.properties` exists locally.
   - `plugins/withReleaseSigning.js` contains zero plaintext keystore passwords.
3. Verify sprite sheets are PNG-8 (`mode=P`, not 32-bit `RGBA`):
   - Inspect `assets/images/` and `assets/whale/` with Pillow; re-quantize any unintended `RGBA` sprite sheet >20 KB in-place (`alpha < 16 -> 0`, `FASTOCTREE`, 256 colors, `dither=NONE`, `optimize=True, compress_level=9`), preserving exact row counts and 1px `alpha == 0` cell borders. Never run legacy 5-row scripts (`repack-smart-sprites.py`, `build-and-optimize-assets.py`) on 8×8 visitor sheets.

## 2. Full Verification Gate (Must Pass 100%)
Run before building:
- `npx tsc --noEmit`
- `npx expo lint`
- `npm run check:optimization` (all checks must pass; wire any new standalone `scripts/check-*.cjs` into `scripts/check-optimization.cjs`)
- If `modules/app-updater/` changed: `android\gradlew.bat :app-updater:testDebugUnitTest` (from `android/`)

## 3. Build Release APK
1. Run `npm run android:apk` (`node scripts/build-android-apk.cjs`, which executes `expo prebuild --platform android --no-install` + `:app:assembleRelease -PreactNativeArchitectures=arm64-v8a --console=plain`).
2. Run `node scripts/check-native-sync.cjs` post-prebuild.
3. Copy `android/app/build/outputs/apk/release/app-release.apk` to `output/v<version>/Dark-Study-<version>-arm64-v8a.apk`.

## 4. Mandatory Deep APK Audit
Write a short Python inspection script in scratch (avoid complex multi-line `python -c` quotes in Windows PowerShell 5.1) and verify ALL items against the previous release APK:
1. **Size breakdown**: Compare total bytes and category totals (`lib/`, `assets/index.android.bundle`, `res/`, `classes*.dex`, `resources.arsc`, `META-INF/`). Confirm `assets/index.android.bundle` is DEFLATED (`compress_type == 8`).
2. **Optional bloat absent**: Confirm `MaterialSymbols_400Regular` (`*.ttf` besides `Ionicons.ttf`) and `@expo/ui` runtime are absent from the APK & Hermes bundle.
3. **Locale filtering**: Run `aapt2 dump resources <apk>` and confirm `zh`, `zh-rCN`, `zh-rTW`, `zh-rHK`, and default (`en`) are retained while unused foreign locales are stripped.
4. **Manifest permissions & version**: Run `aapt2 dump badging` / `xmltree` and confirm exact `versionName`/`versionCode` and **absence** of `READ_MEDIA_AUDIO` and `READ_MEDIA_VIDEO`.
5. **Genuine WebP launcher icons**: Check binary headers of all `mipmap-*/ic_launcher*.webp` entries in the APK — must start with `RIFF....WEBPVP8L` (zero `\x89PNG` fake WebPs).
6. **Overwrite-install signature match**: Run `apksigner verify --print-certs` on both the new APK and the previous release APK and confirm identical SHA-256 certificate digest (`0cfde481cbd9d62f909b7b0c7de9d8996786aea5cbe71c3b012d699f5da66cfd`).
