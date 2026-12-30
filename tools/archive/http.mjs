import { createHash } from "node:crypto";
import { isIP } from "node:net";

// Discovery only looks at configured pages. Archival is a separate, explicit choice.
export function sourceURL(value, base) {
  if (typeof value !== "string" || !value.trim()) throw Error("Missing source URL");
  const url = new URL(value, base);
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.port ||
      [...url.searchParams.keys()].some(k => /^(?:authkey|access_token|token|key|password|signature|sig|sessionid|x-amz-.+)$/i.test(k)) ||
      !url.hostname.includes(".") || isIP(url.hostname) || url.hostname.startsWith("[") ||
      /\.(?:local|localhost|internal|lan|home)\.?$/i.test(url.hostname)) {
    throw new Error("Expected a public URL without credentials");
  }
  url.hash = "";
  return url.href;
}

export function participantMaterial(text) {
  return /класиран|резултат|протокол|спис[ъо]к|участни|награден|диплом|сертификат|регистрац|result|ranking|klasir|protokol|rezultat|приз[её]р|итоги|победител|participant|scores|registration/iu.test(text);
}

export async function download(input, fetchImpl, limit) {
  let url = sourceURL(input);
  const host = new URL(url).hostname.replace(/^www\./, "");
  const signal = AbortSignal.timeout(20000);
  for (let hop = 0; hop <= 3; hop++) {
    if (participantMaterial(decodeURIComponent(url))) throw Error("Participant material is excluded");
    const response = await fetchImpl(url, { signal, redirect: "manual" });
    if (response.status >= 300 && response.status < 400 && response.headers.get("location")) {
      await response.body?.cancel();
      const next = sourceURL(response.headers.get("location"), url);
      if (new URL(next).hostname.replace(/^www\./, "") !== host ||
          (url.startsWith("https:") && !next.startsWith("https:"))) {
        throw new Error("Unsafe redirect. Check the original link manually.");
      }
      url = next;
      continue;
    }
    if (!response.ok || !response.body) {
      await response.body?.cancel();
      throw new Error("HTTP " + response.status);
    }
    let size = 0;
    const chunks = [];
    for await (const chunk of response.body) {
      size += chunk.length;
      if (size > limit) throw new Error("Download exceeds size limit");
      chunks.push(chunk);
    }
    if (!size) throw new Error("Empty document");
    const bytes = Buffer.concat(chunks);
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    return { url, bytes, sha256, type: response.headers.get("content-type") ?? "" };
  }
  throw new Error("Redirect limit exceeded");
}

export function detectFormat({ url, bytes, type }) {
  const path = new URL(url).pathname.toLowerCase();
  const head = bytes.subarray(0, 8).toString("hex");
  let ext;
  if (head.startsWith("255044462d")) ext = "pdf";
  else if (head.startsWith("504b0304")) {
    ext = bytes.includes("word/document.xml") ? "docx" : bytes.includes("xl/workbook.xml") ? "xlsx" : "zip";
  } else if (head === "d0cf11e0a1b11ae1") ext = path.endsWith(".xls") || type.includes("ms-excel") ? "xls" : "doc";
  else if (head === "89504e470d0a1a0a") ext = "png";
  else if (head.startsWith("ffd8ff")) ext = "jpg";
  else if (head.startsWith("47494638")) ext = "gif";
  else if (/^text\/html/i.test(type) && /<(?:!doctype html|html|body)\b/i.test(bytes.toString("utf8", 0, 4096))) ext = "html";
  const expected = path.match(/\.(pdf|docx?|xlsx?|zip|png|jpe?g|gif|html?)$/)?.[1]?.replace("jpeg", "jpg").replace(/^htm$/, "html");
  if (!ext || (expected && ext !== expected)) throw new Error("Unrecognized or mismatched format");
  return ext;
}
