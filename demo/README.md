# Visual audit of the storefront

`audit-shop.mjs` drives the live site in a real browser and asserts, after each
interaction, that the thing it claims to change actually changed. Twenty-two
checks. A green build is not evidence; this is.

```bash
node demo/audit-shop.mjs https://jackauswork.github.io/cucu-studio/ ./audit-out
```

It connects to a headless Chromium on port 9334. Screenshots land in the output
directory, one per step, so a failure shows what the page looked like.

## What it caught

- **Checkout crashed** after a valid order: the confirmation panel was written
  after `clear()` had already replaced the DOM node it pointed at.
- **Covers 404'd in production** while working locally: absolute `/covers-hi/`
  paths escaped the `/cucu-studio/` base. Every link and image now goes through
  Vite's `BASE_URL`.
- **A rejected promo kept the old discount**: the field kept its previous value,
  so re-applying typed `CUCU10CUCU10`, the message said it did not match, and the
  total still showed 10% off. Step `10b` locks the fix.
- **Tap targets under 28 px** at 390 px wide, on the cart link and the product
  title link.

## Cover art

`scripts/gen-art.mjs` → `scripts/compose_covers.py`; see `COVERS.md` at the repo
root. Art from an image model, every word typeset with a measured font.
