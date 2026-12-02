"""The rule: every card fits the screen and nothing in a card is reached by scrolling (more content = more pages).
Every card on every tab, at desktop, tablet and phone sizes (upright and on its side).
Usage: fit.py [w h ...]   (default: 8 sizes, 2560x1080 down to 667x375)"""
import sys
from playwright.sync_api import sync_playwright
from common import SITE, TABS, launch, Tally

SIZES = [(2560, 1080), (1440, 900), (1280, 720), (820, 1180), (390, 844), (360, 740), (844, 390), (667, 375)]
if len(sys.argv) > 2:
    SIZES = [tuple(map(int, sys.argv[i:i + 2])) for i in range(1, len(sys.argv), 2)]
CARDS = """() => { const fit = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--fit-h'));
  return [...document.querySelectorAll('.tab-pane.active .card')].map(c => {
    const cc = c.querySelector('.card-content'), cs = getComputedStyle(cc);
    const lim = cc.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    const used = s => { const k = [...s.children]; if (!k.length) return 0;
      return k[k.length - 1].getBoundingClientRect().bottom - k[0].getBoundingClientRect().top; };
    const tall = [...c.querySelectorAll('.carousel-item')].filter(s => used(s) > lim + 2).length;
    return { t: (c.querySelector('h3') || {}).textContent?.trim().slice(0, 28) || '?', h: Math.round(c.offsetHeight), fit,
             scrolls: cc.scrollHeight > cc.clientHeight + 2 || tall > 0 }; }); }"""

t = Tally("fit")
with sync_playwright() as p:
    b = launch(p, "chromium")
    for w, h in SIZES:
        phone = min(w, h) < 600
        pg = b.new_context(viewport={"width": w, "height": h}, device_scale_factor=2, is_mobile=phone, has_touch=phone).new_page()
        errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto(SITE)
        pg.wait_for_timeout(2500)
        for tab in TABS:
            pg.click(f"#{tab}-tab")
            pg.wait_for_timeout(900)
            for r in pg.evaluate(CARDS):
                t.check(not r["scrolls"] and r["h"] <= r["fit"] + 1,
                        f"{w}x{h} {tab}: {r['t']} fits (h {r['h']} of {r['fit']:.0f}{', scrolls inside' if r['scrolls'] else ''})")
        t.check(not errs, f"{w}x{h}: no page errors {errs[:2]}")
        pg.close()
    b.close()
t.done()
