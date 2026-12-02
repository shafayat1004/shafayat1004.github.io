"""The strip: changing slide or page moves the current one out and the next one in beside it, together; a finger
drags both; letting go past a quarter of the width (or a flick) finishes, a short pull springs back. Text pages, a
picture carousel, the skills card, the resume's A4 sheets. Chrome with touch (CDP touch events).
Usage: strip.py [w h ...]   (default 390x844, 844x390, 1280x720)"""
import sys
from playwright.sync_api import sync_playwright
from common import SITE, launch, Tally

SIZES = [(390, 844), (844, 390), (1280, 720)]
if len(sys.argv) > 2:
    SIZES = [tuple(map(int, sys.argv[i:i + 2])) for i in range(1, len(sys.argv), 2)]
t = Tally("strip")

POS = """sel => { const box = document.querySelector(sel);
  const items = [...box.querySelectorAll(':scope > .carousel-item, :scope > .slide, :scope > .sheet')];
  // where each slide is on the strip: its own sideways shift (0 at rest), whatever its width or alignment
  return items.map((el, i) => ({ i, vis: getComputedStyle(el).visibility === 'visible',
     x: Math.round(new DOMMatrix(getComputedStyle(el).transform).m41), on: el.matches('.active, .on, .shown') })); }"""

with sync_playwright() as p:
  b = launch(p, "chromium")
  for W, H in SIZES:
    ctx = b.new_context(viewport={"width": W, "height": H}, device_scale_factor=2, is_mobile=True, has_touch=True)
    pg = ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto(SITE); pg.wait_for_timeout(2500)
    cdp = ctx.new_cdp_session(pg)

    def drag(x, y, dx, steps=8, ms=16):
        cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": x, "y": y}]})
        for k in range(1, steps + 1):
            pg.wait_for_timeout(ms)
            cdp.send("Input.dispatchTouchEvent", {"type": "touchMove", "touchPoints": [{"x": x + dx * k / steps, "y": y}]})

    def release():
        cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})

    def run(label, tab, inner, nextbtn, area):
        pg.click(f"#{tab}-tab"); pg.wait_for_timeout(1000)
        pg.evaluate(f"document.querySelector({area!r}).scrollIntoView({{block: 'center'}})"); pg.wait_for_timeout(500)
        w = pg.evaluate(f"document.querySelector({inner!r}).clientWidth")
        s0 = pg.evaluate(POS, inner); cur = next(s["i"] for s in s0 if s["on"])
        # 1. a click: both on the strip mid-move, side by side; then one
        pg.click(nextbtn); pg.wait_for_timeout(110)
        mid = [s for s in pg.evaluate(POS, inner) if s["vis"]]
        t.check(len(mid) == 2, f"{W}x{H} {label}: two slides on the strip mid-move ({[(s['i'], s['x']) for s in mid]})")
        if len(mid) == 2:
            gap = abs(mid[0]["x"] - mid[1]["x"])
            t.check(abs(gap - (w + 24)) <= 2, f"{W}x{H} {label}: they sit side by side (distance {gap}, width+gap {w + 24})")
        pg.wait_for_timeout(500)
        end = pg.evaluate(POS, inner); vis = [s for s in end if s["vis"]]
        t.check(len(vis) == 1 and vis[0]["x"] == 0 and vis[0]["on"] and vis[0]["i"] != cur, f"{W}x{H} {label}: one slide after the move, in place ({[(s['i'], s['x']) for s in vis]})")
        cur = vis[0]["i"] if vis else cur
        # 2. a finger: both follow it
        r = pg.evaluate(f"(() => {{ const r = document.querySelector({area!r}).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }})()")
        drag(r[0], r[1], -60)
        mid = pg.evaluate(POS, inner)
        a = next((s for s in mid if s["i"] == cur), None); nb = [s for s in mid if s["vis"] and s["i"] != cur]
        t.check(a and abs(a["x"] + 60) <= 3 and len(nb) == 1 and abs(nb[0]["x"] - (w + 24 - 60)) <= 3,
              f"{W}x{H} {label}: the finger pulls both (current at {a and a['x']}, next at {[s['x'] for s in nb]})")
        # 3. let go at 60 px (under a quarter, slow): springs back
        release(); pg.wait_for_timeout(500)
        vis = [s for s in pg.evaluate(POS, inner) if s["vis"]]
        t.check(len(vis) == 1 and vis[0]["i"] == cur and vis[0]["x"] == 0, f"{W}x{H} {label}: a short pull springs back")
        # 4. a long pull to the right: the previous one comes in
        drag(r[0] - 60, r[1], w * 0.45)
        release(); pg.wait_for_timeout(600)
        vis = [s for s in pg.evaluate(POS, inner) if s["vis"]]
        t.check(len(vis) == 1 and vis[0]["i"] != cur and vis[0]["x"] == 0 and vis[0]["on"], f"{W}x{H} {label}: a long pull moves to the previous one ({[(s['i'], s['x']) for s in vis]})")
        # 5. a quick flick (short but fast) moves too
        cur = vis[0]["i"] if vis else cur
        drag(r[0], r[1], -40, steps=2, ms=8)
        release(); pg.wait_for_timeout(600)
        vis = [s for s in pg.evaluate(POS, inner) if s["vis"]]
        t.check(len(vis) == 1 and vis[0]["i"] != cur, f"{W}x{H} {label}: a flick moves on")

    run("pages", "work-experience", "#work-experience .carousel.pages .carousel-inner",
        "#work-experience .card-foot.pager .arrow[data-slide=next]", "#work-experience .carousel.pages")
    run("pictures", "projects", "#project-dorbar .carousel-inner", "[aria-controls=project-dorbar][data-slide=next]", "#project-dorbar")
    run("skills", "personal", ".skills-card .slides", "[data-skills-step='1']", ".skills-card .card-content")
    run("resume", "cv", ".card.resume .frames", ".resume-foot .pager [data-slide=next]", ".card.resume .frames")
    # the resume: the shown copy is at its page, the count agrees
    st = pg.evaluate("""() => { const f = [...document.querySelectorAll('.frames iframe')];
        const s = f.find(x => x.closest('.sheet').classList.contains('shown'));
        return { count: document.querySelector('.resume-foot .count').textContent, y: s.contentWindow.scrollY,
                 hidden: f.filter(x => x.getAttribute('aria-hidden') === 'true').length, n: f.length }; }""")
    print("resume state", st)
    t.check(st["n"] == 2 and st["hidden"] == 1, f"{W}x{H} resume: two copies, one hidden from screen readers")
    t.check(not errs, f"{W}x{H}: no page errors {errs[:2]}")
    ctx.close()
  b.close()
t.done()
