"""Extract review copies from a local PDF or PDF bundle. Never open external links.

Install PyMuPDF in a local Python 3.11+ environment. Scans require Windows OCR
or a local Tesseract installation. Compare every page with its numbered PNG.
Use --ocr always for incomplete text layers or --ocr never for manual review.
"""

import argparse
import hashlib
import io
import json
import re
import stat
import subprocess
import sys
import tempfile
import unicodedata
import zipfile
from pathlib import Path


MAX_FILE = 64 * 1024 * 1024
MAX_BUNDLE = 128 * 1024 * 1024
PRIVATE = re.compile(
    r"класиран|резултат|протокол|спис[ъо]к|участни|награден|диплом|сертификат|регистрац"
    r"|result|ranking|klasir|protokol|rezultat|приз[её]р|итоги|победител|participant|scores|registration",
    re.I,
)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def read_bundle(data, encoding="cp437"):
    """Read only inert PDF bytes in memory. Never use a member name as an output path."""
    with zipfile.ZipFile(io.BytesIO(data), metadata_encoding=encoding) as bundle:
        entries = bundle.infolist()
        if len(entries) > 512 or sum(item.file_size for item in entries) > MAX_BUNDLE:
            raise ValueError("ZIP exceeds member or expanded size limit")
        seen = set()
        for item in entries:
            name = item.orig_filename
            key = unicodedata.normalize("NFC", name).casefold()
            parts = name.removesuffix("/").split("/")
            kind = stat.S_IFMT(item.external_attr >> 16)
            if (item.flag_bits & 1 or name != item.filename or key in seen or
                    re.search(r"[\\:\x00-\x1f]", name) or PRIVATE.search(name) or
                    any(part.rstrip(" .") != part or not part for part in parts)):
                raise ValueError("Unsafe ZIP member")
            seen.add(key)
            if item.is_dir() and not item.file_size and kind in (0, stat.S_IFDIR):
                continue
            if (kind not in (0, stat.S_IFREG) or not key.endswith(".pdf") or
                    item.compress_type not in (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED) or
                    not 0 < item.file_size <= MAX_FILE):
                raise ValueError("Unsupported ZIP member or size")
            body = bundle.read(item)  # zipfile verifies the local header and CRC.
            if not body.startswith(b"%PDF-") or len(body) != item.file_size:
                raise ValueError("ZIP member format or size mismatch")
            yield {"name": name, "size": len(body), "sha256": digest(body)}, body


def recognize(path, language):
    if sys.platform == "win32":
        cmd = ["powershell.exe", "-NoProfile", "-NonInteractive", "-File",
               str(Path(__file__).with_name("ocr.ps1")), str(path.resolve()), language]
    else:
        cmd = ["tesseract", str(path), "stdout", "-l", language]
    return subprocess.run(cmd, check=True, stdout=subprocess.PIPE,
                          encoding="utf-8", timeout=60).stdout.strip()


def extract_pages(data, dest, ocr, language):
    import pymupdf

    with pymupdf.open(stream=data, filetype="pdf") as doc:
        if doc.needs_pass or not doc.is_pdf or not 1 <= doc.page_count <= 512:
            raise ValueError("Unsupported document or page count")
        for number, page in enumerate(doc, 1):
            # Bound raster dimensions even for oversized sheets.
            scale = min(3, 3000 / max(page.rect.width, page.rect.height))
            png = dest / f"{number:04}.png"
            page.get_pixmap(matrix=pymupdf.Matrix(scale, scale)).save(str(png))
            text = page.get_text(sort=True).strip()
            row = {"page": number, "image": png.name, "text": text}
            if ocr == "always" or (ocr == "auto" and len(text) < 40):
                row["ocr"] = recognize(png, language)
            yield row


def extract(source, output, sha256=None, members=None, encoding="cp437", ocr="auto", language="bg"):
    if not 0 < source.stat().st_size <= MAX_FILE or PRIVATE.search(source.name):
        raise ValueError("Excluded source or file size")
    data = source.read_bytes()
    result = {"sha256": digest(data), "size": len(data), "documents": []}
    if sha256 is not None and result["sha256"] != sha256:
        raise ValueError("Original checksum mismatch")
    if data.startswith(b"PK\x03\x04"):
        files = list(read_bundle(data, encoding))
        if not files:
            raise ValueError("No PDF members")
        result["members"] = [entry for entry, _ in files]
    elif data.startswith(b"%PDF-"):
        files = [(None, data)]
    else:
        raise ValueError("Expected PDF or ZIP")
    if members is not None and members != result.get("members"):
        raise ValueError("ZIP inventory mismatch")
    if output.exists():
        raise FileExistsError(output)
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=output.parent) as temp:
        staging = Path(temp) / "review"
        for index, (entry, body) in enumerate(files, 1):
            dest = staging / f"{index:03}"
            dest.mkdir(parents=True)
            result["documents"].append({
                "member": entry and entry["name"],
                "folder": dest.name,
                "pages": list(extract_pages(body, dest, ocr, language)),
            })
        (staging / "review.json").write_text(
            json.dumps(result, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        staging.rename(output)
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path, help="New directory inside .work/")
    parser.add_argument("--sha256", help="Expected original SHA-256")
    parser.add_argument("--members", type=Path, help="Expected document.members JSON array")
    parser.add_argument("--encoding", choices=["cp437", "cp1251", "cp866"], default="cp437",
                        help="Legacy ZIP filename encoding for names without a UTF-8 flag")
    parser.add_argument("--ocr", choices=["auto", "always", "never"], default="auto")
    parser.add_argument("--language", default="bg" if sys.platform == "win32" else "bul")
    args = parser.parse_args()
    work = Path(__file__).resolve().parents[2] / ".work"
    if work.resolve() not in args.output.resolve().parents:
        parser.error("Choose a new directory inside .work/")
    if args.members:
        args.members = json.loads(args.members.read_text(encoding="utf-8"))
    extract(**vars(args))
    print(args.output / "review.json")
