const fs = require("node:fs");
const path = require("node:path");
const { AndroidConfig, withAndroidManifest, withDangerousMod, withMainApplication } = require("@expo/config-plugins");

const RESOURCE_NAME = "school_portal_network_security";
const XML = `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
    <base-config cleartextTrafficPermitted="true" />
</network-security-config>
`;

const POLICY_MARKER = "// Preserve the release HTTP policy for React Native and Expo fetch.";
const POLICY_BLOCK = `${POLICY_MARKER}
    if (!BuildConfig.DEBUG && android.os.Build.VERSION.SDK_INT >= 28) {
      val sharedHttpCache = okhttp3.Cache(java.io.File(applicationContext.cacheDir, "http-cache"), 10L * 1024L * 1024L)
      val requireHttps = okhttp3.Interceptor { chain ->
        val request = chain.request()
        val host = request.url.host
        val isLoopback = host.equals("localhost", ignoreCase = true) ||
          host == "127.0.0.1" ||
          host == "::1" ||
          host == "[::1]"
        if (!request.url.isHttps && !isLoopback) {
          throw java.net.UnknownServiceException("CLEARTEXT communication to \${host} not permitted")
        }
        chain.proceed(request)
      }
      com.facebook.react.modules.network.OkHttpClientProvider.setOkHttpClientFactory {
        com.facebook.react.modules.network.OkHttpClientProvider
          .createClientBuilder()
          .cache(sharedHttpCache)
          .addNetworkInterceptor(requireHttps)
          .build()
      }
    }`;

function replaceExistingPolicyBlock(contents) {
  const markerIdx = contents.indexOf(POLICY_MARKER);
  if (markerIdx === -1) return null;
  const openBrace = contents.indexOf("{", markerIdx);
  if (openBrace === -1) return null;
  let depth = 0;
  for (let i = openBrace; i < contents.length; i += 1) {
    if (contents[i] === "{") depth += 1;
    else if (contents[i] === "}") {
      depth -= 1;
      if (depth === 0) {
        return contents.slice(0, markerIdx) + POLICY_BLOCK + contents.slice(i + 1);
      }
    }
  }
  return null;
}

module.exports = function withSchoolPortalHttp(config) {
  config = withAndroidManifest(config, (cfg) => {
    const application = AndroidConfig.Manifest.getMainApplicationOrThrow(cfg.modResults);
    application.$["android:networkSecurityConfig"] = `@xml/${RESOURCE_NAME}`;
    return cfg;
  });

  config = withMainApplication(config, (cfg) => {
    const { language, contents } = cfg.modResults;
    if (language !== "kt") throw new Error("School portal HTTP requires a Kotlin MainApplication");
    if (
      contents.includes(POLICY_MARKER) &&
      contents.includes("sharedHttpCache") &&
      contents.includes("isLoopback") &&
      !contents.includes(".addInterceptor(requireHttps)")
    ) {
      return cfg;
    }
    const upgraded = replaceExistingPolicyBlock(contents);
    if (upgraded !== null) {
      cfg.modResults.contents = upgraded;
      return cfg;
    }
    const marker = /override fun onCreate\(\) \{\s*super\.onCreate\(\)/;
    if (!marker.test(contents)) throw new Error("Could not configure the Android release HTTP policy");
    cfg.modResults.contents = contents.replace(marker, `$&\n\n    ${POLICY_BLOCK}`);
    return cfg;
  });

  return withDangerousMod(config, ["android", async (cfg) => {
    const xml = path.join(cfg.modRequest.platformProjectRoot, "app", "src", "main", "res", "xml");
    fs.mkdirSync(xml, { recursive: true });
    fs.writeFileSync(path.join(xml, `${RESOURCE_NAME}.xml`), XML);
    return cfg;
  }]);
};
