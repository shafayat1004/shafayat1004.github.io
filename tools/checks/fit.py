"""The rule: every card fits the screen and nothing in a card is reached by scrolling (more content = more pages).
Every card on every tab, at desktop, tablet and phone sizes (upright and on its side), in Chrome, Safari's engine
and Firefox's: no card content box is a scroll container (a finger on a card scrolls the page). On a phone (Chrome,
real touch gestures) a swipe that starts on each tab's first card scrolls the page.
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
             scrolls: cc.scrollHeight > cc.clientHeight + 2 || tall > 0,
             box: getComputedStyle(cc).overflowY }; }); }"""

t = Tally("fit")
with sync_playwright() as p:
    for eng in ("chromium", "webkit", "firefox"):
        b = launch(p, eng)
        for w, h in SIZES:
            phone = min(w, h) < 600
            ctx = b.new_context(viewport={"width": w, "height": h}, device_scale_factor=2,
                                is_mobile=phone and eng == "chromium", has_touch=phone)
            pg = ctx.new_page()
            errs = []
            pg.on("pageerror", lambda e: errs.append(str(e)))
            pg.goto(SITE)
            pg.wait_for_timeout(2500)
            for tab in TABS:
                pg.click(f"#{tab}-tab")
                pg.wait_for_timeout(900)
                for r in pg.evaluate(CARDS):
                    t.check(not r["scrolls"] and r["h"] <= r["fit"] + 1 and r["box"] == "hidden",
                            f"{eng} {w}x{h} {tab}: {r['t']} fits (h {r['h']} of {r['fit']:.0f}, box {r['box']}"
                            f"{', scrolls inside' if r['scrolls'] else ''})")
                if phone and w < h and eng == "chromium":
                    # the reported bug: a swipe up that starts on a card must move the page
                    pg.evaluate("window.scrollTo(0, 0)")
                    pg.wait_for_timeout(300)
                    box = pg.locator(".tab-pane.active .card").first.bounding_box()
                    x, y = box["x"] + box["width"] / 2, min(box["y"] + box["height"] / 2, h - 150)
                    cdp = ctx.new_cdp_session(pg)
                    cdp.send("Input.synthesizeScrollGesture", {"x": x, "y": y, "yDistance": -300, "gestureSourceType": "touch",
                                                                "speed": 800, "preventFling": True})
                    pg.wait_for_timeout(400)
                    moved, room = pg.evaluate("[window.scrollY, document.documentElement.scrollHeight - innerHeight]")
                    t.check(moved >= min(100, room - 5), f"{eng} {w}x{h} {tab}: a swipe on a card scrolls the page ({moved} of {room} px)")
            t.check(not errs, f"{eng} {w}x{h}: no page errors {errs[:2]}")
            ctx.close()
        b.close()
t.done()
