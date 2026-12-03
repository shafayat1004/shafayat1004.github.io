# Site checks

Acceptance checks for www.shafayat.bd, run before a change goes live (`tools/checks/run.sh`, about 6 minutes).
They test the rules the site is built on:

| Check | What it proves |
|---|---|
| `fit.py` | every card on every tab fits the screen, no card content box scrolls, a swipe on a card scrolls the page (8 sizes, 2560x1080 to a phone on its side; Chrome, Safari's and Firefox's engines) |
| `rotate.py` | a phone turned to landscape and back ends exactly as a fresh load (pages, picture grids, head pictures), Chrome and Safari's engine |
| `strip.py` | slides and pages move as one strip, a finger drags it, a short pull springs back, a flick moves on (text pages, pictures, skills, resume) |
| `viewer.py` | a tap on the resume's A4 sheet opens the page full screen, the viewer steps between the pages, links stay links |
| `behave.py` | tabs, pages, carousels, skills and the resume's 2 pages with a real clock, Chrome and Safari's engine |
| `print.py` | printing gives the whole resume at print size; `static/resume.pdf` is 2 A4 pages with its icon font |
| `contrast.py` | text on the glass measured on screenshots (4.5:1, headings 3:1) |

`serve.py` serves the repo as GitHub Pages does (404.html, video ranges, `Cache-Control: no-cache` so a phone on the
LAN never keeps an old script): `python3 tools/checks/serve.py 8765`, then open `http://<this machine>:8765/`.

Run one check: `tools/checks/run.sh strip`; against a running copy: `SITE=http://localhost:8765/ tools/checks/run.sh`.

The accessibility harness (axe WCAG 2.2 AA, keyboard, dialogs, layout) is the house one in the home-network repo,
skill `ui-acceptance-testing`. axe cannot see the glass (a WebGL canvas), so it runs twice: on `/?glass=off` (the
page a browser without WebGL2 shows) with every rule, and on `/` without its `color-contrast` rule, which
`contrast.py` covers there:

```bash
python3 .claude/skills/ui-acceptance-testing/scripts/ui-accept.py --base http://localhost:8765 \
  --paths '/?glass=off' /static/resume.html --missing /no-such-page/
python3 .claude/skills/ui-acceptance-testing/scripts/ui-accept.py --base http://localhost:8765 --paths / \
  --ignore color-contrast
python3 .claude/skills/ui-acceptance-testing/scripts/ui-accept.py --base http://localhost:8765 --paths / \
  --browser webkit --viewports phone,narrow --ignore color-contrast
```

After editing `static/resume.html`, re-render the PDF and the viewer's page images: `tools/resume-render.sh`
(with `serve.py 8765` running).
