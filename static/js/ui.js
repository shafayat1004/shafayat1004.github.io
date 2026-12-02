// Tabs, carousels and the full-screen picture viewer, without a framework (they were Bootstrap's until 2026-12).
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

    // ---------------------------------------------------------------- carousels
    // One slide shows at a time (.active; the fade is site.css). The arrows (data-slide, aria-controls = the
    // carousel) and a sideways swipe step; a carousel with data-interval moves on by itself, never with reduced
    // motion, never while the page is hidden. main.js pauses it (hover, focus, open viewer) and lets it play again.
    const carousels = new Map();
    function initCarousel(el) {
        if (carousels.has(el)) { carousels.get(el).refresh(); return; }   // its slides changed (fit.js)
        let slides = [...el.querySelectorAll(".carousel-item")];
        const interval = Number(el.dataset.interval) || 0;
        let at = Math.max(0, slides.findIndex(s => s.classList.contains("active")));
        let timer = 0, paused = false;
        function restart() {
            clearInterval(timer);
            if (interval && !paused && !reducedMotion && slides.length > 1)
                timer = setInterval(() => { if (!document.hidden) step(1); }, interval);
        }
        function step(d) {
            slides[at].classList.remove("active");
            at = (at + d + slides.length) % slides.length;
            slides[at].classList.add("active");
            el.dispatchEvent(new CustomEvent("carousel:change", { bubbles: true, detail: { index: at, count: slides.length } }));
            restart();      // a step by hand gives the new slide its full time
        }
        carousels.set(el, {
            step: step,
            refresh() {
                slides = [...el.querySelectorAll(".carousel-item")];
                at = Math.max(0, slides.findIndex(s => s.classList.contains("active")));
                slides.forEach((s, i) => s.classList.toggle("active", i === at));
                el.dispatchEvent(new CustomEvent("carousel:change", { bubbles: true, detail: { index: at, count: slides.length } }));
                restart();
            },
            pause() { paused = true; restart(); },
            play() { paused = false; restart(); }
        });
        document.querySelectorAll('[data-slide][aria-controls="' + el.id + '"]').forEach(b => {
            b.addEventListener("click", () => step(b.dataset.slide === "prev" ? -1 : 1));
        });
        // a one-finger sideways swipe steps (an up-down one still scrolls the page, site.css touch-action)
        let sx = null, sy = 0;
        el.addEventListener("touchstart", e => {
            sx = e.touches.length === 1 ? e.touches[0].clientX : null;
            sy = e.touches.length === 1 ? e.touches[0].clientY : 0;
        }, { passive: true });
        el.addEventListener("touchend", e => {
            if (sx === null || e.changedTouches.length !== 1) return;
            const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
            sx = null;
            if (Math.abs(dx) > 50 && Math.abs(dy) < 40) step(dx < 0 ? 1 : -1);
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
        openViewer: openViewer,
        closeViewer: closeViewer
    };
})();
