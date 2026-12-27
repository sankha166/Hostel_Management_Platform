"""Shared KYC rules independent of database and HTTP endpoints."""

import re
from datetime import date

from models.nexus import KycIn

PAN_RE = re.compile(r"^[A-Z]{5}[0-9]{4}[A-Z]$")
GSTIN_RE = re.compile(r"^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$")
PIN_RE = re.compile(r"^[1-9][0-9]{5}$")
PHONE_RE = re.compile(r"^(\+91[\s-]?)?[6-9][0-9]{4}[\s-]?[0-9]{5}$")
ID_RULES = {
    "aadhaar": (re.compile(r"^[2-9][0-9]{3}\s?[0-9]{4}\s?[0-9]{4}$"), "Aadhaar must be 12 digits"),
    "passport": (re.compile(r"^[A-Z][0-9]{7}$"), "Passport number looks like A1234567"),
    "driving_license": (re.compile(r"^[A-Z]{2}[0-9]{2}[\s-]?[0-9]{4,11}$"), "Driving licence looks like WB0120231234567"),
    "voter_id": (re.compile(r"^[A-Z]{3}[0-9]{7}$"), "Voter ID looks like ABC1234567"),
}


def normalize_kyc(body: KycIn, registered_email: str) -> KycIn:
    # The authenticated registration email is canonical, not a user-editable KYC field.
    body.personal.email = registered_email
    body.personal.whatsapp = body.personal.whatsapp.strip()
    if body.business.host_type == "individual":
        body.business.legal_name = body.personal.full_name.strip()
    if not body.business.gst_registered:
        # Retain a legacy non-GST supporting document as a trade licence, not a GST certificate.
        if body.docs.business_doc and not body.docs.trade_license_doc and body.business.trade_license:
            body.docs.trade_license_doc = body.docs.business_doc
        body.business.gstin = ""
        body.docs.business_doc = ""
    return body


def validate_kyc(k: dict) -> list[str]:
    p, a, b, i, d = k["personal"], k["address"], k["business"], k["identity"], k["docs"]
    errs = []
    if len(p["full_name"].strip()) < 3: errs.append("Full name")
    try:
        if date.fromisoformat(p["dob"]) > date.today(): raise ValueError()
    except (ValueError, TypeError):
        errs.append("Valid date of birth")
    if not PHONE_RE.match(p["phone"].strip()): errs.append("Valid mobile number")
    if not a["line1"].strip() or not a["state"] or not a["district"].strip() or a["district"] == "__other" or not a["city"].strip(): errs.append("Full address (line, state, district, city)")
    if not PIN_RE.match(a["pincode"].strip()): errs.append("6-digit PIN code")
    rule, msg = ID_RULES[i["id_type"]]
    if not rule.match(i["id_number"].strip().upper()): errs.append(msg)
    if not PAN_RE.match(i["pan_number"].strip().upper()): errs.append("PAN must look like ABCDE1234F")
    if not b["brand_name"].strip(): errs.append("Hostel / PG brand name")
    year = b["operating_since"].strip()
    if not re.fullmatch(r"[0-9]{4}", year) or not 1900 <= int(year) <= date.today().year:
        errs.append("Operating since (year)")
    if b.get("gst_registered") and not GSTIN_RE.fullmatch(b["gstin"].strip().upper()):
        errs.append("Valid GSTIN")
    if p["alt_phone"] and not PHONE_RE.fullmatch(p["alt_phone"].strip()):
        errs.append("Valid alternate phone")
    if p.get("whatsapp") and not PHONE_RE.fullmatch(p["whatsapp"].strip()):
        errs.append("Valid WhatsApp number")
    if b["business_email"] and not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", b["business_email"].strip()):
        errs.append("Valid support email")
    if b.get("host_type", "individual") == "registered_business" and not b["legal_name"].strip(): errs.append("Registered legal business name")
    if not d["photo"]: errs.append("Your photograph")
    if not d.get("id_proof_front"): errs.append("Identity document front upload")
    if not d.get("id_proof_back"): errs.append("Identity document back upload")
    if d.get("id_proof_front") and d.get("id_proof_front") == d.get("id_proof_back"): errs.append("Upload separate front and back identity documents")
    if b.get("gst_registered") and not d["business_doc"]: errs.append("GST certificate upload")
    if not d["pan_card"]: errs.append("PAN card upload")
    return errs

