// Full-screen picture viewer: zoom and pan.
// Touch: two fingers zoom around the spot between them (and move the picture with them), one finger pans a zoomed
// picture, a double tap zooms in at that spot or back out, a tap beside the picture closes the viewer, a sideways
// swipe on an unzoomed picture asks image-gallery.js for the next one ('viewer:swipe').
// Mouse: the wheel (or a trackpad pinch) zooms at the pointer, a click on the picture zooms in or out, a drag pans,
// a click beside the picture closes. Keys: + and - zoom, 0 resets.
// The zoom never goes below 1 and the picture never leaves an empty edge on screen, so nothing snaps back after
// the fingers lift.
(function() {
    const MAX = 5;
    const TAP_ZOOM = 2.5;
    const TAP_MOVE = 10;       // px a finger may move and still count as a tap
    const TAP_TIME = 300;      // ms: longest tap, and the most between the two taps of a double tap

    function setup(modal) {
        const body = modal.querySelector('.modal-body');
        const img = body && body.querySelector('img');
        if (!img) return;

        let s = 1, x = 0, y = 0;            // scale and offset of the picture from its resting place
        const pointers = new Map();          // pointerId -> {x, y}
        let gesture = null;                  // the touch or click now in progress
        let pinch = null;                    // two-finger start: distance, midpoint, scale, offset
        let pan = null;                      // one-finger/mouse start: pointer position and offset
        let lastTap = null;                  // {time, x, y} of the last single tap, for double taps
        let closeTimer = 0;

        function rest() {
            // where the picture sits unzoomed: its centre and size (the transform scales around the centre)
            const r = img.getBoundingClientRect();
            return { cx: r.left + r.width / 2 - x, cy: r.top + r.height / 2 - y, w: r.width / s, h: r.height / s };
        }

        // keep the picture on screen: smaller than the room on an axis -> stays inside it, larger -> covers it
        function bound(r) {
            const box = body.getBoundingClientRect();
            const limit = (t, c, size, lo, hi) => {
                const half = size * s / 2, a = lo + half - c, b = hi - half - c;
                return Math.min(Math.max(t, Math.min(a, b)), Math.max(a, b));
            };
            x = s === 1 ? 0 : limit(x, r.cx, r.w, box.left, box.right);
            y = s === 1 ? 0 : limit(y, r.cy, r.h, box.top, box.bottom);
        }

        function draw(animate) {
            img.style.transition = animate ? 'transform 0.2s ease-out' : 'none';
            img.style.transform = 'translate(' + x + 'px, ' + y + 'px) scale(' + s + ')';
            img.dataset.scale = s;
            body.classList.toggle('zoomed', s > 1);
        }

        // zoom to scale `to`, keeping the point (px, py) of the picture under the same spot on screen
        function zoomAt(px, py, to, r, animate) {
            r = r || rest();
            to = Math.min(MAX, Math.max(1, to));
            x = px - r.cx - (px - r.cx - x) * to / s;
            y = py - r.cy - (py - r.cy - y) * to / s;
            s = to;
            bound(r);
            draw(animate);
        }

        function reset() {
            s = 1; x = 0; y = 0;
            pointers.clear();
            gesture = pinch = pan = lastTap = null;
            clearTimeout(closeTimer);
            draw(false);
        }

        function onPicture(px, py) {
            const r = img.getBoundingClientRect();
            return px >= r.left && px <= r.right && py >= r.top && py <= r.bottom;
        }

        function close() {
            const m = window.bootstrap && bootstrap.Modal.getInstance(modal);
            if (m) m.hide();
        }

        function startPinch() {
            const [a, b] = [...pointers.values()];
            pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2,
                s: s, x: x, y: y, r: rest() };
            pan = null;
        }

        function startPan(p) {
            pan = { px: p.x, py: p.y, x: x, y: y };
        }

        body.addEventListener('pointerdown', function(e) {
            if (e.pointerType === 'mouse' && e.button !== 0) return;
            pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
            if (e.pointerType === 'mouse') body.setPointerCapture(e.pointerId);
            if (pointers.size === 1) {
                gesture = { x: e.clientX, y: e.clientY, time: e.timeStamp, type: e.pointerType,
                    multi: false, moved: false, s: s };
                startPan(pointers.get(e.pointerId));
            } else if (pointers.size === 2) {
                if (gesture) gesture.multi = true;
                startPinch();
            }
        });

        body.addEventListener('pointermove', function(e) {
            const p = pointers.get(e.pointerId);
            if (!p) return;
            p.x = e.clientX; p.y = e.clientY;
            if (gesture && Math.hypot(p.x - gesture.x, p.y - gesture.y) > TAP_MOVE) gesture.moved = true;
            if (pinch && pointers.size >= 2) {
                const [a, b] = [...pointers.values()];
                const to = Math.min(MAX, Math.max(1, pinch.s * Math.hypot(a.x - b.x, a.y - b.y) / pinch.d));
                const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
                // the picture point that was under the fingers' midpoint stays under it
                s = to;
                x = mx - pinch.r.cx - (pinch.mx - pinch.r.cx - pinch.x) * to / pinch.s;
                y = my - pinch.r.cy - (pinch.my - pinch.r.cy - pinch.y) * to / pinch.s;
                bound(pinch.r);
                draw(false);
            } else if (pan && s > 1) {
                const r = rest();
                x = pan.x + p.x - pan.px;
                y = pan.y + p.y - pan.py;
                bound(r);
                draw(false);
            }
        });

        function lift(e) {
            if (!pointers.has(e.pointerId)) return;
            const p = pointers.get(e.pointerId);
            pointers.delete(e.pointerId);
            if (pointers.size === 1) {
                // one finger of a pinch lifted: the other one pans from here, without a jump
                pinch = null;
                startPan([...pointers.values()][0]);
                return;
            }
            if (pointers.size > 0) { startPinch(); return; }
            pinch = pan = null;
            const g = gesture;
            gesture = null;
            if (!g || e.type === 'pointercancel') return;
            if (g.multi) { lastTap = null; return; }
            const dx = p.x - g.x, dy = p.y - g.y;
            if (!g.moved && e.timeStamp - g.time < TAP_TIME * 2) tap(p.x, p.y, g.type, e.timeStamp);
            else if (g.type !== 'mouse' && g.s === 1 && Math.abs(dx) > 60 && Math.abs(dy) < 50)
                modal.dispatchEvent(new CustomEvent('viewer:swipe', { detail: { step: dx < 0 ? 1 : -1 } }));
        }
        body.addEventListener('pointerup', lift);
        body.addEventListener('pointercancel', lift);

        function toggle(px, py) {
            if (s > 1) { s = 1; x = 0; y = 0; draw(true); }
            else zoomAt(px, py, TAP_ZOOM, null, true);
        }

        function tap(px, py, type, time) {
            const hit = onPicture(px, py);
            if (type === 'mouse') {
                if (hit) toggle(px, py); else close();
                return;
            }
            const second = lastTap && time - lastTap.time < TAP_TIME && Math.hypot(px - lastTap.x, py - lastTap.y) < 40;
            if (second) {
                clearTimeout(closeTimer);
                lastTap = null;
                toggle(px, py);
                return;
            }
            lastTap = { time: time, x: px, y: py };
            // beside the picture: close, unless a second tap follows (then it was a double tap)
            if (!hit) closeTimer = setTimeout(close, TAP_TIME);
        }

        body.addEventListener('wheel', function(e) {
            e.preventDefault();
            const lines = e.deltaMode === 1 ? 16 : 1;
            // ctrlKey = a trackpad pinch, which reports small steps
            zoomAt(e.clientX, e.clientY, s * Math.exp(-e.deltaY * lines * (e.ctrlKey ? 0.01 : 0.002)));
        }, { passive: false });

        modal.addEventListener('keydown', function(e) {
            const r = body.getBoundingClientRect();
            const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
            if (e.key === '+' || e.key === '=') { e.preventDefault(); zoomAt(cx, cy, s * 1.5, null, true); }
            if (e.key === '-') { e.preventDefault(); zoomAt(cx, cy, s / 1.5, null, true); }
            if (e.key === '0') { e.preventDefault(); s = 1; x = 0; y = 0; draw(true); }
        });

        img.addEventListener('dragstart', function(e) { e.preventDefault(); });
        modal.addEventListener('shown.bs.modal', reset);
        modal.addEventListener('hidden.bs.modal', reset);
        // image-gallery.js shows another picture in this modal: start it unzoomed
        modal.addEventListener('gallery:change', reset);
    }

    // iOS Safari: a pinch in the viewer must not zoom the page behind it
    document.addEventListener('gesturestart', function(e) {
        if (document.querySelector('.fullscreen-image-modal.show')) e.preventDefault();
    });

    document.addEventListener('DOMContentLoaded', function() {
        document.querySelectorAll('.fullscreen-image-modal').forEach(setup);
    });
})();
