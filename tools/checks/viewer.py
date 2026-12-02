"""Resume pages full screen: a tap or click on the A4 sheet opens its page in the picture viewer, the viewer steps
between the pages and closes, page 2's blank paper opens page 2, a link in the resume does not open the viewer.
Chrome and Safari's engine, phone (touch) and desktop (mouse).
Usage: viewer.py"""
from playwright.sync_api import sync_playwright
from common import SITE, launch, Tally

t = Tally("viewer")
OPEN = "[...document.querySelectorAll('dialog[open]')].map(d => d.id + ':' + (d.querySelector('.modal-body img').currentSrc.split('/').pop()) + ':' + d.querySelector('.modal-body img').naturalWidth)"
with sync_playwright() as p:
    for eng in ("chromium", "webkit"):
        for w, h, touch in ((390, 844, True), (1440, 900, False)):
            b = launch(p, eng)
            ctx = b.new_context(viewport={"width": w, "height": h}, has_touch=touch, is_mobile=touch and eng == "chromium", device_scale_factor=2)
            pg = ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
            pg.goto(SITE); pg.wait_for_timeout(2500)
            pg.click("#cv-tab"); pg.wait_for_timeout(1800)
            pg.evaluate("document.querySelector('.card.resume').scrollIntoView({block: 'start'})"); pg.wait_for_timeout(400)
            tag = f"{eng} {w}x{h}"
            def tap(x, y):
                if touch: pg.touchscreen.tap(x, y)
                else: pg.mouse.click(x, y)
            r = pg.locator(".sheet.shown").bounding_box()
            # a point on plain text-free paper in the lower part of the sheet, and on the summary text
            tap(r["x"] + r["width"] * 0.5, r["y"] + r["height"] * 0.35); pg.wait_for_timeout(1500)
            o = pg.evaluate(OPEN)
            t.check(len(o) == 1 and o[0].startswith("resumeModal1:resume-page-1.webp:2479"), f"{tag}: a tap opens page 1 full screen ({o})")
            pg.screenshot(path=f"viewer-{eng}-{w}.png")
            pg.locator("dialog[open] .gallery-next").click(); pg.wait_for_timeout(1200)
            o = pg.evaluate(OPEN)
            t.check(len(o) == 1 and "resume-page-2.webp" in o[0], f"{tag}: the viewer steps to page 2 ({o})")
            cnt = pg.text_content("dialog[open] .gallery-count") if o else ""
            t.check(cnt == "2 of 2", f"{tag}: viewer count {cnt!r}")
            pg.keyboard.press("Escape"); pg.wait_for_timeout(600)
            t.check(pg.evaluate(OPEN) == [], f"{tag}: closes")
            pg.click(".resume-foot .pager [data-slide=next]"); pg.wait_for_timeout(900)
            r = pg.locator(".sheet.shown").bounding_box()
            tap(r["x"] + r["width"] * 0.5, r["y"] + r["height"] * 0.8); pg.wait_for_timeout(1500)
            o = pg.evaluate(OPEN)
            t.check(len(o) == 1 and o[0].startswith("resumeModal2:"), f"{tag}: on page 2 a tap opens page 2 ({o})")
            pg.keyboard.press("Escape"); pg.wait_for_timeout(600)
            # a link inside the sheet: no viewer
            pg.click(".resume-foot .pager [data-slide=prev]"); pg.wait_for_timeout(900)
            fr = pg.frame_locator(".sheet.shown iframe")
            box = fr.locator(".contact-info a").first.bounding_box()
            pages_before = len(ctx.pages)
            tap(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
            pg.wait_for_timeout(1500)
            t.check(pg.evaluate(OPEN) == [], f"{tag}: a link does not open the viewer (new tabs: {len(ctx.pages) - pages_before})")
            t.check(not errs, f"{tag}: no page errors {errs[:2]}")
            b.close()
t.done()
