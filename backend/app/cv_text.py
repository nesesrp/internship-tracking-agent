"""Turning an uploaded CV file into plain text (classic code, no AI)."""

import io
import re

from pypdf import PdfReader
from pypdf.errors import PdfReadError

MAX_BYTES = 5 * 1024 * 1024
MAX_CHARS = 20_000


class CvFileError(ValueError):
    pass


def _normalise(text: str) -> str:
    text = text.replace("\x00", "")
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()[:MAX_CHARS]


def extract_text(filename: str, data: bytes) -> str:
    if len(data) > MAX_BYTES:
        raise CvFileError("File is too large (max 5 MB).")
    name = filename.lower()
    if name.endswith(".pdf") or data[:5] == b"%PDF-":
        try:
            reader = PdfReader(io.BytesIO(data))
            text = "\n".join(page.extract_text() or "" for page in reader.pages)
        except (PdfReadError, ValueError, KeyError) as e:
            raise CvFileError("Could not read this PDF.") from e
    elif name.endswith((".txt", ".md")):
        text = data.decode("utf-8", errors="replace")
    else:
        raise CvFileError("Please upload a PDF or a .txt file.")
    text = _normalise(text)
    if len(text) < 50:
        raise CvFileError(
            "Could not find enough text in this file. If it is a scanned PDF, paste your CV text instead."
        )
    return text
