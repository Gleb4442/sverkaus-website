/* Sverkaus — Sites funnel (/partners): goal picker, value-flow reveal,
   and the "From Shift to Pilot" path animation.
   Without JS everything is shown in its final state. */
(function () {
    'use strict';

    const root = document.documentElement;
    root.classList.add('sites-js');
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const hasIO = 'IntersectionObserver' in window;
    const SVGNS = 'http://www.w3.org/2000/svg';
    const ACCENT = '#2563eb';
    const AMBER = '#d97706';

    const clamp01 = v => Math.max(0, Math.min(1, v));
    const easeInOut = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
    const easeOut = t => 1 - Math.pow(1 - t, 3);
    function el(tag, attrs, parent) {
        const n = document.createElementNS(SVGNS, tag);
        for (const k in attrs) n.setAttribute(k, attrs[k]);
        if (parent) parent.appendChild(n);
        return n;
    }

    /* ---------- 01. Goal picker: chips select one panel ---------- */
    function initGoals() {
        const wrap = document.querySelector('[data-goal-picker]');
        if (!wrap) return;
        const group = wrap.querySelector('.goal-chips');
        const chips = Array.from(wrap.querySelectorAll('.goal-chip'));
        const panels = Array.from(wrap.querySelectorAll('.goal-panel'));
        const panelBox = wrap.querySelector('.goal-panels');
        if (!chips.length || !panels.length) return;
        if (panelBox) panelBox.setAttribute('aria-live', 'polite');

        function select(key) {
            chips.forEach(c => c.setAttribute('aria-pressed', String(c.dataset.goal === key)));
            panels.forEach(p => p.classList.toggle('is-active', p.dataset.goal === key));
        }
        chips.forEach(c => c.addEventListener('click', () => select(c.dataset.goal)));
        group.addEventListener('keydown', e => {
            const i = chips.indexOf(document.activeElement);
            if (i < 0) return;
            let j = -1;
            if (e.key === 'ArrowRight' || e.key === 'ArrowDown') j = (i + 1) % chips.length;
            else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') j = (i - 1 + chips.length) % chips.length;
            else if (e.key === 'Home') j = 0;
            else if (e.key === 'End') j = chips.length - 1;
            if (j < 0) return;
            e.preventDefault();
            chips[j].focus();
            select(chips[j].dataset.goal);
        });
        const start = chips.find(c => c.getAttribute('aria-pressed') === 'true') || chips[0];
        select(start.dataset.goal);
    }

    /* ---------- 03. Reveal: armed only when below the fold ---------- */
    function initReveal() {
        if (reduceMotion || !hasIO) return;
        document.querySelectorAll('[data-reveal]').forEach(n => {
            if (n.getBoundingClientRect().top < window.innerHeight * 0.85) return;
            n.classList.add('rv-pending');
            const io = new IntersectionObserver(es => es.forEach(e => {
                if (e.isIntersecting) { n.classList.add('rv-in'); io.disconnect(); }
            }), { threshold: 0.35 });
            io.observe(n);
        });
    }

    /* ---------- 04. From Shift to Pilot ----------
       A dashed track joins the five nodes; on scroll-in a blue line draws
       through steps 1-4 and lights each node as it arrives, then a dashed
       amber segment reaches "Partner pricing". Afterwards a small pulse
       travels the path while it is on screen (same idea as the engine loop). */
    function initPath() {
        const flow = document.getElementById('path-flow');
        const svg = flow && flow.querySelector('.path-svg');
        if (!flow || !svg) return;
        const steps = Array.from(flow.querySelectorAll('.path-step'));
        const nodes = steps.map(s => s.querySelector('.path-node'));
        if (nodes.length < 3 || nodes.some(n => !n)) return;
        const last = nodes.length - 1;

        flow.classList.add('has-line');
        const defs = el('defs', {}, svg);
        const mask = el('mask', { id: 'pf-deal-mask', maskUnits: 'userSpaceOnUse', x: 0, y: 0, width: 1, height: 1 }, defs);
        const maskPath = el('path', { fill: 'none', stroke: '#fff', 'stroke-width': 8, 'stroke-linecap': 'round' }, mask);
        const track = el('path', { fill: 'none', stroke: 'rgba(15,23,42,0.13)', 'stroke-width': 2, 'stroke-dasharray': '2 7', 'stroke-linecap': 'round' }, svg);
        const line = el('path', { fill: 'none', stroke: ACCENT, 'stroke-width': 3, 'stroke-linecap': 'round' }, svg);
        const deal = el('path', { fill: 'none', stroke: AMBER, 'stroke-width': 2.5, 'stroke-dasharray': '5 7', 'stroke-linecap': 'round', mask: 'url(#pf-deal-mask)' }, svg);
        const head = el('circle', { r: 6, fill: ACCENT, opacity: 0 }, svg);
        const pulse = el('circle', { r: 4.5, fill: ACCENT, opacity: 0 }, svg);

        let mainLen = 0, dealLen = 0, fullLen = 0, at = [], atFull = [];
        let progress = reduceMotion ? 1 : 0;

        function centres() {
            const fr = flow.getBoundingClientRect();
            return nodes.map(n => {
                const r = n.getBoundingClientRect();
                return [r.left + r.width / 2 - fr.left, r.top + r.height / 2 - fr.top];
            });
        }
        function seg(a, b) {
            const dx = b[0] - a[0], dy = b[1] - a[1];
            const f = n => n.toFixed(1);
            if (Math.abs(dx) >= Math.abs(dy)) {
                const k = dx * 0.5;
                return `C ${f(a[0] + k)} ${f(a[1])}, ${f(b[0] - k)} ${f(b[1])}, ${f(b[0])} ${f(b[1])}`;
            }
            const k = dy * 0.5;
            return `C ${f(a[0])} ${f(a[1] + k)}, ${f(b[0])} ${f(b[1] - k)}, ${f(b[0])} ${f(b[1])}`;
        }

        function layout() {
            const W = flow.clientWidth, H = flow.clientHeight;
            if (!W || !H) return;
            svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
            mask.setAttribute('width', W); mask.setAttribute('height', H);
            const P = centres();
            const probe = el('path', { fill: 'none', stroke: 'none' }, svg);
            let d = `M ${P[0][0].toFixed(1)} ${P[0][1].toFixed(1)}`;
            at = [0];
            for (let i = 1; i <= last; i++) {
                d += ' ' + seg(P[i - 1], P[i]);
                probe.setAttribute('d', d);
                at.push(probe.getTotalLength());
                if (i === last - 1) line.setAttribute('d', d);
            }
            probe.remove();
            track.setAttribute('d', d);
            const dd = `M ${P[last - 1][0].toFixed(1)} ${P[last - 1][1].toFixed(1)} ` + seg(P[last - 1], P[last]);
            deal.setAttribute('d', dd);
            maskPath.setAttribute('d', dd);
            mainLen = line.getTotalLength();
            dealLen = deal.getTotalLength();
            fullLen = track.getTotalLength();
            atFull = at.slice();
            line.setAttribute('stroke-dasharray', `${mainLen.toFixed(1)} ${(mainLen + 2).toFixed(1)}`);
            maskPath.setAttribute('stroke-dasharray', `${dealLen.toFixed(1)} ${(dealLen + 2).toFixed(1)}`);
            render(progress);
        }

        // p in [0,1]: 0-0.8 draws steps 1-4, 0.8-1 reaches the pricing node
        const SPLIT = 0.8;
        function render(p) {
            progress = p;
            const a = easeInOut(clamp01(p / SPLIT));
            const b = easeOut(clamp01((p - SPLIT) / (1 - SPLIT)));
            const drawn = a * mainLen;
            line.setAttribute('stroke-dashoffset', (mainLen - drawn).toFixed(1));
            maskPath.setAttribute('stroke-dashoffset', (dealLen * (1 - b)).toFixed(1));
            let pt = null;
            if (p > 0 && p < SPLIT) pt = line.getPointAtLength(drawn);
            else if (p >= SPLIT && p < 1) pt = deal.getPointAtLength(b * dealLen);
            if (pt) {
                head.setAttribute('cx', pt.x.toFixed(1)); head.setAttribute('cy', pt.y.toFixed(1));
                head.setAttribute('fill', p >= SPLIT ? AMBER : ACCENT);
                head.setAttribute('opacity', '1');
            } else head.setAttribute('opacity', '0');
            steps.forEach((s, i) => {
                const lit = i < last ? (p > 0 && drawn >= at[i] - 4) || p >= 1 : b >= 0.97;
                s.classList.toggle('is-lit', lit);
            });
        }

        function play() {
            const T = 3400, t0 = performance.now();
            (function step(now) {
                const u = Math.min(1, (now - t0) / T);
                render(u);
                if (u < 1) requestAnimationFrame(step);
                else { flow.classList.remove('is-armed'); startIdle(); }
            })(t0);
        }

        // calm idle pulse along the whole path while visible
        let idleOn = false, visible = false, idleRaf = 0;
        function idle(now) {
            const P = 7200, u = (now % P) / P;
            const travel = clamp01(u / 0.8);
            const pos = easeInOut(travel) * fullLen;
            const pt = track.getPointAtLength(pos);
            pulse.setAttribute('cx', pt.x.toFixed(1)); pulse.setAttribute('cy', pt.y.toFixed(1));
            pulse.setAttribute('fill', pos > atFull[last - 1] ? AMBER : ACCENT);
            pulse.setAttribute('opacity', u < 0.8 ? (Math.min(1, travel * 12, (1 - travel) * 12) * 0.9).toFixed(2) : '0');
            steps.forEach((s, i) => s.classList.toggle('is-near', u < 0.8 && Math.abs(pos - atFull[i]) < 20));
            idleRaf = visible ? requestAnimationFrame(idle) : 0;
        }
        function startIdle() { idleOn = true; if (visible && !idleRaf) idleRaf = requestAnimationFrame(idle); }

        layout();
        if ('ResizeObserver' in window) new ResizeObserver(() => layout()).observe(flow);
        else window.addEventListener('resize', layout);
        if (document.fonts && document.fonts.ready) document.fonts.ready.then(layout);

        if (reduceMotion || !hasIO) { render(1); return; }

        flow.classList.add('is-armed');
        render(0);
        let played = false;
        new IntersectionObserver(es => es.forEach(e => {
            visible = e.isIntersecting && e.intersectionRatio > 0;
            if (visible && !played && e.intersectionRatio >= 0.35) { played = true; play(); }
            if (visible && idleOn && !idleRaf) idleRaf = requestAnimationFrame(idle);
            if (!visible) steps.forEach(s => s.classList.remove('is-near'));
        }), { threshold: [0, 0.35] }).observe(flow);
    }

    function boot() {
        initGoals();
        initReveal();
        initPath();
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
})();
