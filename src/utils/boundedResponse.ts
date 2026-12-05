export async function withRequestDeadline<T>(
  timeoutMs: number,
  parent: AbortSignal | null | undefined,
  run: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  const controller = new AbortController();
  let stop: (error: Error) => void = () => {};
  const interrupted = new Promise<never>((_, reject) => { stop = reject; });
  const cancel = () => {
    stop(new Error("请求已取消"));
    controller.abort();
  };
  parent?.addEventListener("abort", cancel, { once: true });
  const timer = setTimeout(() => {
    stop(new Error("请求超时，请检查网络或服务器地址"));
    controller.abort();
  }, timeoutMs);
  try {
    if (parent?.aborted) cancel();
    return await Promise.race([
      interrupted,
      Promise.resolve().then(() => {
        if (controller.signal.aborted) throw new Error("请求已取消");
        return run(controller.signal);
      }),
    ]);
  } finally {
    clearTimeout(timer);
    parent?.removeEventListener("abort", cancel);
  }
}

export function utf8ByteLength(text: string, limit = Infinity): number {
  let count = 0;
  for (const ch of text) {
    const point = ch.codePointAt(0) ?? 0;
    count += point < 128 ? 1 : point < 2048 ? 2 : point < 65536 ? 3 : 4;
    if (count > limit) break;
  }
  return count;
}

export async function readBoundedResponseText(
  response: Pick<Response, "headers" | "body" | "text">,
  maxBytes: number,
  tooLarge: string,
): Promise<string> {
  const length = Number(response.headers?.get("Content-Length"));
  if (length > maxBytes) {
    void response.body?.cancel().catch(() => {});
    throw new Error(tooLarge);
  }
  if (response.body?.getReader && typeof TextDecoder !== "undefined") {
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let bytes = 0;
    const chunks: string[] = [];
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > maxBytes) {
          void reader.cancel().catch(() => {});
          throw new Error(tooLarge);
        }
        chunks.push(decoder.decode(value, { stream: true }));
      }
      chunks.push(decoder.decode());
      return chunks.join("");
    } finally {
      reader.releaseLock();
    }
  }
  const text = await response.text();
  if (utf8ByteLength(text, maxBytes) > maxBytes) throw new Error(tooLarge);
  return text;
}
