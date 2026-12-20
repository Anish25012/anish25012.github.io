"""
Makes a copy of a CV PDF for the site with the phone number taken out of the
header line. The site must never show a phone number.

  pip install pymupdf
  python scripts/redact-cv.py <cv.pdf> public/cv/<name>.pdf <Roboto.ttf>

The header line is redrawn, centred, in Roboto (the CV's own font; get it from
github.com/google/fonts, ofl/roboto). The script stops if any UK phone number
is still in the text afterwards. Check the result by eye before committing it.
"""
import os
import re
import sys

import pymupdf

PHONE = re.compile(r'(\+44\s?|\b0)\d{4}\s?\d{6}\b')


def main(src: str, dst: str, font_file: str) -> None:
    doc = pymupdf.open(src)
    page = doc[0]
    spans = [s for b in page.get_text('dict')['blocks'] for l in b.get('lines', []) for s in l['spans']]
    span = next(s for s in spans if PHONE.search(s['text']))
    line = re.sub(r'\s*\|\s*' + PHONE.pattern, '', span['text'])
    assert not PHONE.search(line), 'the phone number is not where this script expects it'

    page.add_redact_annot(pymupdf.Rect(span['bbox']) + (-2, -1, 2, 1), fill=(1, 1, 1))
    page.apply_redactions(images=pymupdf.PDF_REDACT_IMAGE_NONE, graphics=pymupdf.PDF_REDACT_LINE_ART_NONE)

    font = pymupdf.Font(fontfile=font_file)
    width = font.text_length(line, span['size'])
    color = tuple(((span['color'] >> shift) & 255) / 255 for shift in (16, 8, 0))
    writer = pymupdf.TextWriter(page.rect, color=color)
    writer.append((page.rect.width / 2 - width / 2, span['origin'][1]), line, font=font, fontsize=span['size'])
    writer.write_text(page)

    doc.subset_fonts()
    name = os.path.basename(dst).removesuffix('.pdf').replace('anish-joshi-cv-', '').replace('-', ' ').capitalize()
    doc.set_metadata({'title': f'Anish Joshi, {name} CV', 'author': 'Anish Joshi', 'creator': '', 'producer': ''})
    doc.save(dst, garbage=4, deflate=True, clean=True)

    text = ''.join(p.get_text() for p in pymupdf.open(dst))
    assert not PHONE.search(text), 'a phone number is still in the output'
    print(f'{dst}: header now reads: {line}')


if __name__ == '__main__':
    main(*sys.argv[1:4])
