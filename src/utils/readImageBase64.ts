import { bytesToBase64 } from "@/utils/base64";

/** 单张识图原图上限（12 MiB，约 16 MiB Base64），避免超大原图触发内存尖峰 */
export const MAX_IMAGE_IMPORT_BYTES = 12 * 1024 * 1024;
const MAX_CACHED_BASE64_CHARS = Math.ceil((MAX_IMAGE_IMPORT_BYTES * 4) / 3) + 4;
const IMAGE_TOO_LARGE_ERROR =
  "图片体积过大（超过 12 MB），请压缩或裁剪后再识图";

/** 按需从本地 uri 读取图片 base64（仅云端识图时触发，离线 OCR 零编码开销，且不引入顶层原生选择器依赖） */
export async function readImageBase64(
  uri: string,
  cachedBase64?: string,
): Promise<string> {
  if (cachedBase64) {
    if (cachedBase64.length > MAX_CACHED_BASE64_CHARS) {
      throw new Error(IMAGE_TOO_LARGE_ERROR);
    }
    return cachedBase64;
  }
  const { File } = await import("expo-file-system");
  const file = new File(uri);
  if (typeof file.size === "number" && file.size > MAX_IMAGE_IMPORT_BYTES) {
    throw new Error(IMAGE_TOO_LARGE_ERROR);
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.byteLength > MAX_IMAGE_IMPORT_BYTES) {
    throw new Error(IMAGE_TOO_LARGE_ERROR);
  }
  return bytesToBase64(bytes);
}
