"""Shared by the checks: the site's address (env SITE, default http://localhost:8000/), browsers, a pass/fail tally."""
import os
import sys

SITE = os.environ.get("SITE", "http://localhost:8000/").rstrip("/") + "/"
TABS = ("personal", "work-experience", "projects", "cv")


def launch(p, engine):
    return p.chromium.launch(channel="chrome") if engine == "chromium" else getattr(p, engine).launch()


class Tally:
    def __init__(self, name):
        self.name, self.fails = name, []

    def check(self, ok, what):
        print(("ok   " if ok else "FAIL ") + what, flush=True)
        if not ok:
            self.fails.append(what)

    def done(self):
        print(f"{self.name}: {len(self.fails)} fail(s)")
        sys.exit(1 if self.fails else 0)
