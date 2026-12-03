// Phones, also on their side: the tab bar sits at the bottom of the screen (site.css)
const phoneQuery = window.matchMedia("(max-width: 760px), (max-height: 500px) and (orientation: landscape)");
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// On a phone a tab opens its page from the top (the bar is at the bottom, the page may be scrolled far down)
document.querySelectorAll('#myTabs [role="tab"]').forEach(tab => {
    tab.addEventListener("click", () => {
        if (phoneQuery.matches) window.scrollTo({ top: 0, behavior: reducedMotion ? "auto" : "smooth" });
    });
    tab.addEventListener("tab:shown", fitCards);
});

// Desktop: Work and Projects cards reach the bottom of the screen (capped in site.css). The space above the cards
// is measured, not guessed, and measured again when fonts arrive or the window changes (Safari can run this
// before the stylesheet applies)
function fitCards() {
    const pane = document.querySelector(".tab-content > .tab-pane.active");
    if (!pane) return;
    const top = pane.getBoundingClientRect().top + window.scrollY;
    document.documentElement.style.setProperty("--chrome", Math.round(top) + "px");
}
fitCards();
window.addEventListener("load", fitCards);
window.addEventListener("resize", fitCards);
if (document.fonts) document.fonts.ready.then(fitCards);
new ResizeObserver(fitCards).observe(document.querySelector(".nameplate"));

// Skills: the arrows and a finger move through the slides on the strip (ui.js): the slides share one grid cell, so
// the card never changes height (looked up at each step: on a short screen fit.js may split a slide into one slide
// per category)
const skillCount = document.querySelector(".skills-card .count");
const skillBox = document.querySelector(".skills-card .slides");
const skillSlides = () => [...skillBox.querySelectorAll(":scope > .slide")];
const skillStrip = window.siteUI.strip(skillBox, {
    count: () => skillSlides().length,
    current: () => Math.max(0, skillSlides().findIndex(s => s.classList.contains("on"))),
    el: i => skillSlides()[i],
    commit(i) {
        const all = skillSlides();
        all.forEach((s, k) => s.classList.toggle("on", k === i));
        skillCount.textContent = (i + 1) + " of " + all.length;
    }
});
skillStrip.listen(document.querySelector(".skills-card .card-content"));
document.querySelectorAll("[data-skills-step]").forEach(button => {
    button.addEventListener("click", () => skillStrip.step(Number(button.dataset.skillsStep)));
});

// Pictures fill their card: a slide of pictures takes the number of columns that shows them largest in the room
// its card has (two landscape photos stack, five screenshots go two across, two phone screens sit side by side).
// On a phone held upright the room is a square as wide as the slide: four screenshots go 2 x 2, not a column four
// screens tall. On its side a phone is short: there the room is the card's height, as on a desktop.
// It depends on the width only, so a phone showing or hiding its address bar while scrolling changes nothing.
// Measured again whenever a card changes size (load, fonts, rotation, a tab showing its cards).
const GAP = 10;
function fitPictures(box) {
    const phone = window.matchMedia("(max-width: 760px) and (orientation: portrait)").matches;
    // forget the last fit first: a grid fitted on the phone's side is wider than the card held upright, and would
    // hold the card open at its old width while it is measured
    box.querySelectorAll(".carousel-item.fit").forEach(s => { s.classList.remove("fit"); s.style.removeProperty("--fit-cols"); });
    const cs = getComputedStyle(box);
    const height = box.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    box.querySelectorAll(".carousel-item").forEach(slide => {
        const pics = [...slide.children];
        if (!pics.length || !pics.every(el => el.matches('button[aria-haspopup="dialog"]'))) return;
        const width = slide.clientWidth;
        const room = (phone ? width : height) - 4;      // a little to spare: rounding must not spill the card
        if (!width || room <= 0) return;
        const ratios = pics.map(b => {
            const img = b.querySelector("img");
            return Number(img.getAttribute("width")) / Number(img.getAttribute("height")) || 16 / 10;
        });
        let best = null;
        for (let cols = 1; cols <= pics.length; cols++) {
            const rows = Math.ceil(pics.length / cols);
            const gaps = GAP * (rows - 1);
            let w = (width - GAP * (cols - 1)) / cols;
            let h = gaps;
            for (let r = 0; r < rows; r++) h += Math.max(...ratios.slice(r * cols, r * cols + cols).map(a => w / a));
            if (h > room) w *= (room - gaps) / (h - gaps);    // too tall: shrink until the grid fits the room
            const area = ratios.reduce((sum, a) => sum + w * w / a, 0);
            if (w > 0 && (!best || area > best.area * 1.01)) best = { cols, w, area };
        }
        if (!best) return;
        slide.style.setProperty("--fit-cols", "repeat(" + best.cols + ", " + Math.floor(best.w) + "px)");
        slide.classList.add("fit");
    });
}
// fitted in the next frame: a fit changes sizes, which inside the observer's own callback is a resize loop.
// On a phone a card's height follows its pictures, so only a new width means a new fit there.
// fit.js calls it too, before it pages a card (pages are measured on the pictures as they will be)
const fittedWidth = new WeakMap();
function refit(box) {
    const key = box.clientWidth + (window.device ? device.orient : "");
    if (window.matchMedia("(max-width: 760px) and (orientation: portrait)").matches && fittedWidth.get(box) === key) return;
    fittedWidth.set(box, key);
    fitPictures(box);
}
window.fitCardPictures = box => { fittedWidth.set(box, box.clientWidth + (window.device ? device.orient : "")); fitPictures(box); };
const pictureBoxes = new ResizeObserver(entries => requestAnimationFrame(() => {
    entries.forEach(({ target }) => refit(target));
    if (window.siteFit) window.siteFit.spills();
}));
document.querySelectorAll(".card .carousel").forEach(c => pictureBoxes.observe(c.closest(".card-content")));
window.addEventListener("resize", () => document.querySelectorAll(".card .carousel").forEach(c => refit(c.closest(".card-content"))));

function printResumeFromIframe() {
    const frame = document.getElementById("cv-iframe");
    if (frame && frame.contentWindow && frame.contentDocument) {
        const doPrint = () => {
            frame.contentWindow.focus();
            frame.contentWindow.print();
        };

        if (frame.contentDocument.readyState === "complete") {
            doPrint();
        } else {
            frame.addEventListener("load", doPrint, { once: true });
        }
        return;
    }
    window.alert("Resume is still loading. Please try again.");
}

function downloadResumePdf() {
    const link = document.createElement("a");
    link.href = "static/resume.pdf?v=a4";      // a new name: a browser holding the old Letter PDF fetches this one
    link.download = "Mir_Shafayat_Ahmed_Resume.pdf";
    document.body.appendChild(link);
    link.click();
    link.remove();
}

const cvPrintBtn = document.getElementById("cv-print-btn");
const cvDownloadBtn = document.getElementById("cv-download-btn");

if (cvPrintBtn) {
    cvPrintBtn.addEventListener("click", printResumeFromIframe);
}

if (cvDownloadBtn) {
    cvDownloadBtn.addEventListener("click", downloadResumePdf);
}

// Background video: the poster shows at first paint; the video loads only after the page has,
// a smaller file on phones, and not at all with reduced motion or Data Saver on
function startBackgroundVideo() {
    const video = document.getElementById("myVideo");
    if (!video) return;
    const saveData = navigator.connection && navigator.connection.saveData;
    if (reducedMotion || saveData) return;
    const small = window.device ? device.form === "phone" : window.matchMedia("(max-width: 760px)").matches;
    video.src = small ? video.dataset.srcSmall : video.dataset.src;
    video.play().catch(() => {});
}

// A carousel stands still while the mouse is anywhere over its card (its arrows sit in the card head), while
// focus is inside the card, and while its full-screen viewer is open (the viewer is part of the card); it moves on
// again after (ui.js; never with reduced motion, WCAG 2.2.2)
document.querySelectorAll(".card .carousel[data-interval]").forEach(el => {
    if (el.querySelectorAll(".carousel-item").length < 2) return;  // one slide never moves
    const card = el.closest(".card");
    card.classList.add("has-motion");  // its hover look (site.css)
    let hovered = false, focused = false;
    const update = () => {
        const carousel = siteUI.carousel(el);
        if (hovered || focused || card.querySelector("dialog[open]")) carousel.pause();
        else carousel.play();
    };
    card.addEventListener("pointerenter", e => { if (e.pointerType === "mouse") { hovered = true; update(); } });
    card.addEventListener("pointerleave", e => { if (e.pointerType === "mouse") { hovered = false; update(); } });
    card.addEventListener("focusin", () => { focused = true; update(); });
    card.addEventListener("focusout", e => { if (!card.contains(e.relatedTarget)) { focused = false; update(); } });
    card.addEventListener("viewer:hidden", update);
});

if (document.readyState === "complete") {
    startBackgroundVideo();
} else {
    window.addEventListener("load", startBackgroundVideo, { once: true });
}

// A card whose content scrolls (a short screen, a long card) can be scrolled by keyboard too: it takes focus and
// is named after its card (WCAG 2.1.1); checked again whenever its size changes
const scrollBoxes = new ResizeObserver(entries => entries.forEach(({ target: box }) => {
    if (box.scrollHeight > box.clientHeight + 1) {
        const title = box.closest(".card").querySelector("h3");
        box.tabIndex = 0;
        box.setAttribute("role", "region");
        box.setAttribute("aria-label", (title ? title.textContent.trim() : "Card") + ", scrolls");
    } else if (box.getAttribute("role") === "region") {
        box.removeAttribute("tabindex");
        box.removeAttribute("role");
        box.removeAttribute("aria-label");
    }
}));
document.querySelectorAll(".card > .card-content").forEach(box => scrollBoxes.observe(box));
