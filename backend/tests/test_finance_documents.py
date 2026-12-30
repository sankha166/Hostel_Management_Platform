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

    def test_compact_receipt_sizes_and_options(self):
        from lib.pdfgen import receipt_pdf

        base = dict(id="89b50ce3-b34c-41e9-951d-444505071583", amount=142500,
                    student_name="Sample Resident", property_name="Sample Residence", type="water",
                    paid_date="2026-12-26", description="Meter reading", method="upi")

        def receipt(data):
            pdf = PdfReader(io.BytesIO(receipt_pdf(data)))
            self.assertEqual(len(pdf.pages), 1)
            page = pdf.pages[0]
            self.assertGreater(page.mediabox.height, page.mediabox.width)
            self.assertIn("INR 1,42,500.00", page.extract_text())
            self.assertIn(base["id"], page.extract_text())
            return page

        simple = receipt({**base, "template": {"category": False, "method": False}})
        self.assertNotIn("Category", simple.extract_text())
        self.assertNotIn("Payment method", simple.extract_text())
        self.assertLess(simple.mediabox.height, 400)
        detailed = receipt({**base, "description": "Meter readings " * 14 + "LAST",
                            "template": {"brand": "Cedar House", "footer": "Received in full"},
                            "approved_at": "2026-12-26T12:00:00+00:00", "approver_name": "Test Owner"})
        self.assertGreater(detailed.mediabox.height, simple.mediabox.height)
        for phrase in ("UPI", "Cedar House", "LAST", "Received in full", "Test Owner"):
            self.assertIn(phrase, detailed.extract_text())

    def test_paid_badge_only_on_issued_receipts(self):
        from lib.receipts import receipt_pdf

        for pid, method, badge in [("rent-1", "bank", "PAID"), ("PREVIEW", "bank", "PREVIEW"),
                                   ("demo-1", "demo", "DEMO")]:
            with self.subTest(badge=badge):
                data = receipt_pdf(dict(id=pid, method=method, amount=4500))
                lines = PdfReader(io.BytesIO(data)).pages[0].extract_text().splitlines()
                # PDF readers may group the adjacent amount and badge on one line.
                labels = {line.removeprefix("INR 4,500.00 ").strip() for line in lines}
                self.assertEqual(labels & {"PAID", "PREVIEW", "DEMO"}, {badge})
                self.assertEqual("AMOUNT PAID" in lines, badge == "PAID")

    def test_receipt_date_room_and_transfer_details(self):
        from lib.pdfgen import receipt_pdf
        from lib.receipts import payment_stamp, receipt_link
        from unittest.mock import patch

        payment = dict(id="receipt-321", paid_at="2026-12-31T19:00:00+00:00", method="bank",
                       student_name="Example Tenant", student_id="TN-1024", room_number="H1-203", bed=2,
                       type="rent", amount=4500, transaction_id="UTR88888888",
                       receipt_account={"ending": "4821", "ifsc": "ABCD0123456", "holder": "Example Host"},
                       property_name="Test Residence")
        self.assertEqual(payment_stamp(payment), ("2027-01-01", "12:30 AM IST"))
        with patch.dict("os.environ", APP_URL="https://example.com/"):
            self.assertEqual(receipt_link(payment["id"]), "https://example.com/receipts/receipt-321")
            page = PdfReader(io.BytesIO(receipt_pdf(payment))).pages[0]
            for word in ("TN-1024", "H1-203", "Bed 2", "12:30 AM IST", "UTR88888888",
                         "Ending 4821", "ABCD0123456", "Example Host", "Bank transfer"):
                self.assertIn(word, page.extract_text())
        with patch.dict("os.environ", APP_URL=""):
            self.assertIsNone(receipt_link(payment["id"]))
            hidden = receipt_pdf({**payment, "template": {"method": False}})
            text = PdfReader(io.BytesIO(hidden)).pages[0].extract_text()
            self.assertNotIn("ABCD0123456", text)
            self.assertNotIn("UTR88888888", text)
            self.assertIn("Scan for the receipt ID", text)
