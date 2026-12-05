const {
  withAppBuildGradle,
  withDangerousMod,
  withGradleProperties,
  withProjectBuildGradle,
  withSettingsGradle,
} = require("@expo/config-plugins");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

/**
 * 本地构建签名插件（CNG 工作流）：
 * android/ 目录由 prebuild 生成，模板默认用 debug.keystore 签 release 包。
 * debug 密钥随每次生成随机变化——换机器或 clean prebuild 后签名不一致，
 * 应用内「检查更新」下载的新 APK 会因签名冲突无法覆盖安装。
 * 此插件在构建期按 环境变量 > Gradle 属性 > keystore/keystore.properties 顺序
 * 加载 release 签名凭据（明文凭据不入库；请妥善本地备份 keystore 目录）。
 */

const PREFIX = "DARKSTUDY_RELEASE_";
const PROGUARD_MARKER = "# dark-study-proguard-rules";

/** 构建期 gradle 属性：控制产物体积（prebuild 重生成时自动补回） */
const GRADLE_PROPS = {
  // 真机 APK 默认只打 ARM64；模拟器可在 Gradle 命令行覆盖 ABI。
  reactNativeArchitectures: "arm64-v8a",
  // 直发 APK 压缩原生库与 Hermes JS bundle，Android 安装时会解压。
  "expo.useLegacyPackaging": "true",
  "android.enableBundleCompression": "true",
  "android.enableMinifyInReleaseBuilds": "true",
  // 资源裁剪（移除未被引用的 drawable/布局/字符串）
  "android.enableShrinkResourcesInReleaseBuilds": "true",
  // 不使用 RN Image 的 GIF/WebP 解码（图片统一走 expo-image），省掉对应 native 库
  "expo.gif.enabled": "false",
  "expo.webp.enabled": "false",
  // 不使用 expo-camera 的 MLKit 文档扫描器，剔除 play-services-mlkit-document-scanner
  "expo.camera.document-scanner-enabled": "false",
  // 剔除运行时无关的打包元数据与 commons-codec 语言编码表
  "android.packagingOptions.excludes":
    "org/apache/commons/codec/language/**,META-INF/androidx/**,*.proto,DebugProbesKt.bin,META-INF/*.version,META-INF/NOTICE.md,kotlin-tooling-metadata.json,okhttp3/internal/publicsuffix/NOTICE,META-INF/version-control-info.textproto",
  // 网络不稳定：短超时 + 重试，避免连接挂死后长时间无响应
  "systemProp.org.gradle.internal.http.connectionTimeout": "30000",
  "systemProp.org.gradle.internal.http.socketTimeout": "60000",
  "systemProp.org.gradle.internal.repository.max.retries": "5",
  "systemProp.org.gradle.internal.repository.initial.backoff": "500",
};

/** maven 镜像（国内直连 dl.google.com / repo1 经常挂死） */
const MIRRORS = [
  "https://maven.aliyun.com/repository/google",
  "https://maven.aliyun.com/repository/central",
  "https://mirrors.cloud.tencent.com/nexus/repository/maven-public/",
];

/** R8 规则：Room 生成的 *_Impl 靠反射按类名创建，混淆后会导致 androidx.work 启动崩溃 */
const PROGUARD_RULES = `
${PROGUARD_MARKER}
# androidx.work / Room: R8 会重命名 Room 生成的 *_Impl，反射按类名找不到后启动崩溃
-keep class * extends androidx.room.RoomDatabase { *; }
-keep class androidx.work.impl.WorkDatabase_Impl { *; }
-keep class androidx.work.impl.WorkDatabase { *; }
`;

const SIGNING_LOADER_BLOCK = [
  "def darkStudySigningProps = new java.util.Properties()",
  'def darkStudySigningFile = rootProject.file("../keystore/keystore.properties")',
  "if (darkStudySigningFile.isFile()) {",
  "    darkStudySigningFile.withInputStream { darkStudySigningProps.load(it) }",
  "}",
  "def resolveDarkStudySigning = { String key ->",
  "    def envVal = System.getenv(key)",
  "    if (envVal != null && !envVal.trim().isEmpty()) return envVal.trim()",
  "    def propVal = project.findProperty(key)?.toString()",
  "    if (propVal != null && !propVal.trim().isEmpty()) return propVal.trim()",
  "    def fileVal = darkStudySigningProps.getProperty(key)",
  "    if (fileVal != null && !fileVal.trim().isEmpty()) return fileVal.trim()",
  "    return null",
  "}",
  `def darkStudyStoreFile = resolveDarkStudySigning("${PREFIX}STORE_FILE")`,
  `def darkStudyStorePassword = resolveDarkStudySigning("${PREFIX}STORE_PASSWORD")`,
  `def darkStudyKeyAlias = resolveDarkStudySigning("${PREFIX}KEY_ALIAS")`,
  `def darkStudyKeyPassword = resolveDarkStudySigning("${PREFIX}KEY_PASSWORD")`,
  "def darkStudySigningMissing = [",
  `    "${PREFIX}STORE_FILE": darkStudyStoreFile,`,
  `    "${PREFIX}STORE_PASSWORD": darkStudyStorePassword,`,
  `    "${PREFIX}KEY_ALIAS": darkStudyKeyAlias,`,
  `    "${PREFIX}KEY_PASSWORD": darkStudyKeyPassword,`,
  "].findAll { !it.value }.keySet()",
  "gradle.taskGraph.whenReady { taskGraph ->",
  "    def runningReleaseSigning = taskGraph.allTasks.any { task ->",
  "        def lower = task.name.toLowerCase(java.util.Locale.ROOT)",
  "        task.project == project && lower.contains('release') && (",
  "            lower.contains('package') || lower.contains('assemble') || lower.contains('bundle') || lower.contains('sign')",
  "        )",
  "    }",
  "    if (runningReleaseSigning) {",
  "        if (!darkStudySigningMissing.isEmpty()) {",
  '            throw new GradleException("Missing Android release signing credentials: ${darkStudySigningMissing.join(\', \')}. Provide them via DARKSTUDY_RELEASE_* env vars, Gradle properties, or keystore/keystore.properties.")',
  "        }",
  "        if (!file(darkStudyStoreFile).isFile()) {",
  '            throw new GradleException("Android release keystore file not found: ${file(darkStudyStoreFile)}")',
  "        }",
  "    }",
  "}",
  "",
].join("\n");

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47]);

const mirrorLines = (indent) =>
  MIRRORS.map((u) => `${indent}maven { url '${u}' }\n`).join("");

/** 在 buildscript / allprojects 的 repositories 首位插入镜像 */
function injectMirrorRepos(contents) {
  if (contents.includes("maven.aliyun.com")) return contents;
  return contents
    .replace(
      /(buildscript\s*\{\r?\n\s*repositories\s*\{\r?\n)/,
      (m) => m + mirrorLines("    "),
    )
    .replace(
      /(allprojects\s*\{\r?\n\s*repositories\s*\{\r?\n)/,
      (m) => m + mirrorLines("    "),
    );
}

function applyProps(props, map) {
  for (const [key, value] of Object.entries(map)) {
    const existing = props.find((p) => p.type === "property" && p.key === key);
    if (existing) existing.value = value;
    else props.push({ type: "property", key, value });
  }
}

/** 定位指定名字的大括号块范围（用于精确限定 buildTypes.release / signingConfigs 替换作用域） */
function findBlockRange(source, blockName, fromIndex = 0) {
  const re = new RegExp(`\\b${blockName}\\s*\\{`, "g");
  re.lastIndex = fromIndex;
  const match = re.exec(source);
  if (!match) return null;
  const openBrace = source.indexOf("{", match.index);
  let depth = 0;
  for (let i = openBrace; i < source.length; i += 1) {
    const ch = source[i];
    if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      if (depth === 0) {
        return { start: match.index, openBrace, end: i + 1 };
      }
    }
  }
  return null;
}

function replaceInsideBlock(source, blockRange, replacer) {
  const before = source.slice(0, blockRange.openBrace + 1);
  const body = source.slice(blockRange.openBrace + 1, blockRange.end - 1);
  const after = source.slice(blockRange.end - 1);
  return before + replacer(body) + after;
}

/** 将 Expo 生成的伪 .webp（实为 PNG）启动图标无损转为真正的 VP8L WebP */
function convertFakePngLauncherWebps(platformProjectRoot) {
  const resDir = path.join(platformProjectRoot, "app/src/main/res");
  if (!fs.existsSync(resDir)) return;
  const targets = [];
  for (const entry of fs.readdirSync(resDir, { withFileTypes: true })) {
    if (!entry.isDirectory() || !entry.name.startsWith("mipmap-")) continue;
    const dir = path.join(resDir, entry.name);
    for (const file of fs.readdirSync(dir)) {
      if (!/^ic_launcher.*\.webp$/i.test(file)) continue;
      const fullPath = path.join(dir, file);
      const fd = fs.openSync(fullPath, "r");
      try {
        const header = Buffer.alloc(4);
        const bytesRead = fs.readSync(fd, header, 0, 4, 0);
        if (bytesRead === 4 && header.equals(PNG_MAGIC)) {
          targets.push(fullPath);
        }
      } finally {
        fs.closeSync(fd);
      }
    }
  }
  if (targets.length === 0) return;

  const pyScript = [
    "import os, sys",
    "from PIL import Image",
    "for p in sys.argv[1:]:",
    "    tmp = p + '.vp8l.tmp'",
    "    with Image.open(p) as im:",
    "        im.save(tmp, format='WEBP', lossless=True, method=6)",
    "    os.replace(tmp, p)",
  ].join("\n");

  for (const pyBin of ["python", "python3"]) {
    const res = spawnSync(pyBin, ["-c", pyScript, ...targets], {
      encoding: "utf8",
      windowsHide: true,
    });
    if (!res.error && res.status === 0) return;
  }
  console.warn(
    `[withReleaseSigning] Skipped lossless WebP conversion for ${targets.length} ic_launcher*.webp files (Python/Pillow unavailable).`,
  );
}

function withReleaseSigning(config) {
  // 1) 写入 gradle.properties：仅管理构建体积/网络属性，不覆盖用户签名属性
  config = withGradleProperties(config, (cfg) => {
    applyProps(cfg.modResults, GRADLE_PROPS);
    return cfg;
  });

  // 2) 注入 app/build.gradle：按需凭据加载 + release signingConfig + 仅切换 buildTypes.release + localeFilters
  config = withAppBuildGradle(config, (cfg) => {
    let contents = cfg.modResults.contents;

    if (!contents.includes("resolveDarkStudySigning")) {
      contents = contents.replace(/^(android\s*\{\r?\n)/m, `${SIGNING_LOADER_BLOCK}$1`);
    }

    const signingConfigsBlock = findBlockRange(contents, "signingConfigs");
    if (signingConfigsBlock) {
      const releaseBlockSource = [
        "        release {",
        "            if (darkStudySigningMissing.isEmpty()) {",
        "                storeFile file(darkStudyStoreFile)",
        "                storePassword darkStudyStorePassword",
        "                keyAlias darkStudyKeyAlias",
        "                keyPassword darkStudyKeyPassword",
        "            }",
        "        }",
      ].join("\n");
      const signingBody = contents.slice(signingConfigsBlock.openBrace + 1, signingConfigsBlock.end - 1);
      const existingRelease = findBlockRange(signingBody, "release");
      if (!existingRelease) {
        contents = contents.replace(/(signingConfigs\s*\{\r?\n)/, `$1${releaseBlockSource}\n`);
      } else if (!signingBody.slice(existingRelease.start, existingRelease.end).includes("darkStudyStoreFile")) {
        contents = replaceInsideBlock(contents, signingConfigsBlock, (sBody) => {
          const rel = findBlockRange(sBody, "release");
          if (!rel) return sBody;
          const lineStart = sBody.lastIndexOf("\n", rel.start) + 1;
          return sBody.slice(0, lineStart) + releaseBlockSource + sBody.slice(rel.end);
        });
      }
    }

    const buildTypesBlock = findBlockRange(contents, "buildTypes");
    if (buildTypesBlock) {
      contents = replaceInsideBlock(contents, buildTypesBlock, (btBody) => {
        let updated = btBody;
        const debugBlock = findBlockRange(updated, "debug");
        if (debugBlock) {
          updated = replaceInsideBlock(updated, debugBlock, (dBody) =>
            dBody.replace(/signingConfig\s+signingConfigs\.release/g, "signingConfig signingConfigs.debug"),
          );
        }
        const releaseBlock = findBlockRange(updated, "release");
        if (releaseBlock) {
          updated = replaceInsideBlock(updated, releaseBlock, (rBody) =>
            rBody.replace(/signingConfig\s+signingConfigs\.debug/g, "signingConfig signingConfigs.release"),
          );
        }
        return updated;
      });
    }

    // Tier 3: 仅保留中文与英文资源，剔除 ~86 个无关语言表
    if (!contents.includes("localeFilters")) {
      if (/androidResources\s*\{\r?\n/.test(contents)) {
        contents = contents.replace(
          /(androidResources\s*\{\r?\n)/,
          '$1        localeFilters.addAll(["en", "zh", "zh-rCN", "zh-rTW", "zh-rHK"])\n',
        );
      } else {
        const androidBlock = findBlockRange(contents, "android");
        if (androidBlock) {
          contents = replaceInsideBlock(
            contents,
            androidBlock,
            (aBody) =>
              `${aBody}\n    androidResources {\n        localeFilters.addAll(["en", "zh", "zh-rCN", "zh-rTW", "zh-rHK"])\n    }\n`,
          );
        }
      }
    }

    // Windows 路径超长（>260 字符）修复：AGP 默认的 CMake 3.22.1
    // 自带 ninja 不支持长路径，Fabric codegen 的 .o 文件路径必然超限。
    // CMake 3.31.1 捆绑 ninja 1.12+，配合系统 LongPathsEnabled=1 可正常编译。
    // RNGP 会动态补 path，这里只声明 version，两者自动合并。
    if (!contents.includes("3.31.1")) {
      contents = contents.replace(
        /(android\s*\{\r?\n)/,
        [
          "$1",
          "    externalNativeBuild {",
          "        cmake {",
          '            version "3.31.1"',
          "        }",
          "    }",
          "",
        ].join("\n"),
      );
    }
    cfg.modResults.contents = contents;
    return cfg;
  });

  // 3) android/build.gradle 与 settings.gradle 注入国内 maven 镜像
  config = withProjectBuildGradle(config, (cfg) => {
    cfg.modResults.contents = injectMirrorRepos(cfg.modResults.contents);
    return cfg;
  });
  config = withSettingsGradle(config, (cfg) => {
    let contents = cfg.modResults.contents;
    if (!contents.includes("maven.aliyun.com")) {
      contents = contents.replace(
        /(pluginManagement\s*\{\r?\n)/,
        (m) =>
          m +
          "  repositories {\n" +
          mirrorLines("    ") +
          "    maven { url 'https://maven.aliyun.com/repository/gradle-plugin' }\n" +
          "    gradlePluginPortal()\n" +
          "  }\n",
      );
    }
    cfg.modResults.contents = contents;
    return cfg;
  });

  // 4) ProGuard 规则写入（移除已废弃的 sherpa-onnx/onnxruntime 规则）+ Tier 5 图标无损 VP8L 转换
  return withDangerousMod(config, ["android", async (cfg) => {
    const file = path.join(cfg.modRequest.platformProjectRoot, "app/proguard-rules.pro");
    if (fs.existsSync(file)) {
      let contents = fs.readFileSync(file, "utf8");
      if (!contents.includes(PROGUARD_MARKER) || /sherpa|onnxruntime/i.test(contents)) {
        const filteredLines = contents
          .replace(/\r\n/g, "\n")
          .split("\n")
          .filter(
            (line) =>
              !/sherpa|onnxruntime|R8 合并\/重命名匿名 Function1/i.test(line),
          );
        let cleaned = filteredLines.join("\n").replace(/\n{3,}/g, "\n\n").replace(/\s*$/, "");
        if (!cleaned.includes("androidx.work.impl.WorkDatabase_Impl")) {
          cleaned = `${cleaned}\n${PROGUARD_RULES}`;
        } else if (!cleaned.includes(PROGUARD_MARKER)) {
          cleaned = `${cleaned}\n${PROGUARD_MARKER}\n`;
        } else {
          cleaned = `${cleaned}\n`;
        }
        fs.writeFileSync(file, cleaned);
      }
    }
    convertFakePngLauncherWebps(cfg.modRequest.platformProjectRoot);
    return cfg;
  }]);
}

module.exports = withReleaseSigning;
