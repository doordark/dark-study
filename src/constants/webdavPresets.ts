export type WebdavPresetId = "jianguoyun" | "nextcloud" | "alist" | "custom";

export interface WebdavPreset {
  id: WebdavPresetId;
  label: string;
  hint: string;
  defaultServerUrl: string;
  placeholderUrl: string;
  usernamePlaceholder: string;
  passwordHint: string;
}

export const DEFAULT_WEBDAV_PRESET: WebdavPresetId = "jianguoyun";
export const DEFAULT_WEBDAV_REMOTE_PATH = "/DarkStudy/dark-study-backup.json";

export const WEBDAV_PRESETS: readonly WebdavPreset[] = [
  {
    id: "jianguoyun",
    label: "坚果云",
    hint: "需在坚果云网页端「账户信息 → 安全选项」中生成第三方应用密码，切勿填写登录密码。",
    defaultServerUrl: "https://dav.jianguoyun.com/dav/",
    placeholderUrl: "https://dav.jianguoyun.com/dav/",
    usernamePlaceholder: "坚果云注册邮箱",
    passwordHint: "第三方应用密码",
  },
  {
    id: "nextcloud",
    label: "Nextcloud",
    hint: "服务器地址通常为 https://你的域名/remote.php/dav/files/用户名/，建议创建应用专用密码。",
    defaultServerUrl: "",
    placeholderUrl: "https://cloud.example.com/remote.php/dav/files/username/",
    usernamePlaceholder: "Nextcloud 用户名",
    passwordHint: "应用专用密码或账号密码",
  },
  {
    id: "alist",
    label: "Alist",
    hint: "适配 Alist / OpenList 自建网盘 WebDAV 接口，地址一般以 /dav/ 结尾。",
    defaultServerUrl: "",
    placeholderUrl: "https://alist.example.com/dav/",
    usernamePlaceholder: "Alist 用户名",
    passwordHint: "Alist 密码",
  },
  {
    id: "custom",
    label: "自定义",
    hint: "兼容群晖 NAS、InfiniCLOUD、TeraCLOUD 等任意标准 WebDAV 服务。",
    defaultServerUrl: "",
    placeholderUrl: "https://dav.example.com/dav/",
    usernamePlaceholder: "WebDAV 用户名",
    passwordHint: "WebDAV 密码或应用密钥",
  },
] as const;

const PRESET_MAP: Record<WebdavPresetId, WebdavPreset> = Object.fromEntries(
  WEBDAV_PRESETS.map((preset) => [preset.id, preset]),
) as Record<WebdavPresetId, WebdavPreset>;

export function isWebdavPresetId(value: unknown): value is WebdavPresetId {
  return typeof value === "string" && Object.hasOwn(PRESET_MAP, value);
}

export function getWebdavPreset(id?: unknown): WebdavPreset {
  return isWebdavPresetId(id) ? PRESET_MAP[id] : PRESET_MAP[DEFAULT_WEBDAV_PRESET];
}
