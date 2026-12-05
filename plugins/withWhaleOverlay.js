const fs = require("node:fs");
const path = require("node:path");
const { withAndroidManifest, withMainApplication, withDangerousMod } = require("@expo/config-plugins");

const OVERLAY_ATLASES = [
  "pet-idle-v3.png",
  "pet-walk-v3.png",
  "pet-greet-v3.png",
  "pet-care-v3.png",
  "pet-rest-v3.png",
  "pet-danceidol-v3.png",
  "pet-dancewiggle-v3.png",
  "pet-dancewaltz-v3.png",
  "pet-spin-v3.png",
  "pet-emote-v3.png",
  "pet-chill-v3.png",
];

function writeAtlasLoader(app, variant, pkg, body) {
  const target = path.join(app, "src", variant, "java", ...pkg.split("."));
  fs.mkdirSync(target, { recursive: true });
  fs.writeFileSync(
    path.join(target, "WhaleOverlayAtlas.kt"),
    `package ${pkg}\n\nimport android.content.Context\nimport java.io.InputStream\n\n${body}\n`,
  );
}

const SPECIAL_USE_SUBTYPE =
  "User-started draggable animated desktop companion, visible above other apps until explicitly dismissed";

/** Native desktop pet; generated Android files are owned by Expo prebuild. */
module.exports = function withWhaleOverlay(config) {
  config = withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults.manifest;
    manifest["uses-permission"] ??= [];
    for (const permission of [
      "SYSTEM_ALERT_WINDOW",
      "FOREGROUND_SERVICE",
      "FOREGROUND_SERVICE_SPECIAL_USE",
      "REQUEST_IGNORE_BATTERY_OPTIMIZATIONS",
    ]) {
      const name = `android.permission.${permission}`;
      if (!manifest["uses-permission"].some((p) => p.$["android:name"] === name)) {
        manifest["uses-permission"].push({ $: { "android:name": name } });
      }
    }
    const app = manifest.application[0];
    app.service ??= [];
    const existing = app.service.find((s) => s.$["android:name"] === ".WhaleOverlayService");
    const serviceEntry = {
      $: {
        "android:name": ".WhaleOverlayService",
        "android:exported": "false",
        "android:stopWithTask": "false",
        "android:foregroundServiceType": "specialUse",
      },
      property: [
        {
          $: {
            "android:name": "android.app.PROPERTY_SPECIAL_USE_FGS_SUBTYPE",
            "android:value": SPECIAL_USE_SUBTYPE,
          },
        },
      ],
    };
    if (!existing) {
      app.service.push(serviceEntry);
    } else {
      existing.$ = { ...existing.$, ...serviceEntry.$ };
      existing.property = serviceEntry.property;
    }
    return cfg;
  });

  config = withMainApplication(config, (cfg) => {
    if (cfg.modResults.language !== "kt") throw new Error("Whale overlay requires a Kotlin MainApplication");
    if (!cfg.modResults.contents.includes("add(WhaleOverlayPackage())")) {
      const marker = /PackageList\(this\)\.packages\.apply\s*\{/;
      if (!marker.test(cfg.modResults.contents)) throw new Error("Could not register WhaleOverlayPackage");
      cfg.modResults.contents = cfg.modResults.contents.replace(
        marker,
        "$&\n          add(WhaleOverlayPackage())",
      );
    }
    return cfg;
  });

  return withDangerousMod(config, [
    "android",
    async (cfg) => {
      const app = path.join(cfg.modRequest.platformProjectRoot, "app");
      const root = path.join(app, "src/main");
      const pkg = cfg.android.package;
      const target = path.join(root, "java", ...pkg.split("."));
      fs.mkdirSync(target, { recursive: true });
      fs.writeFileSync(
        path.join(target, "WhaleOverlay.kt"),
        fs.readFileSync(path.join(__dirname, "whale-overlay/WhaleOverlay.kt"), "utf8").replaceAll("__PACKAGE__", pkg),
      );
      // Debug can run from Metro without embedded drawable resources.
      const assets = path.join(app, "src/debug/assets/whale-overlay");
      fs.mkdirSync(assets, { recursive: true });
      const expectedSet = new Set(OVERLAY_ATLASES);
      for (const existing of fs.readdirSync(assets)) {
        if (!expectedSet.has(existing)) {
          fs.rmSync(path.join(assets, existing), { force: true });
        }
      }
      for (const name of OVERLAY_ATLASES) {
        const src = path.join(cfg.modRequest.projectRoot, "assets/whale", name);
        fs.copyFileSync(src, path.join(assets, name));
        fs.rmSync(path.join(root, "assets/whale-overlay", name), { force: true });
      }
      writeAtlasLoader(app, "debug", pkg,
        'internal fun openWhaleOverlayAtlas(context: Context, file: String): InputStream =\n' +
        '  context.assets.open("whale-overlay/$file")');

      // The release bundle already supplies the same sheets as Metro drawables.
      // Direct R references keep them available when Android shrinks resources.
      const atlasIds = OVERLAY_ATLASES.map(name => {
        const resource = "assets_whale_" + path.basename(name, ".png").replaceAll("-", "");
        return `    "${name}" -> R.drawable.${resource}`;
      }).join("\n");
      writeAtlasLoader(app, "release", pkg, `internal fun openWhaleOverlayAtlas(context: Context, file: String): InputStream {
  val resource = when (file) {
${atlasIds}
    else -> error("Unknown whale atlas: $file")
  }
  return context.resources.openRawResource(resource)
}`);
      return cfg;
    },
  ]);
};
