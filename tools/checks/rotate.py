"""Turning a phone and back: portrait -> landscape -> portrait must end exactly as a fresh portrait load (pages per
card, picture grid per slide, head picture), with nothing sticking out of its card. Chrome and Safari's engine.
Usage: rotate.py [w h]   (default 390 844)"""
import sys
from playwright.sync_api import sync_playwright
from common import SITE, TABS, launch, Tally

W, H = (int(sys.argv[1]), int(sys.argv[2])) if len(sys.argv) > 2 else (390, 844)
STATE = """() => [...document.querySelectorAll('.tab-pane.active .card')].map(c => {
  const cc = c.querySelector('.card-content'), cs = getComputedStyle(cc);
  const lim = cc.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
  const right = cc.getBoundingClientRect().right - parseFloat(cs.paddingRight) + 1;
  const slides = [...c.querySelectorAll('.carousel-item')];
  const used = s => { const k = [...s.children]; if (!k.length) return 0;
    return k[k.length - 1].getBoundingClientRect().bottom - k[0].getBoundingClientRect().top; };
  const wide = s => [...s.querySelectorAll('img, p, li')].some(e => e.getClientRects().length && e.getBoundingClientRect().right > right + 1);
  const e = c.querySelector('.etching');
  return { t: (c.querySelector('h3') || {}).textContent?.trim().slice(0, 24) || '?',
           pages: slides.length, cols: slides.map(s => s.style.getPropertyValue('--fit-cols') || ''),
           tall: slides.filter(s => used(s) > lim + 2).length, wide: slides.filter(wide).length,
           over: cc.scrollHeight - cc.clientHeight,
           art: e ? (e.style.getPropertyValue('--art').split('/').pop() + (e.hidden ? ' hidden' : '')) : '' }; })"""


def snap(pg):
    out = {}
    for tab in TABS:
        pg.click(f"#{tab}-tab")
        pg.wait_for_timeout(900)
        out[tab] = pg.evaluate(STATE)
    return out


t = Tally("rotate")
with sync_playwright() as p:
    for eng in ("chromium", "webkit"):
        b = launch(p, eng)
        ctx = lambda: b.new_context(viewport={"width": W, "height": H}, device_scale_factor=3, is_mobile=eng == "chromium", has_touch=True)
        fresh_pg = ctx().new_page()
        fresh_pg.goto(SITE)
        fresh_pg.wait_for_timeout(2500)
        fresh = snap(fresh_pg)
        pg = ctx().new_page()
        errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto(SITE)
        pg.wait_for_timeout(2500)
        snap(pg)
        pg.set_viewport_size({"width": H, "height": W})
        pg.wait_for_timeout(1500)
        snap(pg)
        pg.set_viewport_size({"width": W, "height": H})
        pg.wait_for_timeout(1500)
        back = snap(pg)
        for tab in TABS:
            for f, r in zip(fresh[tab], back[tab]):
                probs = []
                if r["tall"] or r["over"] > 2: probs.append(f"too tall ({r['tall']} slides, {r['over']} px over)")
                if r["wide"]: probs.append(f"{r['wide']} slides too wide")
                for k in ("pages", "cols", "art"):
                    if r[k] != f[k]: probs.append(f"{k} {r[k]} vs fresh {f[k]}")
                t.check(not probs, f"{eng} {tab}: {r['t']} after the round trip {'; '.join(probs) or 'as fresh'}")
        t.check(not errs, f"{eng}: no page errors {errs[:2]}")
        b.close()
t.done()
