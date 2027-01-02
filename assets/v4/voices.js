/* "Why on site": quote cards held in a sticky stage. As the page scrolls,
   each card comes out of the centre (small, faint, photo blurred -> sharp),
   holds, then drifts forward and fades while the next one emerges. Only the
   photo layer is blurred in motion; the text just fades and scales.
   Photos: set style="--photo:url(/assets/people/x.jpg)" on a .vo-card.
   A stop between two cards is carried on to the next one (see Snap below).
   Without JS or with reduced motion the cards simply stack. */
(() => {
    const vo = document.querySelector('.vo');
    if (!vo || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const cards = [...vo.querySelectorAll('.vo-card')];
    const photos = cards.map(c => c.querySelector('.vo-photo'));
    const n = cards.length;
    if (!n) return;
    vo.classList.add('js-vo');
    vo.style.setProperty('--n', n);

    const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
    // while the stage slides in, the first card already comes out of the
    // centre (p 0 -> HOLD); once the stage is pinned, scroll runs HOLD -> n
    const HOLD = 0.36;
    let raf = 0, on = false;
    const draw = () => {
        raf = 0;
        const r = vo.getBoundingClientRect();
        const vh = window.innerHeight;
        const run = vo.offsetHeight - vh;
        const p = r.top > 0
            ? HOLD * clamp(1 - r.top / (0.4 * vh), 0, 1)
            : HOLD + clamp(-r.top / Math.max(run, 1), 0, 1) * (n - 2 * HOLD);   // ends with the last card held
        cards.forEach((c, i) => {
            let d = p - (i + 0.5);                 // 0 = centred
            if (i === n - 1) d = Math.min(d, 0);   // the last card stays
            const t = clamp((Math.abs(d) - 0.14) / 0.36, 0, 1);
            const e = t * t * (3 - 2 * t);         // smoothstep
            const o = 1 - e;
            const s = d < 0 ? 1 - 0.45 * e : 1 + 0.08 * e;
            const b = d < 0 ? 22 * e : 12 * e;
            c.style.opacity = o.toFixed(3);
            c.style.transform = `translate(-50%, -50%) scale(${s.toFixed(4)})`;
            if (photos[i]) photos[i].style.filter = b > 0.2 ? `blur(${b.toFixed(1)}px)` : 'none';
            c.style.visibility = o < 0.01 ? 'hidden' : 'visible';
            c.classList.toggle('is-on', o > 0.6);
        });
    };
    const tick = () => { if (on && !raf) raf = requestAnimationFrame(draw); };
    new IntersectionObserver(es => es.forEach(e => {
        on = e.isIntersecting;
        if (on) tick();
    }), { rootMargin: '20% 0px' }).observe(vo);
    window.addEventListener('scroll', tick, { passive: true });

    // Snap: once scrolling stops between two cards, finish the move to the
    // next card in the direction of travel, so a short swipe is enough. The
    // browser's own smooth scroll does the move, and any new touch or wheel
    // cancels it. Before the first card and after the last one, scrolling is
    // left alone.
    const at = i => vo.getBoundingClientRect().top + scrollY +
        (vo.offsetHeight - innerHeight) * (i + 0.5 - HOLD) / (n - 2 * HOLD);
    let rest = scrollY, timer = 0, touching = false;
    const settle = () => {
        timer = 0;
        if (touching) return;
        const y = scrollY, a = at(0), z = at(n - 1);
        const dir = Math.sign(y - rest);
        rest = y;
        if (!on || y <= a + 1 || y >= z - 1) return;
        const f = (y - a) / ((z - a) / (n - 1));
        const k = Math.floor(f), r = f - k;   // between card k and k + 1
        const to = dir > 0 ? (r > 0.04 ? k + 1 : k)
            : dir < 0 ? (r < 0.96 ? k : k + 1)
            : Math.round(f);
        const ty = at(to);
        if (Math.abs(ty - y) > 1) window.scrollTo({ top: ty, behavior: 'smooth' });
    };
    const later = ms => { clearTimeout(timer); timer = setTimeout(settle, ms); };
    window.addEventListener('scroll', () => later(touching ? 400 : 160), { passive: true });
    window.addEventListener('touchstart', () => { touching = true; clearTimeout(timer); rest = scrollY; }, { passive: true });
    const lift = () => { touching = false; later(160); };
    window.addEventListener('touchend', lift, { passive: true });
    window.addEventListener('touchcancel', lift, { passive: true });
    window.addEventListener('resize', tick);
    draw();
})();
