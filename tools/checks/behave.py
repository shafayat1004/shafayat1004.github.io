"""Plain behaviour with a real clock, Chrome and Safari's engine, desktop and phone: tabs, a text card's pages, a
picture carousel, the skills card, the resume's pages (one sheet shown), no page errors.
Usage: behave.py"""
from playwright.sync_api import sync_playwright
from common import SITE, launch, Tally

t = Tally("behave")
with sync_playwright() as p:
    for eng in ("chromium", "webkit"):
        for w, h, touch in ((1440, 900, False), (390, 844, True)):
            b = launch(p, eng)
            pg = b.new_context(viewport={"width": w, "height": h}, has_touch=touch).new_page()
            pg.set_default_timeout(10000)
            errs = []
            pg.on("pageerror", lambda e: errs.append((e.stack or str(e))[:200]))
            pg.goto(SITE)
            pg.wait_for_timeout(2500)
            tag = f"{eng} {w}x{h}"
            idx = lambda sel: pg.evaluate(f"[...document.querySelectorAll({sel!r})].findIndex(s => s.matches('.active, .on, .shown'))")
            for tab in ("work-experience", "projects", "cv", "personal"):
                pg.click(f"#{tab}-tab")
                pg.wait_for_timeout(500)
                t.check(pg.evaluate(f"document.getElementById('{tab}').classList.contains('active')"), f"{tag}: tab {tab} shows its pane")
            a = idx(".skills-card .slide")
            pg.click("[data-skills-step='1']")
            pg.wait_for_timeout(600)
            t.check(idx(".skills-card .slide") == a + 1, f"{tag}: skills next")
            pg.click("#work-experience-tab")
            pg.wait_for_timeout(900)
            sel = "#work-experience .carousel.pages .carousel-item"
            nxt = pg.locator("#work-experience .card-foot.pager [data-slide=next]")
            t.check(nxt.count() > 0 or w > 1000, f"{tag}: work cards paged on a phone")
            if nxt.count():
                a = idx(sel)
                nxt.first.click()
                pg.wait_for_timeout(600)
                t.check(idx(sel) != a, f"{tag}: a text card's next page")
            pg.click("#projects-tab")
            pg.wait_for_timeout(900)
            a = idx("#project-dorbar .carousel-item")
            pg.click("[aria-controls=project-dorbar][data-slide=next]")
            pg.wait_for_timeout(600)
            t.check(idx("#project-dorbar .carousel-item") == a + 1, f"{tag}: picture carousel next")
            pg.click("#cv-tab")
            pg.wait_for_timeout(2000)
            t.check(pg.text_content(".resume-foot .count") == "1 of 2", f"{tag}: the resume is 2 A4 pages")
            pg.click(".resume-foot .pager [data-slide=next]")
            pg.wait_for_timeout(700)
            vis = pg.evaluate("[...document.querySelectorAll('.frames > .sheet')].filter(f => getComputedStyle(f).visibility === 'visible').length")
            t.check(pg.text_content(".resume-foot .count") == "2 of 2" and vis == 1, f"{tag}: resume page 2, one sheet shown")
            t.check(not errs, f"{tag}: no page errors {errs[:2]}")
            b.close()
t.done()
