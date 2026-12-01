// Image gallery for the full-screen image viewers: the pictures of one project (every viewer opened from the
// same carousel) can be stepped through without closing: arrow buttons, the Left/Right keys, or a swipe when the
// picture is not zoomed. The open viewer shows the other pictures in place; closing it puts its own back.
(function() {
    function picture(modal) {
        const img = modal.querySelector('.modal-body img');
        return {
            title: modal.querySelector('.modal-title').textContent,
            src: img.getAttribute('src'),
            alt: img.alt,
            width: img.getAttribute('width'),
            height: img.getAttribute('height')
        };
    }

    function show(modal, i) {
        const g = modal._gallery;
        const pic = g.pictures[i];
        const img = modal.querySelector('.modal-body img');
        g.index = i;
        modal.querySelector('.modal-title').textContent = pic.title;
        img.src = pic.src;
        img.alt = pic.alt;
        img.setAttribute('width', pic.width);
        img.setAttribute('height', pic.height);
        g.count.textContent = (i + 1) + ' of ' + g.pictures.length;
        // the next and previous pictures load now, so a step shows at once
        [i + 1, i - 1].forEach(function(k) {
            new Image().src = g.pictures[(k + g.pictures.length) % g.pictures.length].src;
        });
        modal.dispatchEvent(new CustomEvent('gallery:change'));
    }

    function step(modal, d) {
        const g = modal._gallery;
        show(modal, (g.index + d + g.pictures.length) % g.pictures.length);
    }

    const CHEVRON = {
        prev: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>',
        next: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>'
    };

    function button(cls, label, icon) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'gallery-nav ' + cls;
        b.setAttribute('aria-label', label);
        b.innerHTML = CHEVRON[icon];
        return b;
    }

    function setup(modal, list, own) {
        const pictures = list.map(picture);
        const count = document.createElement('span');
        count.className = 'gallery-count';
        count.setAttribute('aria-live', 'polite');
        modal.querySelector('.viewer-sub').prepend(count);
        const prev = button('gallery-prev', 'Previous image', 'prev');
        const next = button('gallery-next', 'Next image', 'next');
        modal.querySelector('.modal-header').prepend(prev);
        modal.querySelector('.modal-header').append(next);
        modal._gallery = { pictures: pictures, own: own, index: own, count: count };

        prev.addEventListener('click', function() { step(modal, -1); });
        next.addEventListener('click', function() { step(modal, 1); });
        modal.addEventListener('keydown', function(e) {
            if (e.key === 'ArrowLeft') { e.preventDefault(); step(modal, -1); }
            if (e.key === 'ArrowRight') { e.preventDefault(); step(modal, 1); }
        });

        // a one-finger sideways swipe changes the picture unless it is zoomed (then the finger pans it)
        let x0 = null, y0 = 0;
        const body = modal.querySelector('.modal-body');
        body.addEventListener('touchstart', function(e) {
            x0 = e.touches.length === 1 ? e.touches[0].clientX : null;
            y0 = e.touches.length === 1 ? e.touches[0].clientY : 0;
        }, { passive: true });
        body.addEventListener('touchend', function(e) {
            if (x0 === null || e.changedTouches.length !== 1) return;
            const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
            const zoomed = Number(modal.querySelector('.modal-body img').dataset.scale || 1) > 1;
            x0 = null;
            if (!zoomed && Math.abs(dx) > 60 && Math.abs(dy) < 50) step(modal, dx < 0 ? 1 : -1);
        });

        modal.addEventListener('show.bs.modal', function() { show(modal, own); });
        modal.addEventListener('hidden.bs.modal', function() { show(modal, own); });
    }

    document.addEventListener('DOMContentLoaded', function() {
        document.querySelectorAll('.carousel').forEach(function(carousel) {
            const list = [...carousel.querySelectorAll('[data-bs-toggle="modal"]')]
                .map(function(b) { return document.querySelector(b.getAttribute('data-bs-target')); })
                .filter(function(m) { return m && m.classList.contains('fullscreen-image-modal'); });
            if (list.length < 2) return;
            list.forEach(function(modal, i) { setup(modal, list, i); });
        });
    });
})();
