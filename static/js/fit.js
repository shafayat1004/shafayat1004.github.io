// Every card fits the screen and nothing in a card is reached by scrolling (the user's rule, 2026-12-02: "if there
// is more content, then it goes to the next page"). A card is at most as tall as the visible screen minus the tab
// bar (--fit-h, from 100svh, so a phone's sliding address bar changes nothing). Then:
// - a text card that does not fit becomes pages: a carousel without autoplay, stepped with the card's ‹ 1 of N ›
//   bar, swipe and keys (ui.js);
// - a carousel's text slide that does not fit is split into more slides (its slides share one grid cell, so one
//   long slide used to make every slide, even two pictures, a tall scrolling box);
// - pages break between paragraphs and list items; one block taller than a page breaks between sentences.
// Fitted again when the screen, the text size or the tab changes.
(function () {
    const probe = document.createElement("div");
    probe.style.cssText = "position:fixed;top:0;height:100vh;height:100svh;width:0;visibility:hidden;pointer-events:none";
    document.body.appendChild(probe);
    let pageCount = 0;
    const CHEVRON = d => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" ' +
        'stroke-linejoin="round" aria-hidden="true"><path d="' + d + '"/></svg>';

    function room() {
        const bar = document.querySelector(".bar");
        const gap = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--gap")) || 20;
        // a bar across the screen takes height; a rail down the side (a phone on its side) takes none
        const across = bar && bar.getBoundingClientRect().width > innerWidth / 2;
        return Math.floor(probe.offsetHeight - (across ? bar.offsetHeight : 0) - 2 * gap);
    }

    // the height a box's own children take (a slide's box is as tall as its grid cell, not as its text)
    function used(box) {
        const kids = [...box.children].filter(k => k.getClientRects().length);
        if (!kids.length) return 0;
        const top = kids[0].getBoundingClientRect().top - parseFloat(getComputedStyle(kids[0]).marginTop);
        const last = kids[kids.length - 1];
        return last.getBoundingClientRect().bottom + parseFloat(getComputedStyle(last).marginBottom) - top;
    }

    // a block's pieces at sentence ends (one sentence: at a word), for a block taller than the room left
    function sentences(el) {
        const parts = [];
        let cur = el.cloneNode(false);
        el.childNodes.forEach(n => {
            if (n.nodeType !== 3) { cur.appendChild(n.cloneNode(true)); return; }
            const bits = n.textContent.split(/(?<=[.!?])\s+/).filter(s => s.length);
            bits.forEach((s, i) => {
                cur.appendChild(document.createTextNode(s + (i < bits.length - 1 ? " " : "")));
                if (i < bits.length - 1) { parts.push(cur); cur = el.cloneNode(false); }
            });
        });
        parts.push(cur);
        // only real pieces, and fewer words each than the whole (else splitting would never end)
        const real = parts.filter(x => x.textContent.trim());
        if (real.length > 1 && real.every(x => x.textContent.trim().length < el.textContent.trim().length)) return real;
        // one sentence: halves at a word, when it is plain text
        if ([...el.childNodes].some(n => n.nodeType !== 3)) return null;
        const words = el.textContent.trim().split(/\s+/);
        if (words.length < 4) return null;
        const half = Math.ceil(words.length / 2);
        return [words.slice(0, half), words.slice(half)].map(w => {
            const x = el.cloneNode(false);
            x.textContent = w.join(" ");
            return x;
        });
    }

    // the blocks a page breaks between: each list item (its list goes along, cloned), each other child
    function units(box) {
        const out = [];
        [...box.children].forEach(el => {
            if (el.matches("ul, ol")) [...el.children].forEach(li => out.push({ list: el, el: li }));
            else out.push({ el: el });
        });
        return out;
    }

    // pour blocks into slides of at most `limit` px: `first` is filled first, more() gives the next slide
    function pour(blocks, first, more, limit) {
        let slide = first, list = null, listOf = null;
        const count = () => slide.childElementCount + (list ? list.childElementCount - 1 : 0);
        const put = b => {
            if (b.list) {
                if (listOf !== b.list || !list || !list.isConnected) {
                    list = b.list.cloneNode(false);
                    if (b.list.tagName === "OL") list.start = [...b.list.children].indexOf(b.el) + 1;
                    slide.appendChild(list);
                    listOf = b.list;
                }
                list.appendChild(b.el);
            } else {
                slide.appendChild(b.el);
                list = listOf = null;
            }
        };
        const take = b => {
            const before = count();
            put(b);
            if (used(slide) <= limit) return;
            // too tall here: as many of its sentences as fit stay, the rest continues on the next slide (a list
            // item continued there gets no second bullet)
            const parts = sentences(b.el);
            if (before > 0 && parts) {
                b.el.replaceChildren(...parts[0].childNodes);
                if (used(slide) <= limit) {
                    let i = 1;
                    for (; i < parts.length; i++) {
                        const keep = [...b.el.childNodes];
                        b.el.append(document.createTextNode(" "), ...parts[i].cloneNode(true).childNodes);
                        if (used(slide) > limit) { b.el.replaceChildren(...keep); break; }
                    }
                    if (i >= parts.length) return;
                    const rest = parts[i];
                    for (let j = i + 1; j < parts.length; j++) rest.append(document.createTextNode(" "), ...parts[j].childNodes);
                    if (b.list) rest.classList.add("continued");
                    slide = more(); list = listOf = null;
                    take({ list: b.list, el: rest });
                    return;
                }
                // not even its first sentence fits: put it back whole and move it
                b.el.replaceChildren(...parts.flatMap((x, k) => k ? [document.createTextNode(" "), ...x.childNodes] : [...x.childNodes]));
            }
            if (before > 0) {
                const emptied = list && list.childElementCount === 1 ? list : null;
                b.el.remove();
                if (emptied) emptied.remove();
                slide = more(); list = listOf = null;
                put(b);
                if (used(slide) <= limit) return;
            }
            const pieces = sentences(b.el);
            if (!pieces) return;                  // one sentence taller than a page: nothing more to split
            const wasList = list;
            b.el.remove();
            if (wasList && !wasList.childElementCount) { wasList.remove(); list = listOf = null; }
            pieces.forEach(part => take({ list: b.list, el: part }));
        };
        blocks.forEach(take);
    }

    function pagerFoot(id, slides) {
        const foot = document.createElement("div");
        foot.className = "card-foot pager";
        foot.innerHTML = '<button class="arrow" type="button" aria-controls="' + id + '" data-slide="prev" aria-label="Previous page">' +
            CHEVRON("M15 5l-7 7 7 7") + '</button><p class="count">1 of ' + slides + '</p>' +
            '<button class="arrow" type="button" aria-controls="' + id + '" data-slide="next" aria-label="Next page">' +
            CHEVRON("M9 5l7 7-7 7") + '</button>';
        return foot;
    }

    function restore(card) {
        card.querySelector(".card-content").style.overflow = "";
        if (card._source) {
            card.querySelector(".card-content").replaceChildren(...card._source.cloneNode(true).childNodes);
            card.querySelector(".card-foot.pager")?.remove();
            card.classList.remove("paged");
        }
        card.querySelectorAll(".carousel-item[data-split]").forEach(s => s.remove());
        card.querySelectorAll(".carousel-item").forEach(s => {
            if (s._source) { s.replaceChildren(...s._source.cloneNode(true).childNodes); delete s._source; }
        });
    }

    function limitOf(content) {
        const cs = getComputedStyle(content);
        return content.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    }

    // a text card: its content becomes pages
    function page(card) {
        const content = card.querySelector(".card-content");
        if (content.scrollHeight <= content.clientHeight + 1) return;
        card._source = card._source || content.cloneNode(true);
        content.style.overflow = "hidden";    // no scrollbar narrowing the text while it is measured (nor after)
        const id = "pages-" + (++pageCount);
        const foot = pagerFoot(id, 1);
        card.appendChild(foot);               // the bar first: the pages get the room left above it
        const limit = limitOf(content) - 8;   // measured while the text still fills the card; 8 px for list margins
        const blocks = units(content);
        const carousel = document.createElement("div");
        carousel.className = "carousel pages";
        carousel.id = id;
        const inner = document.createElement("div");
        inner.className = "carousel-inner";
        inner.style.minHeight = limit + "px";  // a phone card keeps one height from page to page
        carousel.appendChild(inner);
        content.replaceChildren(carousel);
        const slide = () => {
            const s = document.createElement("div");
            s.className = "carousel-item" + (inner.children.length ? "" : " active");
            inner.appendChild(s);
            return s;
        };
        pour(blocks, slide(), slide, limit);
        if (inner.children.length < 2) { restore(card); return; }
        foot.querySelector(".count").textContent = "1 of " + inner.children.length;
        card.classList.add("paged");
        window.siteUI.initCarousel(carousel);
    }

    // a carousel card: a text slide taller than the room is split into slides that follow it
    function split(card) {
        const content = card.querySelector(".card-content");
        const carousel = content.querySelector(":scope > .carousel");
        content.style.overflow = "hidden";
        const limit = limitOf(content) - 8;
        let changed = false;
        // a video is as wide as its slide unless that makes it taller than the room: then it is as tall as the room
        carousel.querySelectorAll("iframe").forEach(f => {
            f.style.maxWidth = Math.floor(limit * 16 / 9) + "px";
            f.style.marginInline = "auto";
        });
        [...carousel.querySelectorAll(".carousel-item")].forEach(s => {
            if (s.querySelector('button[aria-haspopup="dialog"], iframe') || used(s) <= limit) return;
            s._source = s.cloneNode(true);
            const blocks = units(s);
            s.replaceChildren();
            let after = s;
            const more = () => {
                const n = document.createElement("div");
                n.className = "carousel-item";
                n.dataset.split = "";
                after.after(n);
                after = n;
                return n;
            };
            pour(blocks, s, more, limit);
            changed = true;
        });
        if (changed) window.siteUI.initCarousel(carousel);
        const count = card.querySelector(".card-foot .count");
        const slides = carousel.querySelectorAll(".carousel-item");
        if (count) count.textContent = ([...slides].findIndex(x => x.classList.contains("active")) + 1) + " of " + slides.length;
    }

    // the resume: a document in a frame, paged at its block tops (never through a line); its own scrolling off, a
    // cover in its paper colour hides what lies below the page's last whole block
    // the resume: a fixed A4 sheet (the user, 2026-12-03: "only the resume should be fixed set as a4 size"), the one
    // card that does not reflow to its screen. Each page is a whole sheet as the resume prints on A4 (its @page;
    // 2 pages, as resume.pdf): 210 x 297 mm, 0.5 in margins, the print styles, scaled down to fit the card; the
    // paper (a white texture) is the sheet's.
    // Inside the margins a frame shows the resume's own document (static/resume.html) set 698 px wide (A4 less the
    // margins), moved under the frame to the page's first line and cut after its last (the frame is that tall).
    // A second sheet shows the next page, so the pages slide on the strip (ui.js) like any card's pages; the two
    // swap after each move. Printing prints static/resume.html as it is (its own @page).
    const A4 = { w: 794, h: 1123, m: 48 }, TEXT_H = A4.h - 2 * A4.m;
    // the sheet is styled exactly as the page prints: the resume's own @media print rules (all but @page), applied
    // on screen inside the frame; links keep working
    function printRules(doc) {
        const out = [];
        for (const sheet of doc.styleSheets) {
            let rules;
            try { rules = sheet.cssRules; } catch (e) { continue; }
            for (const r of rules) {
                if (!r.media || !/\bprint\b/.test(r.media.mediaText)) continue;
                for (const inner of r.cssRules) if (inner.constructor.name !== "CSSPageRule") out.push(inner.cssText);
            }
        }
        return out.join("\n");
    }
    function dress(f, sheet) {
        const doc = f.contentDocument;
        if (!doc || !doc.body) return;
        if (!doc.getElementById("fit-style")) {
            const style = doc.createElement("style");
            style.id = "fit-style";
            style.textContent = "@media screen {\nhtml, body { background: transparent !important; }\n" +
                // a phone browser enlarges text on its own in a page wider than the screen (iPhone Safari's text
                // autosizing made the sheet 3 pages on an iPhone, 2026-12-03; Firefox's font inflation): never here
                "html { -webkit-text-size-adjust: 100%; text-size-adjust: 100%; -moz-text-size-adjust: none; }\n" +
                // a tap or click opens the page full screen (below); iPhone Safari only reports a tap on plain
                // text when it looks clickable
                "html { cursor: zoom-in; -webkit-tap-highlight-color: transparent; } a { cursor: pointer; }\n" +
                "@media (hover: none) { html { cursor: pointer; } }\n" + printRules(doc) + "\n}\n" +
                "@media print { html { overflow: visible !important; padding-bottom: 0 !important; } }";
            doc.head.appendChild(style);
        }
        doc.documentElement.style.overflow = "hidden";
        doc.documentElement.style.touchAction = "pan-y";
        // a tap on the sheet (not on a link, not after selecting text) opens the page it shows full screen, as the
        // project pictures do (the viewers resumeModal1, 2 in index.html); a sideways drag still turns the page
        if (!doc._opens) {
            doc._opens = true;
            doc.addEventListener("click", e => {
                if (e.target.closest && e.target.closest("a, button")) return;
                const selection = doc.getSelection();
                if (selection && !selection.isCollapsed) return;
                const viewer = document.getElementById("resumeModal" + (sheet.at + 1));
                if (viewer && window.siteUI) window.siteUI.openViewer(viewer, f);
            });
        }
        // room after the end, so the last page can start where it should (not where scrolling stops)
        doc.documentElement.style.paddingBottom = TEXT_H + "px";
        sheet.strip.listen(doc);
    }
    const frameOf = el => el.querySelector("iframe");
    function setPage(sheet, el, i) {
        const f = frameOf(el), doc = f.contentDocument, p = sheet.pages[i];
        if (!doc || !doc.body || !p) return;
        f.style.height = (p[1] - p[0]) + "px";        // cut after the page's last line
        doc.defaultView.scrollTo(0, p[0]);
        el._page = i;
    }
    function sheetOf(card, holder) {
        if (card._sheet) return card._sheet;
        const first = holder.querySelector(".sheet"), twin = first.cloneNode(true), tf = frameOf(twin);
        tf.removeAttribute("id");
        tf.removeAttribute("loading");
        twin.classList.remove("shown");
        tf.setAttribute("aria-hidden", "true");
        tf.tabIndex = -1;
        const sheet = card._sheet = { els: [first, twin], shown: 0, at: 0, pages: [[0, 0]] };
        const ready = el => { const d = frameOf(el).contentDocument; return d && d.readyState === "complete" && d.body?.children.length; };
        const mark = () => sheet.els.forEach((el, k) => {
            const on = k === sheet.shown, f = frameOf(el);
            el.classList.toggle("shown", on);
            if (on) f.removeAttribute("aria-hidden"); else f.setAttribute("aria-hidden", "true");
            f.tabIndex = on ? 0 : -1;
        });
        sheet.mark = mark;
        sheet.strip = window.siteUI.strip(holder, {
            count: () => sheet.pages.length,
            current: () => sheet.at,
            el: i => {
                if (i === sheet.at) return sheet.els[sheet.shown];
                const spare = sheet.els[1 - sheet.shown];
                if (!ready(spare)) return sheet.els[sheet.shown];         // not loaded yet: no slide, a jump
                setPage(sheet, spare, i);
                return spare;
            },
            commit(i) {
                const spare = sheet.els[1 - sheet.shown];
                if (spare._page === i && ready(spare)) sheet.shown = 1 - sheet.shown;
                else setPage(sheet, sheet.els[sheet.shown], i);
                sheet.at = i;
                mark();
                const count = card.querySelector(".pager .count");
                if (count) count.textContent = (i + 1) + " of " + sheet.pages.length;
            }
        });
        // the sheet's margins and the paper under a short page's last line are the card's, not the frame's: a tap
        // there opens the page too
        holder.addEventListener("click", e => {
            if (!e.target.closest(".sheet")) return;
            const viewer = document.getElementById("resumeModal" + (sheet.at + 1));
            if (viewer && window.siteUI) window.siteUI.openViewer(viewer, frameOf(sheet.els[sheet.shown]));
        });
        sheet.strip.listen(holder);
        tf.addEventListener("load", () => { dress(tf, sheet); setPage(sheet, twin, sheet.at); });
        holder.appendChild(twin);
        return sheet;
    }
    function pageFrame(card) {
        const holder = card.querySelector(".frames"), frame = card.querySelector("#cv-iframe");
        const doc = frame && frame.contentDocument;
        if (!holder || !doc || !doc.body || !doc.body.children.length) {
            if (frame && !frame._waits) { frame._waits = true; frame.addEventListener("load", () => pageFrame(card)); }
            return;
        }
        // a card on a hidden tab has no size (WebKit loads the frame there, ignoring loading="lazy"): paged when its
        // tab shows (fit() runs then)
        if (holder.clientHeight < 40) return;
        // the sheet as large as the card allows, whole (the frame loads after fit(): its card is checked again)
        holder.style.setProperty("--s", Math.min(holder.clientWidth / A4.w, holder.clientHeight / A4.h).toFixed(4));
        spills();
        const sheet = sheetOf(card, holder);
        sheet.strip.settle();
        card.querySelector(".pager")?.remove();
        dress(frame, sheet);
        doc.documentElement.style.paddingBottom = "";        // measured without the room left after the end
        doc.defaultView.scrollTo(0, 0);
        const full = doc.documentElement.scrollHeight;
        // where a page may end: the top of a line (from the text's own line boxes) or of an element, never inside a
        // line; a section marked page-break starts a sheet, as in print
        const range = doc.createRange(), all = [];
        const walk = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
        while (walk.nextNode()) {
            if (!walk.currentNode.textContent.trim()) continue;
            range.selectNodeContents(walk.currentNode);
            for (const r of range.getClientRects()) all.push(Math.floor(r.top));
        }
        doc.body.querySelectorAll("*").forEach(e => all.push(Math.floor(e.getBoundingClientRect().top)));
        const tops = [...new Set(all)].sort((a, b) => a - b);
        const forced = [...doc.querySelectorAll(".page-break")].map(e => Math.floor(e.getBoundingClientRect().top));
        // a heading never ends a page: the page ends above it, so it opens the next one with its text
        const heads = [...doc.body.querySelectorAll("h1, h2, h3, h4")].map(h => {
            const r = h.getBoundingClientRect();
            return [Math.floor(r.top), Math.ceil(r.bottom)];
        });
        const pages = [];
        for (let start = 0; start < full - 1;) {
            const fits = tops.filter(t => t > start && t <= start + TEXT_H);
            let end = start + TEXT_H >= full ? full : (fits.length ? fits[fits.length - 1] : start + TEXT_H);
            const orphan = heads.find(([top, bottom]) => top > start && top < end && end - bottom < 30);
            if (orphan && end < full) end = orphan[0];
            const brk = forced.find(t => t > start && t < end);
            if (brk !== undefined) end = brk;
            end = Math.max(end, start + 1);              // every page moves on
            pages.push([start, end]);
            start = end;
        }
        sheet.pages = pages;
        sheet.at = 0;
        sheet.shown = 0;
        sheet.els.forEach(el => { dress(frameOf(el), sheet); setPage(sheet, el, 0); });
        sheet.mark();
        if (pages.length > 1) {
            // the page arrows, together in the middle of the resume's bar (print and the PDF at its ends)
            const id = "pages-" + (++pageCount);
            holder.id = id;
            const pager = pagerFoot(id, pages.length);
            pager.className = "pager";
            const foot = card.querySelector(".resume-foot");
            foot.insertBefore(pager, foot.lastElementChild);
            pager.querySelector('[data-slide="prev"]').addEventListener("click", () => sheet.strip.step(-1));
            pager.querySelector('[data-slide="next"]').addEventListener("click", () => sheet.strip.step(1));
        }
    }

    // the skills card: a slide (two or three categories side by side) taller than the room becomes one slide per
    // category; put back when there is room again
    function fitSkills(card) {
        const box = card.querySelector(".slides");
        if (!box) return;
        if (card._skills) {
            box.replaceChildren(...card._skills.cloneNode(true).childNodes);
            delete card._skills;
        }
        const content = card.querySelector(".card-content");
        if (content.scrollHeight <= content.clientHeight + 1) return;
        card._skills = box.cloneNode(true);
        [...box.children].forEach((slide, i) => {
            const groups = [...slide.querySelectorAll(":scope > .group")];
            if (groups.length < 2) return;
            groups.slice(1).reverse().forEach(g => {
                const s = slide.cloneNode(false);
                s.classList.remove("on");
                s.style.removeProperty("--cols");
                s.appendChild(g);
                slide.after(s);
            });
            slide.style.removeProperty("--cols");
        });
        const slides = [...box.children];
        slides.forEach((s, i) => s.classList.toggle("on", i === 0));
        const count = card.querySelector(".count");
        if (count) count.textContent = "1 of " + slides.length;
    }

    function fit() {
        document.documentElement.style.setProperty("--fit-h", room() + "px");
        const resume = document.querySelector(".tab-pane.active .card.resume");
        if (resume) pageFrame(resume);
        const skills = document.querySelector(".tab-pane.active .skills-card");
        if (skills) fitSkills(skills);
        const cards = [...document.querySelectorAll(".tab-pane.active .card")].filter(c => !c.matches(".skills-card, .resume"));
        cards.forEach(restore);
        // pictures first (main.js): a grid still fitted to the other orientation would make the pages wrong
        if (window.fitCardPictures) cards.forEach(c => c.querySelector(".card-content > .carousel") && window.fitCardPictures(c.querySelector(".card-content")));
        cards.forEach(c => {
            if (c.querySelector(".card-content > .carousel:not(.pages)")) split(c);
            else if (!c.querySelector("iframe")) page(c);
        });
        spills();
        document.dispatchEvent(new CustomEvent("cards:fitted"));
    }

    // a content box that still spills over (more than 2 px: rounding is not spilling) may scroll; every other one is
    // no scroll container at all (glass.css), so a finger on it scrolls the page
    function spills() {
        document.querySelectorAll(".tab-pane.active .card-content").forEach(c => {
            c.classList.remove("spills");
            c.classList.toggle("spills", c.scrollHeight > c.clientHeight + 2);
        });
    }
    window.siteFit = { spills: spills };

    let timer = 0, lastW = innerWidth, lastH = probe.offsetHeight;
    const later = () => { clearTimeout(timer); timer = setTimeout(fit, 150); };
    window.addEventListener("resize", () => {
        // a phone's address bar sliding changes innerHeight, not 100svh: only a real change re-fits
        if (innerWidth !== lastW || probe.offsetHeight !== lastH) { lastW = innerWidth; lastH = probe.offsetHeight; later(); }
    });
    // after the heads have their pictures (glass.js, same event): a head that grew leaves less room
    document.addEventListener("tab:shown", () => requestAnimationFrame(fit));
    if (document.fonts) document.fonts.ready.then(() => requestAnimationFrame(fit));
    window.addEventListener("load", () => requestAnimationFrame(fit));
    window.addEventListener("load", () => setTimeout(spills, 1000));     // after late pictures and fonts
    requestAnimationFrame(fit);
})();
