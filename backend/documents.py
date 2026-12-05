import math
import re
from collections import Counter
from io import BytesIO

from fastapi import HTTPException
from PIL import Image, ImageOps, UnidentifiedImageError
from pypdf import PdfReader
from pypdf.errors import PyPdfError

MAX_FILE_BYTES = 8 * 1024 * 1024
STOP_WORDS = set('a an and are as at be by can do for from how i in is it of on or the to was were what when where which who why with you'.split())


def terms(text):
    tokens = re.findall(r'\w+(?:\+\+|#|\.\w+)?', text.casefold())
    return [word for word in tokens if (len(word) > 1 or word in {'c', 'r'}) and word not in STOP_WORDS]


def pdf_pages(data):
    if b'%PDF-' not in data[:1024]:
        raise HTTPException(422, 'The PDF could not be read. Try another PDF or paste the text.')
    try:
        reader = PdfReader(BytesIO(data))
        if reader.is_encrypted:
            raise HTTPException(422, 'Unlock the PDF before uploading it.')
        if len(reader.pages) > 60:
            raise HTTPException(422, 'Upload a PDF with 60 pages or fewer.')
        pages = [(number, ' '.join((page.extract_text() or '').split())[:24_000]) for number, page in enumerate(reader.pages, 1)]
    except (PyPdfError, ValueError, TypeError, KeyError, RecursionError) as error:
        raise HTTPException(422, 'The PDF could not be read. Try another PDF or paste the text.') from error
    pages = [(page, text) for page, text in pages if text]
    if not pages:
        raise HTTPException(422, 'This PDF has no searchable text. Use a text-based PDF or paste the content.')
    return pages


def passages(pages, question, limit=5):
    chunks = []
    for page, text in pages:
        words = text.split()
        for start in range(0, len(words), 160):
            excerpt = ' '.join(words[start:start + 200])[:2_000]
            chunks.append({'page': page, 'excerpt': excerpt})
            if start + 200 >= len(words):
                break
    if not chunks:
        return []
    query = set(terms(question))
    counts = [Counter(terms(chunk['excerpt'])) for chunk in chunks]
    average_length = max(1, sum(count.total() for count in counts) / len(counts))
    weights = {term: math.log1p((len(counts) - freq + 0.5) / (freq + 0.5))
               for term in query if (freq := sum(term in count for count in counts))}

    def score(index):
        count = counts[index]
        return sum(weight * count[term] * 2.2 / (count[term] + 1.2 * (0.25 + 0.75 * count.total() / average_length))
                   for term, weight in weights.items() if count[term])

    ranked = sorted(range(len(chunks)), key=score, reverse=True)
    return [chunks[index] for index in ranked[:limit]]


def image_input(data):
    try:
        with Image.open(BytesIO(data), formats=['PNG', 'JPEG', 'WEBP']) as image:
            if image.width * image.height > 20_000_000:
                raise HTTPException(422, 'Select an image with at most 20 megapixels.')
            image = ImageOps.exif_transpose(image)
            image.thumbnail((1600, 1600))
            output = BytesIO()
            image.convert('RGB').save(output, format='JPEG', quality=86)
    except (UnidentifiedImageError, Image.DecompressionBombError, OSError, ValueError) as error:
        raise HTTPException(422, 'Upload a valid PNG, JPEG, or WebP image.') from error
    return 'image/jpeg', output.getvalue()


def match_resume(resume, description):
    wanted = Counter(terms(description))
    top = [word for word, _ in wanted.most_common(30)]
    actual = set(terms(resume))
    matched = [word for word in top if word in actual]
    missing = [word for word in top if word not in actual]
    score = round(100 * len(matched) / len(top)) if top else 0
    return {'score': score, 'matched': matched, 'missing': missing}
