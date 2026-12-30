"""Public listing photos only. Never convert IDs, signatures or payment evidence here."""
from io import BytesIO

from fastapi import HTTPException
from PIL import Image, ImageOps

from lib.owner_files import MAX_BYTES


def _resize(data: bytes, side: int) -> Image.Image:
    with Image.open(BytesIO(data), formats=("JPEG", "PNG", "WEBP")) as image:
        if image.width * image.height > 24_000_000 or getattr(image, "is_animated", False):
            raise ValueError()
        image.thumbnail((side, side), Image.Resampling.LANCZOS)
        photo = ImageOps.exif_transpose(image).convert("RGBA" if image.has_transparency_data else "RGB")
        photo.info.clear()
        return photo


def card_preview(data: bytes) -> bytes | None:
    """Downsample an older upload directly to card size without re-encoding the original."""
    try:
        photo = _resize(data, 600)
        small = BytesIO()
        photo.save(small, "WEBP", quality=77, method=3)
        if small.tell() < len(data):
            return small.getvalue()
    except (OSError, ValueError, SyntaxError, Image.DecompressionBombError):
        pass
    return None


def encode_photo(data: bytes) -> tuple[bytes, bytes | None]:
    """Normalize orientation, strip location metadata and prepare a smaller card image."""
    try:
        photo = _resize(data, 1600)
        full = BytesIO()
        photo.save(full, "WEBP", quality=83, method=3)
        if full.tell() > MAX_BYTES:
            raise ValueError()
        if max(photo.size) <= 600:
            return full.getvalue(), None
        photo.thumbnail((600, 600), Image.Resampling.LANCZOS)
        small = BytesIO()
        photo.save(small, "WEBP", quality=77, method=3)
        return full.getvalue(), small.getvalue() if small.tell() < full.tell() else None
    except (OSError, ValueError, SyntaxError, Image.DecompressionBombError) as exc:
        raise HTTPException(422, "Choose a readable, still JPEG, PNG or WebP photo up to 24 MP.") from exc
