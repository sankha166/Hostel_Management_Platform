"""Run from backend with python -m unittest tests.test_finance_documents."""
import io
import unittest

from fastapi import HTTPException
from PIL import Image
from pypdf import PdfReader

from lib.payment_docs import MAX_UPLOAD, decode_upload, normalize_document, render_signature


class DocumentTests(unittest.TestCase):
    def test_camera_photos_and_proof(self):
        for fmt in ("JPEG", "PNG", "WEBP"):
            with self.subTest(fmt=fmt):
                buf = io.BytesIO()
                Image.new("RGB", (400, 250), "white").save(buf, fmt)
                data = buf.getvalue()
                proof, mime = normalize_document(data, as_pdf=False)
                self.assertEqual(mime, "image/jpeg")
                self.assertEqual(Image.open(io.BytesIO(proof)).size, (400, 250))
                receipt, mime = normalize_document(data, as_pdf=True)
                self.assertEqual(mime, "application/pdf")
                self.assertEqual(len(PdfReader(io.BytesIO(receipt)).pages), 1)
                self.assertEqual(normalize_document(receipt, as_pdf=True)[0], receipt)

    def test_invalid_upload(self):
        for data in (b"", b"invalid", b"%PDF-invalid", b"x" * (MAX_UPLOAD + 1)):
            with self.assertRaises(HTTPException):
                normalize_document(data, as_pdf=True)
        with self.assertRaises(HTTPException):
            decode_upload("not base 64")

    def test_signature(self):
        png, mime = render_signature([[(10, 12), (115, 77), (128, 22)]])
        self.assertEqual(mime, "image/png")
        self.assertEqual(Image.open(io.BytesIO(png)).size, (800, 240))
        for strokes in ([], [[(5, 5)] * 5], [[(10, 12), (89, 321), (100, 10)]]):
            with self.assertRaises(HTTPException):
                render_signature(strokes)
