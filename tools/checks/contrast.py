"""Text contrast on the glass, measured on screenshots: axe cannot see the glass (a WebGL canvas behind the cards),
so it judges text against the plain page colour. Per text element in the visible cards: the background is the
median of its box, the text the 5 % darkest (or lightest, for light
text) pixels of the tight box around the words; contrast as WCAG, at least 4.5:1
(3:1 for headings). Run with ?glass=off, axe checks the colours a browser without WebGL2 shows (the harness).
Usage: contrast.py [w h ...]   (default 390x844 and 1440x900)"""
import io
import sys
from PIL import Image
from playwright.sync_api import sync_playwright
from common import SITE, TABS, launch, Tally

SIZES = [(390, 844), (1440, 900)]
if len(sys.argv) > 2:
    SIZES = [tuple(map(int, sys.argv[i:i + 2])) for i in range(1, len(sys.argv), 2)]


def lum(rgb):
    def ch(c):
        c /= 255
        return c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4
    r, g, b = rgb
    return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b)


t = Tally("contrast")
with sync_playwright() as p:
    b = launch(p, "chromium")
    for w, h in SIZES:
        phone = w < 600
        pg = b.new_context(viewport={"width": w, "height": h}, device_scale_factor=2, is_mobile=phone, has_touch=phone).new_page()
        pg.goto(SITE)
        pg.wait_for_timeout(3000)
        worst = []
        for tab in TABS:
            pg.click(f"#{tab}-tab")
            pg.wait_for_timeout(1200)
            # tight boxes around the words themselves (a skill tile is mostly empty: its whole box would hide its label)
            boxes = pg.evaluate("""() => {
                const out = [], seen = new Set(), range = document.createRange();
                for (const card of document.querySelectorAll('.tab-pane.active .card')) {
                    const walk = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
                    while (walk.nextNode()) {
                        const n = walk.currentNode, el = n.parentElement;
                        if (!n.textContent.trim() || seen.has(el)) continue;
                        const slide = el.closest('.carousel-item, .slide');
                        if (slide && !slide.matches('.active, .on')) continue;
                        if (getComputedStyle(el).visibility !== 'visible' || el.closest('iframe, .sheet, .visually-hidden')) continue;
                        const own = el.getBoundingClientRect();
                        if (own.width < 2 || own.height < 2) continue;        // text for screen readers only
                        range.selectNodeContents(n);
                        const r = range.getBoundingClientRect();
                        if (r.width < 20 || r.height < 8 || r.top < 0 || r.bottom > innerHeight) continue;
                        seen.add(el);
                        const cs = getComputedStyle(el), size = parseFloat(cs.fontSize);
                        out.push({ x: r.x, y: r.y, w: r.width, h: r.height, color: cs.color.match(/[\\d.]+/g).slice(0, 3).map(Number),
                                   big: size >= 24 || (size >= 18.66 && Number(cs.fontWeight) >= 700), t: n.textContent.trim().slice(0, 30) });
                    }
                }
                return out.slice(0, 80); }""")
            for bx in boxes:
                png = pg.screenshot(clip={"x": bx["x"], "y": bx["y"], "width": bx["w"], "height": bx["h"]})
                raw = Image.open(io.BytesIO(png)).convert("RGB").tobytes()
                px = sorted(lum(raw[i:i + 3]) for i in range(0, len(raw), 3))
                bg = px[len(px) // 2]
                dark_text = lum(bx["color"]) < bg
                fg = px[int(len(px) * 0.05)] if dark_text else px[int(len(px) * 0.95)]
                ratio = (max(bg, fg) + 0.05) / (min(bg, fg) + 0.05)
                worst.append((ratio, tab, bx["t"], bx["big"]))
        fails = [x for x in worst if x[0] < (3.0 if x[3] else 4.5)]
        lowest = min(worst)
        t.check(not fails, f"{w}x{h}: {len(worst)} text boxes on the glass, lowest {lowest[0]:.1f}:1 ({lowest[1]}: {lowest[2]!r})"
                + "".join(f"\n       {r:.1f}:1 {tab}: {txt!r}" for r, tab, txt, _ in sorted(fails)[:8]))
        pg.close()
    b.close()
t.done()
