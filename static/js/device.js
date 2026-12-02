// The reader's device, in one place (the user's rule, 2026-12-02: the page is aware of phone portrait/landscape,
// desktop low/high resolution, performance high/low, iOS/Android). Written on <html> as data attributes for the CSS
// (data-form, data-orient, data-os, data-res, data-perf, data-input) and kept in window.device for the scripts;
// updated on resize and rotation, announced as "device:change". Loaded in <head>, before the page paints.
(function () {
    const root = document.documentElement, ua = navigator.userAgent;
    const os = /iP(hone|ad|od)/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1) ? "ios"
        : /Android/.test(ua) ? "android" : /Mac/.test(ua) ? "mac" : /Win/.test(ua) ? "windows"
        : /Linux|CrOS/.test(ua) ? "linux" : "other";
    const touch = matchMedia("(hover: none)").matches;
    // a first guess at speed (cores, memory, Data Saver); glass.js measures real frames and may lower it
    const cores = navigator.hardwareConcurrency || 4, memory = navigator.deviceMemory || 8;
    const saver = !!(navigator.connection && navigator.connection.saveData);
    const forced = new URLSearchParams(location.search).get("perf");   // ?perf=low or high: to compare
    const d = window.device = {
        os: os, touch: touch, perf: forced || (cores <= 4 || memory <= 3 || saver ? "low" : "high"), forced: !!forced,
        form: "", orient: "", res: "", dpr: 1, w: 0, h: 0,
        setPerf(p) {
            if (d.perf === p || d.forced) return;
            d.perf = p;
            root.dataset.perf = p;
            document.dispatchEvent(new CustomEvent("device:change", { detail: d }));
        }
    };
    function update() {
        const w = innerWidth, h = innerHeight, short = Math.min(screen.width, screen.height);
        d.w = w; d.h = h; d.dpr = window.devicePixelRatio || 1;
        d.orient = w >= h ? "landscape" : "portrait";
        d.form = touch && short < 600 ? "phone" : touch ? "tablet" : "desktop";
        // device pixels the window covers: under 1.6 M low (1280x720), over 5 M high (a Retina laptop, 4K)
        const px = w * h * d.dpr * d.dpr;
        d.res = px < 1.6e6 ? "low" : px > 5e6 ? "high" : "standard";
        Object.assign(root.dataset, { form: d.form, orient: d.orient, os: os, res: d.res, perf: d.perf, input: touch ? "touch" : "pointer" });
        document.dispatchEvent(new CustomEvent("device:change", { detail: d }));
    }
    update();
    addEventListener("resize", update);
    addEventListener("orientationchange", update);
})();
