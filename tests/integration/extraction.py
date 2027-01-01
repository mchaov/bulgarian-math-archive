"""Offline extraction cases. Pass a new directory to keep the visual fixture."""

import io
import json
import stat
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools" / "extraction"))
from extract import digest, extract, read_bundle


def package(*entries):
    data = io.BytesIO()
    with zipfile.ZipFile(data, "w", compression=zipfile.ZIP_DEFLATED) as archive:
        for name, body in entries:
            archive.writestr(name, body)
    return data.getvalue()


class Bundle(unittest.TestCase):
    def test_inventory(self):
        pdf = b"%PDF-1.6"
        data = package(("5/условие.pdf", pdf), ("6/key.pdf", pdf))
        files = list(read_bundle(data))
        self.assertEqual(files[0], ({"name": "5/условие.pdf", "size": len(pdf), "sha256": digest(pdf)}, pdf))
        self.assertEqual(len(files), 2)
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp) / "bundle.zip"
            path.write_bytes(data)
            output = Path(temp) / "review"
            with self.assertRaisesRegex(ValueError, "checksum"):
                extract(path, output, sha256="0" * 64)
            with self.assertRaisesRegex(ValueError, "inventory"):
                extract(path, output, members=[files[0][0], {**files[1][0], "sha256": "0" * 64}])
            self.assertFalse(output.exists())

    def test_unsafe(self):
        link = zipfile.ZipInfo("link.pdf")
        link.external_attr = (stat.S_IFLNK | 0o777) << 16
        for name in (link, "../escape.pdf", r"..\escape.pdf", "C:/file.pdf", "/abs.pdf",
                     "scripts/run.cmd", "nested.zip", "класиране.pdf", "results/list.pdf", "Paper.pdf"):
            with self.subTest(name=name), self.assertRaises(ValueError):
                list(read_bundle(package(("paper.pdf", b"%PDF-1"), (name, b"%PDF-2"))))
        with self.assertRaises(ValueError):
            list(read_bundle(package(("paper.pdf", b"<html>"))))
        for limit in ("MAX_FILE", "MAX_BUNDLE"):
            with patch("extract." + limit, 3), self.assertRaises(ValueError):
                list(read_bundle(package(("paper.pdf", b"%PDF-1"))))


def fixture(dest, ocr):
    import pymupdf as pdf

    with pdf.open() as booklet:
        page = booklet.new_page(width=365, height=235)
        page.insert_font(fontname="F0", fontbuffer=pdf.Font("helv").buffer)
        page.insert_text((25, 30), "5 клас. Задача 1.  16 + 17 = ?", fontsize=16, fontname="F0")
        page.insert_text((25, 60), "А) 23     Б) 32     В) 33     Г) 43", fontsize=16, fontname="F0")
        page.insert_text((25, 98), "Задача 2. Намерете лицето.", fontsize=16, fontname="F0")
        page.draw_polyline([(25, 126), (25, 205), (130, 205), (25, 126)])
        page.insert_text((200, 156), "3      4", fontsize=16)
        page.insert_text((200, 192), "6      8", fontsize=16)
        page.draw_rect((184, 130, 268, 205))
        page.draw_line((226, 130), (226, 205))
        page.draw_line((184, 167), (268, 167))
        with pdf.open() as scan:
            image = scan.new_page(width=365, height=110)
            image.insert_font(fontname="F0", fontbuffer=pdf.Font("helv").buffer)
            image.insert_text((25, 40), "6 клас. Задача 1.", fontsize=21, fontname="F0")
            image.insert_text((25, 80), "Намерете числото 12345.", fontsize=21, fontname="F0")
            raster = image.get_pixmap(matrix=pdf.Matrix(2, 2))
            copy = booklet.new_page(width=365, height=110)
            copy.insert_image(copy.rect, pixmap=raster)
        data = package(("класове 5 и 6/теми.pdf", booklet.tobytes()))

    dest.mkdir()
    source = dest / "booklet.zip"
    source.write_bytes(data)
    report = extract(source, dest / "preview", sha256=digest(data),
                     language="bg" if sys.platform == "win32" else "bul", ocr=ocr)
    assert report == json.loads((dest / "preview/review.json").read_text(encoding="utf-8"))
    item, = report["documents"]
    assert item["member"] == "класове 5 и 6/теми.pdf"
    first, second = item["pages"]
    assert all(value in first["text"] for value in ("Задача 1.", "16 + 17", "В) 33", "Задача 2."))
    assert first["text"].split()[-4:] == ["3", "4", "6", "8"]
    rendered = pdf.Pixmap(str(dest / "preview" / item["folder"] / first["image"]))
    scale = rendered.width / 365
    # Triangle edge and table cross must remain visible in the review image.
    for x, y in ((25, 167), (226, 167)):
        assert max(rendered.pixel(round(x * scale), round(y * scale))) < 128
    assert not second["text"]
    if ocr == "auto":
        assert "12345" in second["ocr"] and "Задача" in second["ocr"], second["ocr"]
    assert all((dest / "preview" / item["folder"] / page["image"]).read_bytes().startswith(b"\x89PNG")
               for page in item["pages"])


if __name__ == "__main__":
    if len(sys.argv) == 3:
        fixture(Path(sys.argv[1]), sys.argv[2])
    else:
        unittest.main()
