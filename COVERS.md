# Cover art pipeline

The 12 product covers are built in two steps, so that artwork and typography
stay separate concerns.

1. **Scene art** — `node scripts/gen-art.mjs` asks an image model for a
   *textless* still life per subject (history, psychology, exam prep). Prompts
   deliberately forbid lettering, because models garble written words. The free
   provider stamps a logo in the bottom-right corner, so `compose_covers.py`
   crops that strip away. Raw files land in `public/art/raw/`.
2. **Typography** — `python3 scripts/compose_covers.py` lays the real title,
   subject tag, blurb and price band over the art with Pillow, using measured
   text widths (`fit_text` shrinks until every line fits). Nothing on a cover is
   drawn by the image model, so every word is spelled correctly and consistent
   across the set.

`scripts/gen-covers-fallback.mjs` is the older single-step path kept for
reference: it asked for the whole cover as one image and could not guarantee
legible type.

| file | role |
| --- | --- |
| `scripts/gen-art.mjs` | textless scene art, rate-limited fetch + retries |
| `scripts/compose_covers.py` | crop watermark, scrim, title/blurb/price, 1024×1024 PNG |
| `scripts/gen-covers-fallback.mjs` | legacy single-shot generator |
