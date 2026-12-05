const MAX_PAGE_DATA = 600_000;

export type EduPageTable = { format: "grid" | "list"; text: string };

type EduPageMessage =
  | { type: "started" }
  | { type: "error" }
  | { type: "result"; tables: EduPageTable[]; login: boolean };

export function schoolPortalUrl(input: string, allowBareHost = false): string | null {
  const value = input.trim();
  if (!value || /[\s\\]/.test(value)) return null;
  const candidate = allowBareHost && !value.includes("://") ? `https://${value}` : value;
  const match = /^(https?):\/\/([^/?#@%]+)([/?#].*)?$/i.exec(candidate);
  if (!match || !/^(?:\[[0-9a-f:.]+\]|[a-z0-9.\u00a1-\uffff_-]+)(?::[0-9]{1,5})?$/i.test(match[2])) return null;
  const [, scheme, host, suffix = ""] = match;
  if (Number(host.match(/:(\d+)$/)?.[1]) > 65535) return null;
  const path = !suffix || /^[?#]/.test(suffix) ? `/${suffix}` : suffix;
  const url = `${scheme.toLowerCase()}://${host.toLowerCase()}${path}`;
  try {
    const parsed = new URL(url);
    return parsed.hostname && !parsed.username && !parsed.password ? parsed.href : null;
  } catch {
    return null;
  }
}

export function schoolPortalEntry(input: string) {
  const url = schoolPortalUrl(input, true);
  if (!url) return null;
  const httpFallback = schoolPortalUrl(input) ? null : schoolPortalUrl(`http://${input.trim()}`);
  return { url, httpFallback };
}

export function schoolPortalHost(url: string): string {
  return /^https?:\/\/([^/?#]+)/.exec(url)?.[1] ?? "";
}

export function schoolHttpOrigin(url: string): string | null {
  return url.startsWith("http://") ? schoolPortalOrigin(url) : null;
}

export function schoolPortalOrigin(url: string): string | null {
  const host = schoolPortalHost(url);
  if (!host) return null;
  return url.startsWith("http://")
    ? `http://${host.replace(/:80$/, "")}`
    : `https://${host.replace(/:443$/, "")}`;
}

/** Runs only after the user asks to read their displayed timetable. */
export function captureEduPage(nonce: string): string {
  return String.raw`(() => {
    const bridge = window.ReactNativeWebView;
    if (!bridge || typeof bridge.postMessage !== 'function') return;
    const send = (type, fields) => bridge.postMessage(JSON.stringify(Object.assign(
      { nonce: ${JSON.stringify(nonce)}, type }, fields
    )));
    send('started');
    const tables = [];
    const seen = new Set();
    let remaining = ${MAX_PAGE_DATA};
    let login = false;
    let failed = false;
    const clean = (value) => (value || '').replace(/\s+/g, ' ').trim();
    const shown = (el) => el.getClientRects().length > 0 &&
      el.ownerDocument.defaultView.getComputedStyle(el).visibility !== 'hidden';
    const captureTable = (table) => {
      if (!shown(table) || table.rows.length < 2 || table.rows.length > 500) return;
      const allRows = Array.from(table.rows);
      const rows = allRows.filter(shown);
      const headers = rows.slice(0, 6).map(row => Array.from(row.cells, cell => clean(cell.innerText).replace(/\s/g, '')));
      const listHeader = headers.findIndex(cells =>
        cells.some(label => /课程名称|课程名|^课程$|^科目$/.test(label)) &&
        cells.some(label => /星期|周几|上课时间/.test(label)) &&
        cells.some(label => /节次|节数|上课时间/.test(label)));
      if (listHeader >= 0) {
        const text = rows.slice(listHeader).map(row => Array.from(row.cells, cell => clean(cell.innerText)).join('\t')).join('\n');
        return { format: 'list', text };
      }
      const gridHeader = headers.findIndex(cells => new Set(cells.filter(cell =>
        /^(?:(?:星期|周|礼拜)[一二三四五六日天1-7]|Mon|Tue|Wed|Thu|Fri|Sat|Sun)/i.test(cell) && cell.length < 16
      )).size >= 3);
      if (gridHeader < 0 && !table.matches('#kbtable, [id^=kbgrid_table], #ylkbTable, .timetable')) return;
      const copy = table.cloneNode(true);
      const visibleRows = new Set(rows);
      const headerRow = rows[gridHeader];
      const firstRow = headerRow ? allRows.indexOf(headerRow) : 0;
      Array.from(copy.rows).forEach((row, index) => {
        if (index < firstRow || !visibleRows.has(allRows[index])) row.remove();
      });
      copy.querySelectorAll('caption, script, style, iframe, form, input, select, button, textarea, template, object, img, table, [hidden]').forEach(el => el.remove());
      for (const el of [copy, ...copy.querySelectorAll('*')]) {
        for (const attr of Array.from(el.attributes)) {
          if (!['id', 'class', 'rowspan', 'colspan', 'title', 'data-original-title'].includes(attr.name)) el.removeAttribute(attr.name);
        }
      }
      return { format: 'grid', text: copy.outerHTML };
    };
    const visit = (doc, depth) => {
      if (!doc || depth > 4 || seen.has(doc) || seen.size >= 16) return;
      seen.add(doc);
      login = login || Array.from(doc.querySelectorAll('input[type=password]')).some(shown);
      for (const table of doc.querySelectorAll('table')) {
        if (tables.length >= 12 || remaining <= 0) break;
        try {
          const captured = captureTable(table);
          if (!captured || captured.text.length > remaining) continue;
          remaining -= captured.text.length;
          tables.push(captured);
        } catch {
          failed = true;
        }
      }
      for (const frame of doc.querySelectorAll('iframe, frame')) {
        try {
          if (shown(frame)) visit(frame.contentDocument, depth + 1);
        } catch {
          failed = true;
        }
      }
    };
    try {
      visit(document, 0);
    } catch {
      failed = true;
    }
    if (failed && !tables.length && !login) send('error');
    else send('result', { tables, login });
  })(); true;`;
}

export function readEduPageMessage(data: string, nonce: string): EduPageMessage | null {
  if (typeof data !== "string" || data.length > MAX_PAGE_DATA * 2 + 1_000) return null;
  try {
    const value = JSON.parse(data);
    if (value?.nonce !== nonce) return null;
    if (value.type === "started" || value.type === "error") return { type: value.type };
    if (value.type !== "result" || !Array.isArray(value.tables) || value.tables.length > 12) return null;
    let remaining = MAX_PAGE_DATA;
    const tables: EduPageTable[] = [];
    for (const table of value.tables) {
      if (!table || (table.format !== "list" && table.format !== "grid") || typeof table.text !== "string") return null;
      remaining -= table.text.length;
      if (remaining < 0) return null;
      tables.push({ format: table.format, text: table.text });
    }
    return { type: "result", tables, login: value.login === true };
  } catch {
    return null;
  }
}
