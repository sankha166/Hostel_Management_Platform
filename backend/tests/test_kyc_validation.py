"""Regression tests for host-type-specific KYC and the locked login email."""
import unittest

from lib.kyc_validation import normalize_kyc, validate_kyc
from models.nexus import KycIn


def solo() -> KycIn:
    return KycIn(
        personal={"full_name": "Example Owner", "dob": "1990-01-01",
                  "phone": "9876543210", "email": "changed@example.com"},
        address={"line1": "Example Street", "state": "West Bengal", "district": "Kolkata",
                 "city": "Kolkata", "pincode": "700001"},
        business={"host_type": "individual", "brand_name": "Example PG", "operating_since": "2022"},
        identity={"id_type": "aadhaar", "id_number": "234567890123", "pan_number": "ABCDE1234F"},
        docs={"photo": "photo", "id_proof_front": "front", "id_proof_back": "back", "pan_card": "pan"},
    )


class KycValidationTests(unittest.TestCase):
    def test_solo_needs_no_corporate_documents(self):
        body = normalize_kyc(solo(), "registered@example.com")
        self.assertEqual(body.personal.email, "registered@example.com")
        self.assertEqual(body.business.legal_name, "Example Owner")
        self.assertEqual(validate_kyc(body.model_dump()), [])

    def test_solo_hides_stale_gst_when_unregistered(self):
        body = solo()
        body.business.gstin = "19AACCG4820K1Z2"
        body.docs.business_doc = "old-gst"
        normalize_kyc(body, "registered@example.com")
        self.assertEqual(body.business.gstin, "")
        self.assertEqual(body.docs.business_doc, "")
        self.assertEqual(validate_kyc(body.model_dump()), [])

    def test_gst_registered_host_requires_gstin_and_certificate(self):
        body = solo()
        body.business.gst_registered = True
        self.assertIn("Valid GSTIN", validate_kyc(body.model_dump()))
        self.assertIn("GST certificate upload", validate_kyc(body.model_dump()))
        body.business.gstin = "19AACCG4820K1Z2"
        body.docs.business_doc = "gst"
        self.assertEqual(validate_kyc(body.model_dump()), [])

    def test_company_requires_legal_business_name(self):
        body = solo()
        body.business.host_type = "registered_business"
        self.assertIn("Registered legal business name", validate_kyc(body.model_dump()))
        body.business.legal_name = "Example Hosting Company"
        self.assertEqual(validate_kyc(body.model_dump()), [])

    def test_separate_id_uploads_required(self):
        body = solo()
        body.docs.id_proof_front = ""
        body.docs.id_proof_back = ""
        body.docs.id_proof = "legacy-combined"
        errs = validate_kyc(body.model_dump())
        self.assertIn("Identity document front upload", errs)
        self.assertIn("Identity document back upload", errs)
        body.docs.id_proof_front = body.docs.id_proof_back = "same-file"
        self.assertIn("Upload separate front and back identity documents", validate_kyc(body.model_dump()))

    def test_required_address_and_host_fields(self):
        body = solo()
        body.address.district = ""
        body.business.brand_name = ""
        body.business.operating_since = ""
        errs = validate_kyc(body.model_dump())
        self.assertIn("Full address (line, state, district, city)", errs)
        self.assertIn("Hostel / PG brand name", errs)
        self.assertIn("Operating since (year)", errs)


if __name__ == "__main__":
    unittest.main()
