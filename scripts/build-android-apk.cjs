const { spawnSync } = require("node:child_process");
const { existsSync } = require("node:fs");
const path = require("node:path");

const projectRoot = path.resolve(__dirname, "..");
const isWindows = process.platform === "win32";
const env = { ...process.env };
if (isWindows && !env.ANDROID_HOME && !env.ANDROID_SDK_ROOT && env.LOCALAPPDATA) {
  const defaultSdk = path.join(env.LOCALAPPDATA, "Android", "Sdk");
  if (existsSync(defaultSdk)) env.ANDROID_HOME = defaultSdk;
}

function run(command, args, cwd) {
  const { error, status } = spawnSync(command, args, { cwd, env, stdio: "inherit" });
  if (error) {
    console.error(error.message);
    process.exit(1);
  }
  if (status !== 0) process.exit(status ?? 1);
}

run(process.execPath, [require.resolve("expo/bin/cli"), "prebuild", "--platform", "android", "--no-install"], projectRoot);

const androidRoot = path.join(projectRoot, "android");
const gradleArgs = [":app:assembleRelease", "-PreactNativeArchitectures=arm64-v8a", "--console=plain"];
if (process.argv.includes("--offline")) gradleArgs.push("--offline");
if (isWindows) {
  run(process.env.ComSpec || "cmd.exe", ["/d", "/c", "gradlew.bat", ...gradleArgs], androidRoot);
} else {
  run("./gradlew", gradleArgs, androidRoot);
}
