#!/usr/bin/env python3
"""Add currency signs to the headline font.

Outfit has only $ € £ ¥; for ₸ ₽ ₺ ₹ and the rest the phone falls back to
another font and the sign looks foreign next to the digits. This copies the
signs from Plus Jakarta Sans at the same weight, scaled to Outfit's digits,
into assets/fonts. Run again after updating either font package:

    python3 -m venv /tmp/fv && /tmp/fv/bin/pip install fonttools
    /tmp/fv/bin/python scripts/merge-fonts.py

Both fonts are under the SIL Open Font License, which allows this; the
result gets its own name.
"""
import os
from fontTools.ttLib import TTFont
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.ttGlyphPen import TTGlyphPen

ROOT = os.path.join(os.path.dirname(__file__), '..')
PKG = os.path.join(ROOT, 'node_modules/@expo-google-fonts')
PAIRS = [('700Bold', 'Outfit_700Bold'), ('800ExtraBold', 'Outfit_800ExtraBold')]
SIGNS = range(0x20A0, 0x20C1)


def height(font, ch):
    gs = font.getGlyphSet()
    pen = BoundsPen(gs)
    gs[font.getBestCmap()[ord(ch)]].draw(pen)
    return pen.bounds[3]


for weight, name in PAIRS:
    base = TTFont(f'{PKG}/outfit/{weight}/{name}.ttf')
    src = TTFont(f'{PKG}/plus-jakarta-sans/{weight}/PlusJakartaSans_{weight}.ttf')
    have, give = base.getBestCmap(), src.getBestCmap()
    scale = height(base, '0') / height(src, '0')
    gs, added = src.getGlyphSet(), ''
    order = list(base.getGlyphOrder())
    for cp in SIGNS:
        if cp in have or cp not in give:
            continue
        rec = DecomposingRecordingPen(gs)
        gs[give[cp]].draw(rec)
        pen = TTGlyphPen(None)
        rec.replay(TransformPen(pen, (scale, 0, 0, scale, 0, 0)))
        glyph, new = pen.glyph(), f'uni{cp:04X}'
        order.append(new)
        base.setGlyphOrder(order)
        base['glyf'].glyphs[new] = glyph
        glyph.recalcBounds(base['glyf'])
        base['hmtx'][new] = (round(gs[give[cp]].width * scale), getattr(glyph, 'xMin', 0))
        for table in base['cmap'].tables:
            if table.isUnicode():
                table.cmap[cp] = new
        added += chr(cp)
    base['glyf'].glyphOrder = order
    for rec in base['name'].names:
        if rec.nameID in (1, 3, 4, 6, 16):
            rec.string = rec.toUnicode().replace('Outfit', 'FlowOutfit')
    out = os.path.join(ROOT, 'assets/fonts', f'{name}_Signs.ttf')
    base.save(out)
    check = TTFont(out).getBestCmap()
    assert all(ord(c) in check for c in added + '0123456789$€')
    print(f'{name}: scale {scale:.3f}, added {added}')
