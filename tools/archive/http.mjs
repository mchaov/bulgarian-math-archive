import { createHash } from "node:crypto";
import { isIP } from "node:net";
import { klasiraneEntry } from "./klasirane.mjs";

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

// Keep checking the decoded path and query even on an approved listing.
export function excludedSource(url) {
  const value = klasiraneEntry(url) ? url.slice("https://klasirane.com".length) : url;
  return participantMaterial(decodeURIComponent(value));
}

export async function download(input, fetchImpl, limit) {
  let url = sourceURL(input);
  const host = new URL(url).hostname.replace(/^www\./, "");
  const indexed = klasiraneEntry(url);
  if (indexed && input !== url) throw Error("Expected the indexed source URL");
  const signal = AbortSignal.timeout(20000);
  for (let hop = 0; hop <= 3; hop++) {
    if (excludedSource(url)) throw Error("Participant material is excluded");
    const response = await fetchImpl(url, { signal, redirect: "manual" });
    if (response.status >= 300 && response.status < 400 && response.headers.get("location")) {
      await response.body?.cancel();
      const next = sourceURL(response.headers.get("location"), url);
      if ((indexed && next !== url) || new URL(next).hostname.replace(/^www\./, "") !== host ||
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
    if (indexed?.role && participantMaterial(decodeURIComponent(response.headers.get("content-disposition") ?? ""))) {
      await response.body.cancel();
      throw Error("Participant material is excluded");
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
    const type = response.headers.get("content-type") ?? "";
    if (indexed?.role) detectFormat({ url, bytes, type });
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    return { url, bytes, sha256, type };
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
  if (klasiraneEntry(url)?.role) {
    // Extensionless links serve PDF originals or ZIP bundles. The same routes
    // can also return an HTML error page with HTTP status 200.
    const mime = type.split(";")[0].trim().toLowerCase();
    if (!["pdf", "zip"].includes(ext) || /html|json|xml/.test(mime) ||
        (mime === "application/pdf" && ext !== "pdf") ||
        (/^application\/(?:zip|x-zip-compressed)$/.test(mime) && ext !== "zip")) {
      throw Error("Expected an indexed PDF or ZIP, received a mismatched format");
    }
  }
  if (!ext || (expected && ext !== expected)) throw new Error("Unrecognized or mismatched format");
  return ext;
}
