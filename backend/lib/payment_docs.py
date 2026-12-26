"""Private financial attachments, stored in the same transaction as their payment."""
import base64
import io

from fastapi import HTTPException
from PIL import Image, ImageOps, ImageDraw
from pypdf import PdfReader
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen.canvas import Canvas

MAX_UPLOAD = 5 * 1024 * 1024
MAX_ENCODED = 4 * ((MAX_UPLOAD + 2) // 3)


def decode_upload(encoded: str) -> bytes:
    try:
        return base64.b64decode(encoded, validate=True)
    except ValueError:
        raise HTTPException(422, "Unreadable attachment")


def normalize_document(data: bytes, *, as_pdf: bool) -> tuple[bytes, str]:
    if len(data) > MAX_UPLOAD:
        raise HTTPException(413, "Choose a file up to 5 MB")
    try:
        if data.startswith(b"%PDF-"):
            pdf = PdfReader(io.BytesIO(data), strict=True)
            if pdf.is_encrypted or not 1 <= len(pdf.pages) <= 30:
                raise ValueError()
            return data, "application/pdf"
        with Image.open(io.BytesIO(data), formats=("PNG", "JPEG", "WEBP")) as src:
            if src.width * src.height > 20000000 or getattr(src, "is_animated", False):
                raise ValueError()
            img = ImageOps.exif_transpose(src)
            img.thumbnail((2400, 2400))
            rgba = img.convert("RGBA")
            clean = Image.new("RGB", rgba.size, "white")
            clean.paste(rgba, mask=rgba.getchannel("A"))
        out = io.BytesIO()
        clean.save(out, "JPEG", quality=90)
        if not as_pdf:
            return out.getvalue(), "image/jpeg"
        buf = io.BytesIO()
        # Fit the original photo without cropping or adding A4-sized blank margins.
        scale = min(1.0, 540 / clean.width, 1000 / clean.height)
        w, h = clean.width * scale, clean.height * scale
        page = Canvas(buf, pagesize=(w + 16, h + 16))
        page.drawImage(ImageReader(io.BytesIO(out.getvalue())), 8, 8, w, h)
        page.showPage()
        page.save()
        return buf.getvalue(), "application/pdf"
    except Exception:
        raise HTTPException(422, "Use a JPEG, PNG, WebP up to 20 MP or an unlocked PDF of up to 30 pages")


def render_signature(strokes: list[list[tuple[int, int]]]) -> tuple[bytes, str]:
    """Only accept bounded pen coordinates. Render the signed mark on the server."""
    points = [point for line in strokes for point in line]
    if not 3 <= len(points) <= 6000 or any(not (0 <= x <= 800 and 0 <= y <= 240) for x, y in points):
        raise HTTPException(422, "Sign inside the box to approve")
    area = Image.new("RGB", (800, 240), "white")
    draw = ImageDraw.Draw(area)
    for line in strokes:
        if len(line) > 1:
            draw.line(line, fill="#16395b", width=4, joint="curve")
    if sum(area.convert("L").histogram()[:200]) < 100:
        raise HTTPException(422, "Please draw a complete signature")
    buf = io.BytesIO()
    area.save(buf, "PNG")
    return buf.getvalue(), "image/png"


async def save_attachment(db, content: tuple[bytes, str]) -> str:
    from uuid import uuid4
    fid = str(uuid4())
    async with db.connection() as conn:
        await conn.execute(
            "INSERT INTO rn_file_objects(file_id,content,content_type) VALUES (%s,%s,%s)",
            (fid, *content),
        )
    return fid


def student_link(pay: dict) -> str:
    return "/student/stay?tab=" + ("rent" if pay["type"] == "rent" else "bills")
