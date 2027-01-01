import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

// Only the approved snapshot can establish an exception for the site's name.
// In particular, its metadata APIs, video lookups and ranking pages are absent.
export const klasiraneDigest = "8f98c8140ac2ec5f7185d1febe7993f293090665b319a422bf5c3cb52c086ab4";
let index;

function readIndex() {
  const bytes = readFileSync(new URL("../../sources/klasirane-resources.json", import.meta.url));
  if (createHash("sha256").update(bytes).digest("hex") !== klasiraneDigest) {
    throw Error("Review the changed Klasirane snapshot before using its links");
  }
  const entries = new Map();
  for (const { code, url: page, years } of JSON.parse(bytes).competitions) {
    entries.set(page, Object.freeze({ code, page }));
    for (const { year, rounds } of years) {
      for (const { url: roundPage, round, year_label: yearLabel, groups } of rounds) {
        const listing = Object.freeze({ code, page, roundPage, round });
        entries.set(roundPage, listing);
        for (const row of groups) {
          for (const role of ["questions", "keys"]) {
            if (row[role]) entries.set(row[role], Object.freeze({
              ...listing, year, yearLabel, group: row.group, role, video: row.video,
            }));
          }
        }
      }
    }
  }
  return entries;
}

export function klasiraneEntry(url) {
  if (!url.startsWith("https://klasirane.com/")) return;
  index ??= readIndex();
  return index.get(url);
}

export function klasiraneScope(url, pages) {
  const entry = klasiraneEntry(url);
  return !!entry && pages.some(page => page === entry.page || page === entry.roundPage);
}
