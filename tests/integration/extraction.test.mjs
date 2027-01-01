import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

const win = process.platform === "win32";
const candidates = win ? [["py", "-3"], ["py", "-3.14"], ["python"]] : [["python3"], ["python"]];
const ready = ([cmd, ...args], code) =>
  spawnSync(cmd, [...args, "-B", "-c", code], { stdio: "ignore" }).status === 0;
const python = candidates.find(c => ready(c, "import sys; assert sys.version_info >= (3, 11)"));
const pdf = python && candidates.find(c => ready(c, "import sys, pymupdf; assert sys.version_info >= (3, 11)"));
const fixture = "tests/integration/extraction.py";

test("Reject unsafe ZIP members, mismatched sizes and wrong checksums", {
  skip: !python && "Optional extraction tests require Python 3.11+"
}, () => {
  const [cmd, ...args] = python;
  execFileSync(cmd, [...args, "-B", fixture], { stdio: "pipe" });
});

test("Inspect a shared booklet, its formula, choices, diagram, table and scanned page", {
  skip: !pdf && "Optional page extraction requires PyMuPDF"
}, t => {
  const local = win
    ? spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command",
      "[Windows.Media.Ocr.OcrEngine,Windows.Media.Ocr,ContentType=WindowsRuntime]::AvailableRecognizerLanguages.LanguageTag"])
    : spawnSync("tesseract", ["--list-langs"]);
  const hasOCR = local.status === 0 && /\b(?:bg|bul)\b/.test(local.stdout.toString());
  if (!hasOCR) t.diagnostic("Bulgarian OCR unavailable, checking rendered scans only");
  const [cmd, ...args] = pdf;
  const dir = mkdtempSync(join(tmpdir(), "archive-extraction-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  execFileSync(cmd, [...args, "-B", fixture, join(dir, "booklet"), hasOCR ? "auto" : "never"]);
});
