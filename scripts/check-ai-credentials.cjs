const assert = require("node:assert/strict");
const createLoader = require("./load-project-ts.cjs");

function createDeferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function createEnv(options = {}) {
  const disk = new Map(options.initialDisk ?? []);
  const secure = new Map(options.initialSecure ?? []);
  const secureCalls = { get: [], set: [], del: [] };
  const platform = { OS: options.os ?? "android" };

  const asyncStorage = {
    getItem: async (key) => disk.get(key) ?? null,
    setItem: async (key, value) => {
      disk.set(key, value);
    },
    removeItem: async (key) => {
      disk.delete(key);
    },
    multiGet: async (keys) => keys.map((key) => [key, disk.get(key) ?? null]),
    multiSet: async (rows) => {
      for (const [key, value] of rows) disk.set(key, value);
    },
    multiRemove: async (keys) => {
      for (const key of keys) disk.delete(key);
    },
  };

  let getOverride = null;
  let setOverride = null;
  let deleteOverride = null;

  const secureStore = {
    WHEN_UNLOCKED_THIS_DEVICE_ONLY: 5,
    getItemAsync: async (key) => {
      secureCalls.get.push(key);
      if (getOverride) return getOverride(key);
      return secure.has(key) ? secure.get(key) : null;
    },
    setItemAsync: async (key, value, opts) => {
      secureCalls.set.push({ key, value, opts });
      if (setOverride) return setOverride(key, value, opts);
      secure.set(key, value);
    },
    deleteItemAsync: async (key) => {
      secureCalls.del.push(key);
      if (deleteOverride) return deleteOverride(key);
      secure.delete(key);
    },
  };

  const load = createLoader({
    "@react-native-async-storage/async-storage": asyncStorage,
    "react-native": { Platform: platform },
    "expo-secure-store": secureStore,
  });

  return {
    disk,
    secure,
    secureCalls,
    platform,
    load,
    setGetOverride: (fn) => {
      getOverride = fn;
    },
    setSetOverride: (fn) => {
      setOverride = fn;
    },
    setDeleteOverride: (fn) => {
      deleteOverride = fn;
    },
  };
}

async function flushAll(load) {
  const { flushPendingWrites } = load("src/utils/coalescedWriter.ts");
  for (let i = 0; i < 6; i += 1) {
    await new Promise((r) => setTimeout(r, 0));
    await flushPendingWrites();
  }
}

async function testAiCredentialsService() {
  // Native SecureStore behavior
  const nativeEnv = createEnv({ os: "ios" });
  const creds = nativeEnv.load("src/services/aiCredentials.ts");
  assert.equal(await creds.getAiApiKey(), "");

  await creds.setAiApiKey("  sk-native-secret  ");
  assert.equal(nativeEnv.secure.get("dark-study.ai-api-key"), "sk-native-secret");
  assert.equal(nativeEnv.secureCalls.set.length, 1);
  assert.deepEqual(nativeEnv.secureCalls.set[0].opts, {
    keychainAccessible: 5,
  });
  assert.equal(await creds.getAiApiKey(), "sk-native-secret");

  // Whitespace-only value deletes from SecureStore
  await creds.setAiApiKey("   ");
  assert.equal(nativeEnv.secure.has("dark-study.ai-api-key"), false);
  assert.equal(nativeEnv.secureCalls.del.length, 1);
  assert.equal(await creds.getAiApiKey(), "");

  // Keystore failures are reported to migration and save callers.
  nativeEnv.setGetOverride(async () => {
    throw new Error("keystore locked");
  });
  await assert.rejects(creds.getAiApiKey(), /keystore locked/);
  nativeEnv.setGetOverride(null);

  nativeEnv.setDeleteOverride(async () => {
    throw new Error("already absent");
  });
  await assert.rejects(creds.deleteAiApiKey(), /already absent/);
  nativeEnv.setDeleteOverride(null);

  // Web in-memory fallback (never calls SecureStore)
  const webEnv = createEnv({ os: "web" });
  const webCreds = webEnv.load("src/services/aiCredentials.ts");
  assert.equal(await webCreds.getAiApiKey(), "");
  await webCreds.setAiApiKey("  sk-web-session  ");
  assert.equal(await webCreds.getAiApiKey(), "sk-web-session");
  await webCreds.setAiApiKey("  ");
  assert.equal(await webCreds.getAiApiKey(), "");
  assert.equal(webEnv.secureCalls.get.length, 0);
  assert.equal(webEnv.secureCalls.set.length, 0);
  assert.equal(webEnv.secureCalls.del.length, 0);
}

function defaultSlot(env) {
  return env.load("src/services/aiCredentials.ts").getAiCredentialSlot();
}

async function testPartializeAndSetApiKey() {
  const env = createEnv({ os: "android" });
  const { useSettings } = env.load("src/store/useSettings.ts");
  await useSettings.persist.rehydrate();
  await useSettings.getState().hydrateApiKey();
  await flushAll(env.load);

  assert.equal(await useSettings.getState().setApiKey("  sk-live-secret  "), true);
  useSettings.getState().setAppearance("dark");
  assert.equal(useSettings.getState().apiKey, "sk-live-secret");
  assert.equal(useSettings.getState().apiKeyHydrated, true);

  await flushAll(env.load);

  // SecureStore receives trimmed key with WHEN_UNLOCKED_THIS_DEVICE_ONLY
  assert.equal(env.secure.get(defaultSlot(env)), "sk-live-secret");
  assert.deepEqual(env.secureCalls.set[env.secureCalls.set.length - 1].opts, {
    keychainAccessible: 5,
  });

  // Persisted AsyncStorage snapshot NEVER contains apiKey or apiKeyHydrated
  const raw = env.disk.get("dark-study-settings");
  assert(raw, "dark-study-settings should be persisted");
  assert(!raw.includes("sk-live-secret"), "plaintext key must never be persisted");
  const parsed = JSON.parse(raw);
  assert.equal(parsed.state.appearance, "dark");
  assert.equal(Object.hasOwn(parsed.state, "apiKey"), false);
  assert.equal(Object.hasOwn(parsed.state, "apiKeyHydrated"), false);

  // Clearing apiKey deletes from SecureStore and still never leaks into AsyncStorage
  assert.equal(await useSettings.getState().setApiKey("   "), true);
  assert.equal(useSettings.getState().apiKey, "");
  await flushAll(env.load);
  assert.equal(env.secure.has(defaultSlot(env)), false);
  const rawAfterClear = env.disk.get("dark-study-settings");
  const parsedAfterClear = JSON.parse(rawAfterClear);
  assert.equal(Object.hasOwn(parsedAfterClear.state, "apiKey"), false);
  assert.equal(Object.hasOwn(parsedAfterClear.state, "apiKeyHydrated"), false);
}

async function testLegacyMigrationFromMainKey() {
  const env = createEnv({
    os: "android",
    initialDisk: [
      [
        "dark-study-settings",
        JSON.stringify({
          version: 0,
          state: {
            apiKey: "  sk-legacy-plaintext  ",
            appearance: "dark",
            material: "clear",
            whalePhrase: "旧口令",
          },
        }),
      ],
    ],
  });

  const { useSettings } = env.load("src/store/useSettings.ts");
  await useSettings.persist.rehydrate();
  await useSettings.getState().hydrateApiKey();
  await flushAll(env.load);

  assert.equal(useSettings.getState().apiKey, "sk-legacy-plaintext");
  assert.equal(useSettings.getState().apiKeyHydrated, true);
  assert.equal(useSettings.getState().appearance, "dark");
  assert.equal(useSettings.getState().material, "prism");
  assert.equal(useSettings.getState().whalePhrase, "旧口令");

  // Migrated into SecureStore
  assert.equal(env.secure.get(defaultSlot(env)), "sk-legacy-plaintext");

  // Scrubbed from AsyncStorage
  const raw = env.disk.get("dark-study-settings");
  assert(raw, "settings must remain persisted after scrub");
  assert(!raw.includes("sk-legacy-plaintext"), "legacy plaintext key must be scrubbed");
  const parsed = JSON.parse(raw);
  assert.equal(Object.hasOwn(parsed.state, "apiKey"), false);
  assert.equal(Object.hasOwn(parsed.state, "apiKeyHydrated"), false);
  assert.equal(parsed.state.appearance, "dark");
  assert.equal(parsed.state.material, "prism");
}

async function testLegacyMigrationFromCourseflowFallback() {
  const env = createEnv({
    os: "android",
    initialDisk: [
      [
        "courseflow-settings",
        JSON.stringify({
          version: 0,
          state: {
            apiKey: "sk-courseflow-old",
            showWeekend: false,
          },
        }),
      ],
    ],
  });

  const { useSettings } = env.load("src/store/useSettings.ts");
  await useSettings.persist.rehydrate();
  await useSettings.getState().hydrateApiKey();
  await flushAll(env.load);

  assert.equal(useSettings.getState().apiKey, "sk-courseflow-old");
  assert.equal(useSettings.getState().apiKeyHydrated, true);
  assert.equal(useSettings.getState().showWeekend, false);
  assert.equal(env.secure.get(defaultSlot(env)), "sk-courseflow-old");

  const raw = env.disk.get("dark-study-settings");
  assert(raw && !raw.includes("sk-courseflow-old"));
  const parsed = JSON.parse(raw);
  assert.equal(Object.hasOwn(parsed.state, "apiKey"), false);
  assert.equal(parsed.state.showWeekend, false);
  assert.equal(
    env.disk.has("courseflow-settings"),
    false,
    "legacy courseflow-settings key must be removed so no plaintext key remains",
  );
}

async function testHydrateFromSecureStore() {
  const env = createEnv({
    os: "android",
    initialDisk: [
      [
        "dark-study-settings",
        JSON.stringify({
          version: 0,
          state: { appearance: "light" },
        }),
      ],
    ],
    initialSecure: [["dark-study.ai-api-key", "sk-secure-stored"]],
  });

  const { useSettings } = env.load("src/store/useSettings.ts");
  await useSettings.persist.rehydrate();
  await useSettings.getState().hydrateApiKey();
  await flushAll(env.load);

  assert.equal(useSettings.getState().apiKey, "sk-secure-stored");
  assert.equal(useSettings.getState().apiKeyHydrated, true);
  assert.equal(useSettings.getState().appearance, "light");

  const raw = env.disk.get("dark-study-settings");
  assert(!raw.includes("sk-secure-stored"));
  const parsed = JSON.parse(raw);
  assert.equal(Object.hasOwn(parsed.state, "apiKey"), false);
  assert.equal(Object.hasOwn(parsed.state, "apiKeyHydrated"), false);
}

async function testStaleHydrateDoesNotClobberNewerSetApiKey() {
  const env = createEnv({
    os: "android",
    initialDisk: [
      [
        "dark-study-settings",
        JSON.stringify({ version: 0, state: { appearance: "system" } }),
      ],
    ],
    initialSecure: [["dark-study.ai-api-key", "sk-stale-old"]],
  });

  const { useSettings } = env.load("src/store/useSettings.ts");
  await useSettings.persist.rehydrate();
  await useSettings.getState().hydrateApiKey();

  const pendingRead = createDeferred();
  env.setGetOverride(async (slot) =>
    slot === defaultSlot(env) ? pendingRead.promise : null,
  );

  // Explicitly start a slow hydrateApiKey while SecureStore.getItemAsync is in flight
  const slowHydrate = useSettings.getState().hydrateApiKey();
  await new Promise((r) => setTimeout(r, 0));

  // User saves a newer key while the async read is still pending
  const newSave = useSettings.getState().setApiKey("  sk-fresh-user-key  ");

  // Stale async read finally resolves with the old key
  pendingRead.resolve("sk-stale-old");
  await slowHydrate;
  assert.equal(await newSave, true);
  await flushAll(env.load);

  assert.equal(
    useSettings.getState().apiKey,
    "sk-fresh-user-key",
    "stale async hydrateApiKey must never clobber a newer setApiKey call",
  );
  assert.equal(
    env.secure.get(defaultSlot(env)),
    "sk-fresh-user-key",
    "SecureStore must hold the newer user key",
  );
}

async function testLegacyMigrationPreservesExistingSecureStoreKey() {
  const env = createEnv({
    os: "android",
    initialDisk: [
      [
        "dark-study-settings",
        JSON.stringify({
          version: 0,
          state: {
            apiKey: "sk-older-legacy",
            appearance: "dark",
          },
        }),
      ],
    ],
    initialSecure: [["dark-study.ai-api-key", "sk-newer-secure"]],
  });

  const { useSettings } = env.load("src/store/useSettings.ts");
  await useSettings.persist.rehydrate();
  await useSettings.getState().hydrateApiKey();
  await flushAll(env.load);

  assert.equal(
    useSettings.getState().apiKey,
    "sk-newer-secure",
    "existing SecureStore key must win over stale un-scrubbed legacy key",
  );
  assert.equal(useSettings.getState().apiKeyHydrated, true);
  assert.equal(env.secure.get(defaultSlot(env)), "sk-newer-secure");
  assert.equal(env.secureCalls.set.length, 1);
  assert.equal(env.secure.get("dark-study.ai-api-key"), undefined);
  assert.equal(env.secureCalls.set[0].value, "sk-newer-secure");

  const raw = env.disk.get("dark-study-settings");
  assert(raw && !raw.includes("sk-older-legacy"), "stale legacy plaintext key must still be scrubbed");
  const parsed = JSON.parse(raw);
  assert.equal(Object.hasOwn(parsed.state, "apiKey"), false);
  assert.equal(Object.hasOwn(parsed.state, "apiKeyHydrated"), false);
  assert.equal(parsed.state.appearance, "dark");
}

async function testConcurrentHydratePreservesLegacyKeyOnMigrationFailure() {
  const env = createEnv({
    os: "android",
    initialDisk: [
      [
        "dark-study-settings",
        JSON.stringify({
          version: 0,
          state: {
            apiKey: "sk-legacy-preserved",
            appearance: "light",
          },
        }),
      ],
    ],
  });

  const pendingFail = createDeferred();
  env.setSetOverride(async () => pendingFail.promise);

  const { useSettings } = env.load("src/store/useSettings.ts");
  await useSettings.persist.rehydrate();

  // Call #1 (started by onRehydrateStorage) is blocked on setItemAsync; launch concurrent Call #2.
  const concurrentHydrate = useSettings.getState().hydrateApiKey();
  await new Promise((r) => setTimeout(r, 0));

  pendingFail.reject(new Error("keystore locked"));
  await concurrentHydrate;
  await flushAll(env.load);

  assert.equal(
    useSettings.getState().apiKey,
    "sk-legacy-preserved",
    "concurrent hydrateApiKey must not wipe preserved legacy key when migration fails",
  );
  assert.equal(useSettings.getState().apiKeyHydrated, true);
  assert.equal(env.secure.has(defaultSlot(env)), false);
  assert(
    env.disk.get("dark-study-settings").includes("sk-legacy-preserved"),
    "failed migration must not scrub AsyncStorage before SecureStore write succeeds",
  );

  // Once SecureStore recovers, a subsequent hydrateApiKey retries migration and scrubs plaintext.
  env.setSetOverride(null);
  await useSettings.getState().hydrateApiKey();
  await flushAll(env.load);

  assert.equal(useSettings.getState().apiKey, "sk-legacy-preserved");
  assert.equal(env.secure.get(defaultSlot(env)), "sk-legacy-preserved");
  const scrubbedRaw = env.disk.get("dark-study-settings");
  assert(!scrubbedRaw.includes("sk-legacy-preserved"));
  assert.equal(Object.hasOwn(JSON.parse(scrubbedRaw).state, "apiKey"), false);
}

async function testSetApiKeyRejectsSafelyWithoutUnhandledRejection() {
  const env = createEnv({ os: "android" });
  let unhandled = null;
  const onUnhandled = (reason) => {
    unhandled = reason;
  };
  process.on("unhandledRejection", onUnhandled);
  try {
    const { useSettings } = env.load("src/store/useSettings.ts");
    await useSettings.persist.rehydrate();
    await useSettings.getState().hydrateApiKey();

    env.setSetOverride(async () => {
      throw new Error("simulated keychain write failure");
    });

    assert.equal(await useSettings.getState().setApiKey("fixture-write-failure"), false);
    assert.equal(useSettings.getState().apiKey, "");
    await flushAll(env.load);
    assert.equal(unhandled, null, "setApiKey must catch SecureStore errors safely");
  } finally {
    process.off("unhandledRejection", onUnhandled);
  }
}

async function testProviderAndEndpointIsolation() {
  const env = createEnv({
    initialDisk: [["dark-study-settings", JSON.stringify({
      version: 0,
      state: { aiProvider: "siliconflow", aiBaseUrl: "" },
    })]],
    initialSecure: [["dark-study.ai-api-key", "fixture-old"]],
  });
  const { useSettings } = env.load("src/store/useSettings.ts");
  const { getAiCredentialSlot } = env.load("src/services/aiCredentials.ts");
  const hydrate = () => useSettings.getState().hydrateApiKey();
  await useSettings.persist.rehydrate();
  await hydrate();
  assert.equal(useSettings.getState().apiKey, "");
  assert.equal(useSettings.getState().legacyAiKeyAvailable, true);

  useSettings.getState().setAiProvider("deepseek");
  await hydrate();
  assert.equal(useSettings.getState().apiKey, "");
  assert.equal(await useSettings.getState().recoverLegacyAiApiKey(getAiCredentialSlot()), true);
  assert.equal(useSettings.getState().apiKey, "fixture-old");
  assert.equal(env.secure.has("dark-study.ai-api-key"), false);

  useSettings.getState().setAiProvider("siliconflow");
  assert.equal(useSettings.getState().apiKey, "");
  await hydrate();
  assert.equal(useSettings.getState().apiKey, "");
  assert.equal(await useSettings.getState().setApiKey("fixture-sf"), true);

  const { chat, testDeepSeekConnection } = env.load("src/services/deepseek.ts");
  const originalFetch = global.fetch;
  let calls = 0;
  global.fetch = async () => {
    calls += 1;
    throw new Error("unexpected network call");
  };
  try {
    await assert.rejects(chat([{ role: "user", content: "import" }], "fixture-old"), /服务商或接口已更改/);
    await assert.rejects(testDeepSeekConnection("fixture-old"), /服务商或接口已更改/);
    assert.equal(calls, 0);
  } finally {
    global.fetch = originalFetch;
  }

  useSettings.getState().setAiBaseUrl("https://gateway.example/v1");
  assert.equal(useSettings.getState().apiKey, "");
  await hydrate();
  assert.equal(useSettings.getState().apiKey, "");
  await useSettings.getState().setApiKey("fixture-gateway");
  useSettings.getState().setAiBaseUrl("");
  await hydrate();
  assert.equal(useSettings.getState().apiKey, "fixture-sf");

  useSettings.getState().setAiProvider("deepseek");
  await hydrate();
  assert.equal(useSettings.getState().apiKey, "fixture-old");
  assert.equal(await useSettings.getState().setApiKey(""), true);
  useSettings.getState().setAiProvider("siliconflow");
  await hydrate();
  assert.equal(useSettings.getState().apiKey, "fixture-sf");
  await flushAll(env.load);

  const restart = createEnv({ initialDisk: env.disk, initialSecure: env.secure });
  const restartedSettings = restart.load("src/store/useSettings.ts").useSettings;
  await restartedSettings.persist.rehydrate();
  await restartedSettings.getState().hydrateApiKey();
  assert.equal(restartedSettings.getState().apiKey, "fixture-sf");
  restartedSettings.getState().setAiBaseUrl("https://gateway.example/v1/");
  await restartedSettings.getState().hydrateApiKey();
  assert.equal(restartedSettings.getState().apiKey, "fixture-gateway");
}

async function run() {
  await testAiCredentialsService();
  await testPartializeAndSetApiKey();
  await testLegacyMigrationFromMainKey();
  await testLegacyMigrationFromCourseflowFallback();
  await testHydrateFromSecureStore();
  await testStaleHydrateDoesNotClobberNewerSetApiKey();
  await testLegacyMigrationPreservesExistingSecureStoreKey();
  await testConcurrentHydratePreservesLegacyKeyOnMigrationFailure();
  await testSetApiKeyRejectsSafelyWithoutUnhandledRejection();
  await testProviderAndEndpointIsolation();
  console.log(
    "PASS: AI API key SecureStore service, partialize exclusion, legacy migration & scrubbing, scope isolation, race-condition guard, and error safety verified",
  );
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
