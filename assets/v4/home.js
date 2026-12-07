/* Sverkaus v4 home — scroll reveals and small scene animations */
(function () {
    'use strict';
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const onView = (el, fn, threshold) => {
        if (!('IntersectionObserver' in window)) { fn(); return; }
        const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { fn(); io.disconnect(); } }), { threshold: threshold || 0.25 });
        io.observe(el);
    };

    function reveals() {
        document.querySelectorAll('.rv').forEach(el => {
            if (reduce) { el.classList.add('in'); return; }
            onView(el, () => el.classList.add('in'), 0.15);
        });
    }

    /* live feeds: highlight one feed at a time and replay its hand pose */
    function feeds() {
        const wrap = document.getElementById('feeds');
        if (!wrap) return;
        const items = Array.from(wrap.querySelectorAll('.feed'));
        let i = 0, timer = 0;
        const show = n => items.forEach((f, k) => {
            const on = k === n;
            f.classList.toggle('on', on);
            if (on) { const s = f.querySelector('svg'); if (s) s.dispatchEvent(new Event('replay')); }
        });
        if (reduce) return;
        const io = new IntersectionObserver(es => es.forEach(e => {
            if (e.isIntersecting && !timer) timer = setInterval(() => { i = (i + 1) % items.length; show(i); }, 2600);
            else if (!e.isIntersecting && timer) { clearInterval(timer); timer = 0; }
        }), { threshold: 0.3 });
        io.observe(wrap);
    }

    /* edge QA: gates tick row by row, then the verdict appears */
    function qa() {
        const box = document.getElementById('qa-console');
        if (!box) return;
        const rows = Array.from(box.querySelectorAll('.qa-row'));
        const finish = () => rows.forEach(r => { r.querySelectorAll('.qa-g').forEach(g => g.classList.add('done')); r.querySelector('.qa-res').classList.add('show'); if (r.classList.contains('bad')) r.classList.add('done-row'); });
        if (reduce) { finish(); return; }
        onView(box, () => {
            let t = 300;
            rows.forEach(r => {
                r.querySelectorAll('.qa-g').forEach(g => { setTimeout(() => g.classList.add('done'), t); t += 220; });
                setTimeout(() => { r.querySelector('.qa-res').classList.add('show'); if (r.classList.contains('bad')) r.classList.add('done-row'); }, t);
                t += 260;
            });
        }, 0.35);
    }

    function boot() { reveals(); feeds(); qa(); }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
})();
