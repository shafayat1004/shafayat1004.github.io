"""Printing the resume: the frame's document undoes the card's paging when printed (whole document, print type
size). The PDF itself: 2 pages, A4, icon fonts embedded (pdfinfo, pdffonts from poppler).
Usage: print.py"""
import os
import subprocess
from playwright.sync_api import sync_playwright
from common import SITE, launch, Tally

t = Tally("print")
with sync_playwright() as p:
    for eng in ("chromium", "webkit"):
        b = launch(p, eng)
        pg = b.new_page(viewport={"width": 1440, "height": 900})
        pg.goto(SITE)
        pg.wait_for_timeout(2500)
        pg.click("#cv-tab")
        pg.wait_for_timeout(1500)
        pg.emulate_media(media="print")
        r = pg.evaluate("""() => { const d = document.getElementById('cv-iframe').contentDocument, cs = getComputedStyle(d.documentElement);
            return [cs.overflow, cs.paddingBottom, getComputedStyle(d.body).fontSize]; }""")
        t.check(r == ["visible", "0px", "13px"], f"{eng}: prints the whole resume at 9.75 pt ({r})")
        b.close()
pdf = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "static", "resume.pdf")
info = subprocess.run(["pdfinfo", pdf], capture_output=True, text=True).stdout
t.check("Pages:           2" in info and "(A4)" in info, "resume.pdf: 2 A4 pages")
fonts = subprocess.run(["pdffonts", pdf], capture_output=True, text=True).stdout
t.check("FontAwesome" in fonts, "resume.pdf: icon font embedded")
t.done()
