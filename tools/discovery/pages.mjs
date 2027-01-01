import { isUtf8 } from "node:buffer";
import { JSDOM, VirtualConsole } from "jsdom";
import { download, excludedSource, participantMaterial, sourceURL } from "../archive/http.mjs";
import { klasiraneEntry, klasiraneScope } from "../archive/klasirane.mjs";

const rounds = {
  AUTUMN: /есен|осен|autumn|esen/i,
  WINTER: /зим|winter|zima/i,
  SPRING: /пролет|весен|spring|prolet/i,
  SEMI: /полуфинал|semi/i,
  FINAL: /финал|final/i,
  TEAM: /щафет|отбор|эстафет|relay|team/i,
  MAY: /майск|may/i,
  REG: /областен|областн|регионал|regional/i,
  QUAL: /квалификац|qualif/i,
  SELECTION: /контролн|selection|trial/i,
  MUN: /общинск|municipal/i,
  MAIN: /основен|основн|main/i,
};

function classify(text) {
  if (participantMaterial(text)) return null;
  if (/поправ|корек|исправ|уточнен|errat|correct|revis/i.test(text)) return "correction";
  if (/решени|resheni|solution/i.test(text)) return "solution";
  if (/ключ|отговор|ответ|otgovor|answer|(?:^|[\s_/-])key\b/i.test(text)) return "key";
  if (/задач|задани|услови|тем[аи]|вариант|клас|zadach|test|paper|problem|grade|variant|tema|klass/i.test(text)) return "paper";
  if (/календар|график|регламент|покана|провеждан|състезан|олимпиад|турнир|calendar|schedule|competition/i.test(text)) return "announcement";
  if (/архив|archive|материал/i.test(text) || /^(?:19|20)\d{2}(?:\s*г\.?)?\s/i.test(text)) return "index";
  if (/^\d{1,2}\s+\d{1,2}\.pdf$/i.test(text)) return "paper";
  return null;
}

function relevant(text, year, round) {
  // Retain links with an unknown date or round for visual checking.
  const years = text.match(/(?:19|20)\d{2}/g);
  if (year && years && !years.includes(String(year))) return false;
  const found = Object.keys(rounds).find(key => rounds[key].test(text));
  return !round || !found || found === round.toUpperCase();
}

function linksOnPage(document, options, known) {
  const links = new Map();
  for (const anchor of document.querySelectorAll("a[href]")) {
    let url, path;
    try {
      url = sourceURL(anchor.href);
      if (excludedSource(url) || (klasiraneEntry(document.URL) && !klasiraneScope(url, [document.URL]))) continue;
      path = decodeURIComponent(new URL(url).pathname).split("/").at(-1);
    } catch {
      continue;
    }
    const label = (anchor.textContent.trim() || anchor.title || anchor.querySelector("img")?.alt || path)
      .replace(/\s+/g, " ").trim();
    const text = label + " " + path;
    const entry = klasiraneEntry(url);
    if (entry && (participantMaterial(text) || (options.year && entry.role && entry.year !== Number(options.year)))) continue;
    const kind = entry ? ({ questions: "paper", keys: "key" }[entry.role] ?? "index") : classify(text);
    if (!kind || links.has(url) || url === document.URL || !relevant(text, options.year, options.round)) continue;
    links.set(url, { url, label: label.slice(0, 250), kind, known: known.has(url) });
  }
  return [...links.values()];
}

export async function discover(series, options = {}) {
  const known = new Set();
  for (const value of options.known ?? []) {
    try {
      known.add(sourceURL(value));
    } catch {
      // Historical links to local files are not network resources.
    }
  }
  const checks = [];
  for (const { url } of series.pages) {
    try {
      const page = await download(url, options.fetchImpl ?? fetch, 8 * 1024 * 1024);
      const { sha256 } = page;
      if (!/html/i.test(page.type) && !/<(?:!doctype html|html|body|a\s)/i.test(page.bytes.toString("utf8", 0, 4096))) {
        checks.push({ url, sha256, status: "manual", note: "Inspect this document manually.", links: [] });
        continue;
      }
      // Parse the original bytes to respect charset declarations. Never run page scripts or load subresources.
      const contentType = /^(?:text\/html|application\/xhtml\+xml)/i.test(page.type) ? page.type : "text/html";
      const dom = new JSDOM(page.bytes, {
        url: page.url,
        contentType: isUtf8(page.bytes) && !/charset/i.test(contentType) ? contentType + ";charset=utf-8" : contentType,
        virtualConsole: new VirtualConsole(),
      });
      try {
        const links = linksOnPage(dom.window.document, options, known);
        checks.push(links.length
          ? { url, sha256, status: "checked", links }
          : { url, sha256, status: "manual", note: "No relevant links recognized. Inspect this page manually.", links });
      } finally {
        dom.window.close();
      }
    } catch (error) {
      checks.push({ url, status: "failed", note: error.message, links: [] });
    }
  }
  return checks;
}
