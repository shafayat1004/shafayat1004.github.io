// Tabs, carousels and the full-screen picture viewer, without a framework (they were Bootstrap's until 2026-12).
// Slides and pages move on a strip (both slides slide together; a finger drags them).
// The other scripts hear about them through events that bubble: "tab:shown" from a tab, "carousel:change" (detail:
// index, count) from a carousel, "viewer:show" (just before a viewer opens) and "viewer:hidden" (after it closed)
// from a viewer. Carousels and viewers are driven through
// window.siteUI.
(function() {
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    // ---------------------------------------------------------------- tabs
    // A click shows the tab's panel (aria-controls). The tab bar is one stop for the Tab key: Left/Right (and
    // Home/End) move along the tabs and show each one at once.
    document.querySelectorAll('[role="tablist"]').forEach(list => {
        const tabs = [...list.querySelectorAll('[role="tab"]')];
        function select(tab) {
            tabs.forEach(t => {
                const on = t === tab;
                t.classList.toggle("active", on);
                t.setAttribute("aria-selected", on);
                t.tabIndex = on ? 0 : -1;
                document.getElementById(t.getAttribute("aria-controls")).classList.toggle("active", on);
            });
            tab.dispatchEvent(new CustomEvent("tab:shown", { bubbles: true }));
        }
        tabs.forEach(tab => {
            tab.tabIndex = tab.classList.contains("active") ? 0 : -1;
            tab.addEventListener("click", () => select(tab));
        });
        list.addEventListener("keydown", e => {
            const i = tabs.indexOf(document.activeElement);
            const to = { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: tabs.length - 1 }[e.key];
            if (i < 0 || to === undefined) return;
            e.preventDefault();
            const tab = tabs[(to + tabs.length) % tabs.length];
            tab.focus();
            select(tab);
        });
    });

    // ---------------------------------------------------------------- the strip
    // Changing slide (or page), the current one slides out and the next one slides in beside it, together, like
    // one strip pulled through the card. A finger pulls the strip: both follow it, and letting go finishes the move
    // (past a quarter of the width, or a flick) or lets the strip spring back. The slides keep sharing one grid
    // cell, so the card never changes height; the box clips them while they move. o: count(), current(), el(i)
    // (the element that shows slide i), commit(i) (make slide i the shown one), hold(on) (a finger is on it).
    const GAP = 24, MS = 340, EASE = "cubic-bezier(0.22, 0.7, 0.2, 1)";
    function strip(box, o) {
        let moving = [], timer = 0, touch = null;
        const width = () => box.clientWidth + GAP;
        function put(el, x, ms) {
            el.style.transition = ms ? "transform " + Math.round(ms) + "ms " + EASE : "none";
            el.style.transform = "translateX(" + x + "px)";
        }
        function drop(el) {
            el.classList.remove("in-strip");
            el.style.transition = el.style.transform = "";
            moving = moving.filter(m => m !== el);
        }
        function settle() {             // a move ends now (or a new one starts before the last has finished)
            clearTimeout(timer);
            [...moving].forEach(drop);
            box.classList.remove("strip-moving");
        }
        function lift(els) {            // these slides are on the strip now: shown, clipped by the box
            box.classList.add("strip-moving");
            els.forEach(el => { if (!moving.includes(el)) { moving.push(el); el.classList.add("in-strip"); } });
        }
        function land(ms) { clearTimeout(timer); timer = setTimeout(settle, ms + 40); }
        const offset = el => moving.includes(el) ? new DOMMatrix(getComputedStyle(el).transform).m41 : 0;
        // to slide i, in direction d (1: the strip runs left, the next slide comes in from the right), from where
        // the slide now is (x: where a finger left it; else wherever a move still running has it)
        function go(i, d, x) {
            const n = o.count();
            if (n < 2) return;
            i = (i % n + n) % n;
            const at = o.current();
            if (i === at) return;
            const from = o.el(at), to = o.el(i);
            if (reducedMotion || from === to || !box.offsetWidth) { settle(); o.commit(i); return; }
            if (x === undefined) x = offset(from);
            moving.filter(el => el !== from && el !== to).forEach(drop);
            const w = width();
            lift([from, to]);
            put(from, x);
            put(to, x + d * w);
            box.getBoundingClientRect();                // the start positions take effect before the move
            o.commit(i);
            const ms = Math.max(180, MS * (1 - Math.min(1, Math.abs(x) / w)));
            put(from, -d * w, ms);
            put(to, 0, ms);
            land(ms);
        }
        // a finger pulls the strip (one finger, sideways; an up-down move still scrolls the page). Measured on
        // the page: the resume's pages are frames (a touch there is the frame's own), which move under the finger
        // while it pulls, so a point in a frame is moved by where the frame is now
        function listen(target) {
            if (!target || target._strip) return;
            target._strip = true;
            const view = target.defaultView || (target.ownerDocument && target.ownerDocument.defaultView);
            const frame = view && view.frameElement;
            const point = t => {        // a frame may be scaled (the resume's A4 sheet): its points too
                if (!frame) return [t.clientX, t.clientY];
                const r = frame.getBoundingClientRect(), k = r.width / (frame.offsetWidth || r.width || 1);
                return [r.left + t.clientX * k, r.top + t.clientY * k];
            };
            target.addEventListener("touchstart", e => {
                touch = null;
                if (e.touches.length !== 1 || o.count() < 2) return;
                const [x, y] = point(e.touches[0]);
                touch = { x: x, y: y, dx: 0, axis: "", d: 0, v: 0, t: e.timeStamp, next: null };
            }, { passive: true });
            target.addEventListener("touchmove", e => {
                if (!touch || e.touches.length !== 1) return;
                const [x, y] = point(e.touches[0]), dx = x - touch.x, dy = y - touch.y;
                if (!touch.axis) {
                    if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
                    touch.axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
                    if (touch.axis === "x") { settle(); if (o.hold) o.hold(true); }
                }
                if (touch.axis !== "x") return;
                if (e.cancelable) e.preventDefault();
                const dt = Math.max(1, e.timeStamp - touch.t);
                touch.v = 0.6 * ((dx - touch.dx) / dt) + 0.4 * touch.v;     // px per ms, smoothed
                touch.dx = dx;
                touch.t = e.timeStamp;
                if (reducedMotion) return;
                const n = o.count(), at = o.current(), d = dx < 0 ? 1 : -1, cur = o.el(at);
                if (d !== touch.d) {        // the other side: the other neighbour comes onto the strip
                    if (touch.next && touch.next !== cur) drop(touch.next);
                    touch.d = d;
                    touch.next = o.el((at + d + n) % n);
                }
                lift([cur, touch.next]);
                put(cur, dx);
                if (touch.next !== cur) put(touch.next, dx + d * width());
            }, { passive: false });
            const end = e => {
                const tt = touch;
                touch = null;
                if (!tt || tt.axis !== "x") return;
                if (o.hold) o.hold(false);
                const w = width(), d = tt.dx < 0 ? 1 : -1, at = o.current();
                const flick = Math.abs(tt.v) > 0.45 && Math.sign(tt.v) === Math.sign(tt.dx) && Math.abs(tt.dx) > 24;
                if (e.type === "touchend" && (Math.abs(tt.dx) > w / 4 || flick)) {
                    go(at + d, d, reducedMotion ? 0 : tt.dx);
                } else if (moving.length) {           // not far enough: the strip springs back
                    put(o.el(at), 0, 240);
                    if (tt.next && tt.next !== o.el(at)) put(tt.next, d * w, 240);
                    land(240);
                }
            };
            target.addEventListener("touchend", end);
            target.addEventListener("touchcancel", end);
        }
        return { go: go, step: d => go(o.current() + d, d), listen: listen, settle: settle };
    }

    // ---------------------------------------------------------------- carousels
    // One slide shows at a time (.active), changed on the strip above. The arrows (data-slide, aria-controls =
    // the carousel) and a finger step; a carousel with data-interval moves on by itself, never with reduced
    // motion, never while the page is hidden or a finger is on it. main.js pauses it (hover, focus, open viewer)
    // and lets it play again.
    const carousels = new Map();
    function initCarousel(el) {
        if (carousels.has(el)) { carousels.get(el).refresh(); return; }   // its slides changed (fit.js)
        let slides = [...el.querySelectorAll(".carousel-item")];
        const interval = Number(el.dataset.interval) || 0;
        let at = Math.max(0, slides.findIndex(s => s.classList.contains("active")));
        let timer = 0, paused = false, held = false;
        const announce = () => el.dispatchEvent(new CustomEvent("carousel:change", { bubbles: true, detail: { index: at, count: slides.length } }));
        function restart() {
            clearInterval(timer);
            if (interval && !paused && !held && !reducedMotion && slides.length > 1)
                timer = setInterval(() => { if (!document.hidden) move.step(1); }, interval);
        }
        const move = strip(el.querySelector(".carousel-inner") || el, {
            count: () => slides.length,
            current: () => at,
            el: i => slides[i],
            commit(i) {
                slides[at].classList.remove("active");
                at = i;
                slides[at].classList.add("active");
                announce();
                restart();      // a step by hand gives the new slide its full time
            },
            hold(on) { held = on; restart(); }
        });
        move.listen(el);
        carousels.set(el, {
            step: move.step,
            refresh() {
                move.settle();
                slides = [...el.querySelectorAll(".carousel-item")];
                at = Math.max(0, slides.findIndex(s => s.classList.contains("active")));
                slides.forEach((s, i) => s.classList.toggle("active", i === at));
                announce();
                restart();
            },
            pause() { paused = true; restart(); },
            play() { paused = false; restart(); }
        });
        document.querySelectorAll('[data-slide][aria-controls="' + el.id + '"]').forEach(b => {
            b.addEventListener("click", () => move.step(b.dataset.slide === "prev" ? -1 : 1));
        });
        restart();
    }
    document.querySelectorAll(".carousel").forEach(initCarousel);

    // ---------------------------------------------------------------- full-screen picture viewer
    // A <dialog> (the browser keeps focus inside it and closes it on Escape), opened by a picture button
    // (aria-haspopup="dialog", aria-controls = the dialog). It fades in and out; focus goes back to the picture.
    const openers = new WeakMap();
    function openViewer(dialog, opener) {
        if (dialog.open) return;
        openers.set(dialog, opener || document.activeElement);
        dialog.dispatchEvent(new CustomEvent("viewer:show", { bubbles: true }));
        dialog.showModal();
        dialog.focus();
    }
    function closeViewer(dialog) {
        if (!dialog.open || dialog.classList.contains("closing")) return;
        if (reducedMotion) { dialog.close(); return; }
        dialog.classList.add("closing");
        setTimeout(() => { dialog.classList.remove("closing"); dialog.close(); }, 150);
    }
    document.querySelectorAll("dialog.modal").forEach(dialog => {
        dialog.addEventListener("cancel", e => { e.preventDefault(); closeViewer(dialog); });   // Escape
        dialog.addEventListener("close", () => {
            const opener = openers.get(dialog);
            if (opener && opener.isConnected) opener.focus();
            dialog.dispatchEvent(new CustomEvent("viewer:hidden", { bubbles: true }));
        });
        dialog.querySelectorAll("[data-close]").forEach(b => b.addEventListener("click", () => closeViewer(dialog)));
    });
    document.querySelectorAll('[aria-haspopup="dialog"][aria-controls]').forEach(b => {
        const dialog = document.getElementById(b.getAttribute("aria-controls"));
        if (dialog) b.addEventListener("click", () => openViewer(dialog, b));
    });

    window.siteUI = {
        carousel: el => carousels.get(el),
        initCarousel: initCarousel,         // a carousel built later (fit.js pages)
        strip: strip,                       // the skills card's slides, the resume's pages
        openViewer: openViewer,
        closeViewer: closeViewer
    };
})();
