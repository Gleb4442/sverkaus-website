/* Sverkaus v3 — hand-keypoint illustrations, episode viewer, UI */
(function () {
    'use strict';

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // UI strings: localized pages define window.SVK_I18N (English text -> translation)
    const I18N = window.SVK_I18N || {};
    const tr = s => I18N[s] || s;
    const PAGE_LANG = (document.documentElement.lang || 'en').slice(0, 2);
    const SEP = PAGE_LANG === 'zh' ? '' : ' ', END = PAGE_LANG === 'zh' ? '。' : '.';
    const SVGNS = 'http://www.w3.org/2000/svg';
    const ACCENT = '#2563eb';
    const INK = '#0f172a';

    /* ------------------------------------------------------------------
       Parametric 21-keypoint hand (MediaPipe topology)
       Local frame: wrist at origin, fingers toward -y, palm normal +z.
    ------------------------------------------------------------------ */
    const FINGERS = [
        { b: [-22, -18, 4], a: -2.30, L: [28, 23, 19] }, // thumb (CMC base)
        { b: [-25, -80, 0], a: -1.73, L: [37, 23, 19] }, // index
        { b: [-8, -86, 0],  a: -1.60, L: [41, 26, 20] }, // middle
        { b: [9, -82, 0],   a: -1.48, L: [38, 24, 19] }, // ring
        { b: [24, -71, 0],  a: -1.35, L: [30, 20, 17] }  // pinky
    ];
    const BONES = [
        [0, 1], [1, 2], [2, 3], [3, 4],
        [0, 5], [5, 6], [6, 7], [7, 8],
        [5, 9], [9, 10], [10, 11], [11, 12],
        [9, 13], [13, 14], [14, 15], [15, 16],
        [13, 17], [0, 17], [17, 18], [18, 19], [19, 20]
    ];
    const TIPS = [4, 8, 12, 16, 20];

    function handLocal(p) {
        const pts = [[0, 0, 0]];
        FINGERS.forEach((fg, i) => {
            const f = p.f[i];
            let a = fg.a;
            const spread = p.spread || 0;
            if (i === 1) a -= spread * 0.14;
            if (i === 3) a += spread * 0.1;
            if (i === 4) a += spread * 0.22;
            let bend = [0, 0, 1];
            if (i === 0) {
                const opp = p.opp || 0;
                a += opp * 0.95;
                // thumb curls toward palm centre as it opposes
                bend = norm([0.55 * opp, -0.15 * opp, 1]);
            }
            const d = [Math.cos(a), Math.sin(a), 0];
            let pt = fg.b.slice();
            pts.push(pt.slice());
            let cum = 0;
            for (let s = 0; s < 3; s++) {
                cum += f[s];
                const c = Math.cos(cum), sn = Math.sin(cum);
                const v = [d[0] * c + bend[0] * sn, d[1] * c + bend[1] * sn, d[2] * c + bend[2] * sn];
                pt = [pt[0] + fg.L[s] * v[0], pt[1] + fg.L[s] * v[1], pt[2] + fg.L[s] * v[2]];
                pts.push(pt.slice());
            }
        });
        // contact constraint: pull thumb tip and index tip together for a pinch
        const w = p.pinch || 0;
        if (w > 0) {
            const T4 = pts[4], I8 = pts[8];
            const d = [I8[0] - T4[0], I8[1] - T4[1], I8[2] - T4[2]];
            [[2, 0.3], [3, 0.65], [4, 1]].forEach(([j, k]) => { for (let c = 0; c < 3; c++) pts[j][c] += d[c] * w * 0.7 * k; });
            [[6, 0.2], [7, 0.6], [8, 1]].forEach(([j, k]) => { for (let c = 0; c < 3; c++) pts[j][c] -= d[c] * w * 0.3 * k; });
        }
        return pts;
    }

    function norm(v) { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }

    function rotate(pt, rx, ry, rz) {
        let [x, y, z] = pt;
        // pitch (x)
        let c = Math.cos(rx), s = Math.sin(rx);
        [y, z] = [y * c - z * s, y * s + z * c];
        // yaw (y)
        c = Math.cos(ry); s = Math.sin(ry);
        [x, z] = [x * c + z * s, -x * s + z * c];
        // roll (z)
        c = Math.cos(rz); s = Math.sin(rz);
        [x, y] = [x * c - y * s, x * s + y * c];
        return [x, y, z];
    }

    function project(pose, view) {
        const local = handLocal(pose);
        const F = 520;
        return local.map(p => {
            const lp = [p[0], p[1] + 70, p[2]]; // rotate about palm centre
            const r = rotate(lp, view.rx, view.ry, view.rz || 0);
            const k = F / (F - r[2]);
            return [view.ox + (view.mirror ? -1 : 1) * view.k * r[0] * k, view.oy + view.k * (r[1] - 70) * k, r[2]];
        });
    }

    function projectLocal(pt, view) {
        const F = 520;
        const r = rotate([pt[0], pt[1] + 70, pt[2]], view.rx, view.ry, view.rz || 0);
        const k = F / (F - r[2]);
        return [view.ox + (view.mirror ? -1 : 1) * view.k * r[0] * k, view.oy + view.k * (r[1] - 70) * k];
    }

    /* ------------------------------------------------------------------
       SVG hand renderer
    ------------------------------------------------------------------ */
    function el(tag, attrs, parent) {
        const n = document.createElementNS(SVGNS, tag);
        for (const k in attrs) n.setAttribute(k, attrs[k]);
        if (parent) parent.appendChild(n);
        return n;
    }

    function createHandRenderer(svg, opts) {
        opts = opts || {};
        const gBack = el('g', {}, svg);
        const gPalm = el('path', { fill: 'rgba(11,13,18,0.035)', stroke: 'none' }, svg);
        const gBones = el('g', { stroke: INK, 'stroke-width': opts.bone || 2.2, 'stroke-linecap': 'round' }, svg);
        const gJoints = el('g', {}, svg);
        const lines = BONES.map(() => el('line', {}, gBones));
        const dots = [];
        for (let i = 0; i < 21; i++) {
            const isTip = TIPS.includes(i);
            dots.push(el('circle', {
                r: isTip ? (opts.tip || 4.6) : (opts.joint || 3.4),
                fill: isTip ? ACCENT : '#fff',
                stroke: isTip ? ACCENT : INK,
                'stroke-width': isTip ? 0 : 1.6
            }, gJoints));
        }
        return {
            back: gBack,
            draw(P) {
                BONES.forEach((b, i) => {
                    const a = P[b[0]], c = P[b[1]];
                    const ln = lines[i];
                    ln.setAttribute('x1', a[0].toFixed(1)); ln.setAttribute('y1', a[1].toFixed(1));
                    ln.setAttribute('x2', c[0].toFixed(1)); ln.setAttribute('y2', c[1].toFixed(1));
                    // depth cue: nearer bones darker
                    const depth = (a[2] + c[2]) / 2;
                    ln.setAttribute('stroke-opacity', Math.max(0.35, Math.min(1, 0.75 + depth / 120)).toFixed(2));
                });
                P.forEach((p, i) => {
                    dots[i].setAttribute('cx', p[0].toFixed(1));
                    dots[i].setAttribute('cy', p[1].toFixed(1));
                });
                const palm = [0, 1, 5, 9, 13, 17].map(i => P[i]);
                gPalm.setAttribute('d', 'M' + palm.map(p => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('L') + 'Z');
            }
        };
    }

    /* ------------------------------------------------------------------
       Pose helpers
    ------------------------------------------------------------------ */
    const POSES = {
        open:    { f: [[0.12, 0.12, 0.08], [0.12, 0.1, 0.06], [0.1, 0.1, 0.06], [0.12, 0.1, 0.06], [0.16, 0.12, 0.08]], opp: 0.1, spread: 0.6 },
        relaxed: { f: [[0.2, 0.25, 0.2], [0.3, 0.35, 0.25], [0.35, 0.4, 0.3], [0.4, 0.45, 0.3], [0.45, 0.5, 0.35]], opp: 0.35, spread: 0.3 },
        preshape:{ f: [[0.3, 0.35, 0.25], [0.55, 0.5, 0.3], [0.4, 0.45, 0.25], [0.5, 0.55, 0.3], [0.6, 0.55, 0.35]], opp: 0.85, spread: 0.35, pinch: 0.15 },
        pinch:   { f: [[0.4, 0.5, 0.35], [0.85, 0.8, 0.5], [0.5, 0.55, 0.3], [0.6, 0.65, 0.35], [0.7, 0.65, 0.4]], opp: 1.1, spread: 0.25, pinch: 1 },
        slip:    { f: [[0.25, 0.3, 0.2], [0.55, 0.5, 0.3], [0.45, 0.5, 0.3], [0.55, 0.6, 0.35], [0.65, 0.6, 0.4]], opp: 0.8, spread: 0.3, pinch: 0.35 },
        power:   { f: [[0.45, 0.6, 0.45], [1.15, 1.35, 0.85], [1.2, 1.4, 0.9], [1.2, 1.4, 0.9], [1.15, 1.35, 0.85]], opp: 0.85, spread: 0.0 },
        flat:    { f: [[0.1, 0.08, 0.05], [0.08, 0.06, 0.04], [0.06, 0.05, 0.04], [0.08, 0.06, 0.04], [0.1, 0.08, 0.05]], opp: 0.05, spread: 0.55 },
        top:     { f: [[0.3, 0.35, 0.25], [0.75, 0.9, 0.55], [0.8, 0.95, 0.6], [0.8, 0.95, 0.6], [0.8, 0.9, 0.55]], opp: 0.7, spread: 0.25 }
    };

    function lerp(a, b, t) { return a + (b - a) * t; }
    function ease(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
    function mixPose(A, B, t) {
        return {
            f: A.f.map((row, i) => row.map((v, j) => lerp(v, B.f[i][j], t))),
            opp: lerp(A.opp, B.opp, t),
            spread: lerp(A.spread, B.spread, t),
            pinch: lerp(A.pinch || 0, B.pinch || 0, t)
        };
    }

    /* ------------------------------------------------------------------
       HERO: looping episode — reach, grasp, slip, recover, place, release
    ------------------------------------------------------------------ */
    const T = 8.0;
    const KEYS = [
        { t: 0.0, pose: 'open',     tx: 70,  ty: -30, force: 0.0 },
        { t: 1.5, pose: 'preshape', tx: 18,  ty: 0,   force: 0.02 },
        { t: 2.6, pose: 'pinch',    tx: 0,   ty: 10,  force: 0.88 },
        { t: 3.7, pose: 'pinch',    tx: -10, ty: -14, force: 0.84 },
        { t: 4.1, pose: 'slip',     tx: -12, ty: -6,  force: 0.22 },
        { t: 4.8, pose: 'pinch',    tx: -14, ty: -12, force: 0.95 },
        { t: 6.4, pose: 'pinch',    tx: -50, ty: 6,   force: 0.86 },
        { t: 7.2, pose: 'open',     tx: -56, ty: -6,  force: 0.03 },
        { t: 8.0, pose: 'open',     tx: 70,  ty: -30, force: 0.0 }
    ];
    const EVENTS = [
        { t: 0.0, k: 'REACH', c: '' },
        { t: 2.6, k: 'GRASP', c: '' },
        { t: 4.0, k: 'SLIP', c: 'slip' },
        { t: 4.8, k: 'RECOVER', c: 'recover' },
        { t: 5.8, k: 'PLACE', c: '' },
        { t: 7.2, k: 'RELEASE', c: '' }
    ];

    function sampleKeys(t) {
        let i = 0;
        while (i < KEYS.length - 2 && t >= KEYS[i + 1].t) i++;
        const A = KEYS[i], B = KEYS[i + 1];
        const u = ease(Math.max(0, Math.min(1, (t - A.t) / (B.t - A.t))));
        // jumping back to start at loop end: fade via 'open' anyway
        return {
            pose: mixPose(POSES[A.pose], POSES[B.pose], u),
            tx: lerp(A.tx, B.tx, u), ty: lerp(A.ty, B.ty, u),
            force: lerp(A.force, B.force, u)
        };
    }

    function initHero() {
        const svg = document.getElementById('hero-hand');
        if (!svg) return;

        // wrist camera FOV cone + object + trail live behind the hand
        const back = el('g', {}, svg);
        const trail = el('polyline', { fill: 'none', stroke: ACCENT, 'stroke-width': 1.5, 'stroke-opacity': 0.5, 'stroke-dasharray': '2 4', 'stroke-linecap': 'round' }, back);
        const cone = el('polygon', { fill: 'rgba(31,79,224,0.06)', stroke: 'rgba(31,79,224,0.35)', 'stroke-width': 1, 'stroke-dasharray': '3 3' }, back);
        const obj = el('g', {}, back);
        const objRect = el('rect', { width: 34, height: 34, rx: 8, fill: 'rgba(255,255,255,0.9)', stroke: INK, 'stroke-width': 1.4, 'stroke-dasharray': '4 3' }, obj);
        const objLbl = el('text', { 'font-family': 'JetBrains Mono, monospace', 'font-size': 10.5, fill: '#6b7180' }, obj);
        objLbl.textContent = tr('object');
        const hand = createHandRenderer(svg, { bone: 2.4, joint: 3.6, tip: 5 });
        const cam = el('g', {}, svg);
        const camBody = el('rect', { width: 18, height: 12, rx: 2.5, fill: INK }, cam);
        const camLbl = el('text', { 'font-family': 'JetBrains Mono, monospace', 'font-size': 10.5, fill: '#6b7180' }, cam);
        camLbl.textContent = tr('wrist cam');

        const ro = document.getElementById('ro-t');
        const roEv = document.getElementById('ro-ev');
        const playhead = document.getElementById('playhead');
        const tracks = document.getElementById('tracks');
        const evRow = document.getElementById('events');
        const tactile = document.getElementById('tactile');

        // static tactile waveform for the whole loop
        if (tactile) {
            let d = '';
            for (let x = 0; x <= 400; x += 2) {
                const t = (x / 400) * T;
                const f = sampleKeys(Math.min(t, T - 0.001)).force;
                const noise = Math.sin(x * 0.9) * 0.04 + Math.sin(x * 2.3) * 0.03;
                const y = 11 - Math.max(0, f + (f > 0.1 ? noise : 0)) * 10;
                d += (x === 0 ? 'M' : 'L') + x + ' ' + y.toFixed(2);
            }
            el('path', { d: d + 'L400 12L0 12Z', fill: 'rgba(31,79,224,0.16)' }, tactile);
            el('path', { d, fill: 'none', stroke: ACCENT, 'stroke-width': 1.2, 'vector-effect': 'non-scaling-stroke' }, tactile);
        }
        if (evRow) {
            EVENTS.slice(1).forEach(e => {
                const s = document.createElement('span');
                s.className = 'ev ' + e.c;
                s.textContent = e.k.toLowerCase();
                s.style.left = (e.t / T * 100) + '%';
                evRow.appendChild(s);
            });
        }

        const trailPts = [];
        let lastEv = '';

        function frame(t) {
            const s = sampleKeys(t);
            const view = { rx: 0.22, ry: -0.66 + Math.sin(t / T * Math.PI * 2) * 0.1, rz: 0.06, k: 1.5, ox: 300 + s.tx, oy: 318 + s.ty };
            const P = project(s.pose, view);

            // object between thumb & index once grasped
            const mx = (P[4][0] + P[8][0]) / 2, my = (P[4][1] + P[8][1]) / 2;
            const grasped = s.force > 0.5;
            if (t < 2.4) {
                // object waits at the grasp location
                const gp = project(POSES.pinch, { rx: 0.22, ry: -0.66 + Math.sin(2.6 / T * Math.PI * 2) * 0.1, rz: 0.06, k: 1.5, ox: 300, oy: 328 });
                const gx = (gp[4][0] + gp[8][0]) / 2, gy = (gp[4][1] + gp[8][1]) / 2;
                objRect.setAttribute('x', gx - 17); objRect.setAttribute('y', gy - 17);
                objLbl.setAttribute('x', gx - 17); objLbl.setAttribute('y', gy + 32);
                obj.setAttribute('opacity', 1);
            } else if (t < 7.3) {
                const sag = (t > 4.0 && t < 4.8) ? Math.sin((t - 4.0) / 0.8 * Math.PI) * 9 : 0;
                objRect.setAttribute('x', mx - 17); objRect.setAttribute('y', my - 17 + sag);
                objLbl.setAttribute('x', mx - 17); objLbl.setAttribute('y', my + 32 + sag);
                obj.setAttribute('opacity', 1);
            } else {
                obj.setAttribute('opacity', Math.max(0, 1 - (t - 7.3) / 0.4));
            }
            objRect.setAttribute('stroke', grasped ? ACCENT : INK);

            // wrist camera + FOV cone
            const camPt = projectLocal([4, 18, 26], view);
            camBody.setAttribute('x', camPt[0] - 9); camBody.setAttribute('y', camPt[1] - 6);
            camLbl.setAttribute('x', camPt[0] + 14); camLbl.setAttribute('y', camPt[1] + 22);
            cone.setAttribute('points', [camPt, P[8], P[12], P[16]].map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' '));

            // index-tip trajectory
            trailPts.push([P[8][0], P[8][1]]);
            if (trailPts.length > 70) trailPts.shift();
            trail.setAttribute('points', trailPts.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' '));

            hand.draw(P);

            if (ro) ro.textContent = t.toFixed(2) + ' s';
            let ev = EVENTS[0];
            EVENTS.forEach(e => { if (t >= e.t) ev = e; });
            if (roEv && ev.k !== lastEv) {
                roEv.textContent = ev.k;
                roEv.className = 'viewer-event ' + ev.c;
                lastEv = ev.k;
            }
            if (playhead && tracks && evRow) {
                const tb = tracks.getBoundingClientRect();
                const bb = evRow.getBoundingClientRect();
                playhead.style.left = (bb.left - tb.left + (t / T) * bb.width) + 'px';
            }
        }

        if (reduceMotion) { frame(3.0); return; }

        let running = false, start = null, raf = 0, offset = 0;
        function loop(ts) {
            if (!running) return;
            if (start === null) start = ts - offset * 1000;
            const t = ((ts - start) / 1000) % T;
            offset = t;
            if (t < 0.05) trailPts.length = 0;
            frame(t);
            raf = requestAnimationFrame(loop);
        }
        frame(0);
        const io = new IntersectionObserver(entries => {
            entries.forEach(en => {
                if (en.isIntersecting && !running) { running = true; start = null; raf = requestAnimationFrame(loop); }
                else if (!en.isIntersecting && running) { running = false; cancelAnimationFrame(raf); }
            });
        }, { threshold: 0.05 });
        io.observe(svg);
        document.addEventListener('visibilitychange', () => {
            if (document.hidden && running) { running = false; cancelAnimationFrame(raf); }
        });
    }

    /* ------------------------------------------------------------------
       WORKPLACE TILES: one pose per domain, animated once into place
    ------------------------------------------------------------------ */
    const DASH = { fill: 'rgba(255,255,255,0.92)', stroke: INK, 'stroke-width': 1.3, 'stroke-dasharray': '4 3', 'stroke-linejoin': 'round' };
    function avg(P, ids) { return ids.reduce((a, i) => [a[0] + P[i][0] / ids.length, a[1] + P[i][1] / ids.length], [0, 0]); }

    const TILES = {
        kitchen: {
            hands: [{ pose: 'top', view: { rx: 0.9, ry: -0.3, rz: 0.05, k: 1.25, ox: 290, oy: 282 } }],
            obj(g, H) {
                const P = H[0];
                const c = avg(P, [6, 10, 14, 18, 3]);
                const w = Math.hypot(P[5][0] - P[17][0], P[5][1] - P[17][1]) * 1.25, h = w * 1.25;
                const top = c[1] - h * 0.42;
                el('path', Object.assign({ d: `M${c[0] - w / 2} ${top} L${c[0] - w / 2 + 6} ${top + h} A ${w / 2 - 6} 9 0 0 0 ${c[0] + w / 2 - 6} ${top + h} L${c[0] + w / 2} ${top}` }, DASH), g);
                el('ellipse', Object.assign({ cx: c[0], cy: top, rx: w / 2, ry: 10 }, DASH), g);
                // steam
                [-14, 0, 14].forEach((dx, i) => el('path', { d: `M${c[0] + dx} ${top - 18} q 6 -10 0 -20 q -6 -10 0 -20`, fill: 'none', stroke: ACCENT, 'stroke-width': 1.3, 'stroke-opacity': 0.55 - i * 0.1, 'stroke-linecap': 'round' }, g));
            }
        },
        workshop: {
            hands: [{ pose: 'pinch', view: { rx: 0.2, ry: -0.62, rz: 0.1, k: 1.3, ox: 320, oy: 280 } }],
            obj(g, H) {
                const P = H[0];
                const m = [(P[4][0] + P[8][0]) / 2, (P[4][1] + P[8][1]) / 2];
                el('path', { d: `M${m[0] + 4} ${m[1] + 8} C ${m[0] + 30} ${m[1] + 90}, ${m[0] + 140} ${m[1] + 40}, ${m[0] + 230} ${m[1] + 120}`, stroke: INK, 'stroke-width': 2.2, fill: 'none', 'stroke-opacity': 0.5 }, g);
                el('rect', { x: m[0] - 11, y: m[1] - 8, width: 22, height: 16, rx: 3, fill: '#fff', stroke: ACCENT, 'stroke-width': 1.6 }, g);
                const sx = m[0] - 170, sy = m[1] + 40;
                el('rect', Object.assign({ x: sx, y: sy, width: 64, height: 38, rx: 5 }, DASH), g);
                el('rect', { x: sx + 22, y: sy + 12, width: 20, height: 14, rx: 2, fill: 'none', stroke: INK, 'stroke-width': 1.2 }, g);
                el('path', { d: `M${m[0] - 16} ${m[1] + 6} L ${sx + 70} ${sy + 14}`, stroke: ACCENT, 'stroke-width': 1.4, 'stroke-dasharray': '2 4', fill: 'none', 'stroke-linecap': 'round' }, g);
            }
        },
        laundry: {
            hands: [
                { pose: 'flat', view: { rx: 0.95, ry: 0.0, rz: 0.28, k: 1.0, ox: 200, oy: 250 } },
                { pose: 'flat', view: { rx: 0.95, ry: 0.0, rz: 0.28, k: 1.0, ox: 360, oy: 250, mirror: true } }
            ],
            obj(g, H) {
                const pts = H[0].concat(H[1]);
                const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
                const x0 = Math.min(...xs) - 30, x1 = Math.max(...xs) + 30, y0 = Math.min(...ys) - 18, y1 = Math.max(...ys) + 30;
                const mx = (x0 + x1) / 2;
                el('path', Object.assign({ d: `M${x0 + 34} ${y0} Q ${mx} ${y0 - 16} ${x1 - 34} ${y0} L ${x1} ${y1} Q ${mx} ${y1 + 14} ${x0} ${y1} Z` }, DASH), g);
                el('path', { d: `M${x0 + 30} ${(y0 + y1) / 2 + 10} Q ${mx} ${(y0 + y1) / 2 - 10} ${x1 - 30} ${(y0 + y1) / 2 + 10}`, fill: 'none', stroke: INK, 'stroke-opacity': 0.22, 'stroke-width': 1.2 }, g);
                el('path', { d: `M${mx - 26} ${y1 + 26} l -26 0 m 6 -5 l -6 5 l 6 5 M${mx + 26} ${y1 + 26} l 26 0 m -6 -5 l 6 5 l -6 5`, fill: 'none', stroke: ACCENT, 'stroke-width': 1.5, 'stroke-linecap': 'round' }, g);
            }
        },
        logistics: {
            hands: [{ pose: 'preshape', view: { rx: 0.55, ry: -0.3, rz: 3.0, k: 0.92, ox: 270, oy: 150 } }],
            obj(g, H) {
                const P = H[0];
                const tipY = Math.max(...[4, 8, 12, 16, 20].map(i => P[i][1]));
                const c = avg(P, [4, 8, 12, 16, 20]);
                const w = 150, h = 50, dx = 40, dy = 18;
                const x = c[0] - w / 2 - dx / 2, y = tipY + 30;
                el('path', Object.assign({ d: `M${x} ${y + dy} L${x + dx} ${y} L${x + dx + w} ${y} L${x + w} ${y + dy} Z` }, DASH), g);
                el('path', Object.assign({ d: `M${x} ${y + dy} L${x + w} ${y + dy} L${x + w} ${y + dy + h} L${x} ${y + dy + h} Z` }, DASH), g);
                el('path', Object.assign({ d: `M${x + w} ${y + dy} L${x + w + dx} ${y} L${x + w + dx} ${y + h} L${x + w} ${y + dy + h} Z` }, DASH), g);
                el('path', { d: `M${c[0]} ${tipY + 6} l 0 20 m -5 -6 l 5 6 l 5 -6`, fill: 'none', stroke: ACCENT, 'stroke-width': 1.5, 'stroke-linecap': 'round' }, g);
            }
        }
    };

    TILES.umi = {
        hands: [],
        obj(g) {
            // UMI-style handheld parallel gripper with wrist camera, closing on an object
            const ox = 300, oy = 120;
            const st = { fill: 'rgba(255,255,255,0.95)', stroke: INK, 'stroke-width': 1.8, 'stroke-linejoin': 'round' };
            el('rect', Object.assign({ x: ox - 18, y: oy + 70, width: 36, height: 110, rx: 12 }, st), g);          // handle
            el('rect', Object.assign({ x: ox - 70, y: oy + 40, width: 140, height: 34, rx: 8 }, st), g);          // body
            el('rect', { x: ox - 16, y: oy + 8, width: 32, height: 24, rx: 5, fill: INK }, g);                       // wrist camera
            el('circle', { cx: ox, cy: oy + 20, r: 6, fill: '#fff' }, g);
            el('path', { d: `M${ox - 30} ${oy + 8} L ${ox - 120} ${oy - 70} M${ox + 30} ${oy + 8} L ${ox + 120} ${oy - 70}`, stroke: ACCENT, 'stroke-width': 1.2, 'stroke-dasharray': '3 4', fill: 'none' }, g);
            el('rect', Object.assign({ x: ox - 26, y: oy - 78, width: 52, height: 44, rx: 8 }, DASH), g);          // object
            const fl = el('g', {}, g), fr = el('g', {}, g);
            el('rect', Object.assign({ x: ox - 66, y: oy - 60, width: 14, height: 102, rx: 5 }, st), fl);
            el('rect', Object.assign({ x: ox + 52, y: oy - 60, width: 14, height: 102, rx: 5 }, st), fr);
            el('circle', { cx: ox - 59, cy: oy - 52, r: 4.5, fill: ACCENT }, fl);
            el('circle', { cx: ox + 59, cy: oy - 52, r: 4.5, fill: ACCENT }, fr);
            this._fl = fl; this._fr = fr;
        },
        anim(u) {
            const d = 26 * u;
            if (this._fl) this._fl.setAttribute('transform', `translate(${d.toFixed(1)} 0)`);
            if (this._fr) this._fr.setAttribute('transform', `translate(${(-d).toFixed(1)} 0)`);
        }
    };

    function initTiles() {
        document.querySelectorAll('svg[data-hand]').forEach(svg => {
            const cfg = TILES[svg.dataset.hand];
            if (!cfg) return;
            const objLayer = el('g', {}, svg);
            const renderers = cfg.hands.map(() => createHandRenderer(svg, { bone: 2, joint: 3.1, tip: 4.2 }));
            cfg.obj(objLayer, cfg.hands.map(h => project(POSES[h.pose], h.view)));

            function drawAt(u) {
                const e = ease(u);
                cfg.hands.forEach((h, i) => renderers[i].draw(project(mixPose(POSES.open, POSES[h.pose], e), h.view)));
                if (cfg.anim) cfg.anim(e);
                objLayer.setAttribute('opacity', (0.25 + 0.75 * e).toFixed(2));
            }
            if (reduceMotion) { drawAt(1); return; }
            drawAt(0);
            let animating = false;
            function play() {
                if (animating) return;
                animating = true;
                const t0 = performance.now();
                (function step(now) {
                    const u = Math.min(1, (now - t0) / 1400);
                    drawAt(u);
                    if (u < 1) requestAnimationFrame(step); else animating = false;
                })(t0);
            }
            const io = new IntersectionObserver(es => {
                es.forEach(e => { if (e.isIntersecting) { play(); io.disconnect(); } });
            }, { threshold: 0.4 });
            io.observe(svg);
            svg.addEventListener('replay', () => { if (!animating) { drawAt(0); play(); } });
        });
    }

    /* ------------------------------------------------------------------
       Glass lens for the header pill (Chromium: SVG backdrop filter).
       The centre stays clear; inside a rim band along the edge the backdrop
       is magnified toward the edge and softly blurred, like the rounded
       edge of real glass. The sample depth is monotonic in the distance
       from the edge, so nothing is ever mirrored, and there is no colour
       split. R/G hold the offset, B holds the rim mask.
    ------------------------------------------------------------------ */
    const LENS_SCALE = 30;   // feDisplacementMap scale; |offset| <= LENS_SCALE / 2
    function buildLensMap(W, H) {
        const c = document.createElement('canvas');
        c.width = W; c.height = H;
        const ctx = c.getContext('2d');
        const img = ctx.createImageData(W, H);
        const d = img.data;
        const r = H / 2;
        const rim = Math.min(26, r * 0.86);           // width of the bending band
        const A = Math.min(LENS_SCALE / 2 - 0.5, rim * 0.47); // offset at the very edge (< rim / 2: monotonic)
        for (let y = 0; y < H; y++) {
            for (let x = 0; x < W; x++) {
                const px = x + 0.5, py = y + 0.5;
                const cx = Math.min(Math.max(px, r), W - r);
                const dx = px - cx, dy = py - r;
                const dist = Math.hypot(dx, dy);
                const k = Math.max(0, r - dist);         // distance inside the edge
                let vx = 0, vy = 0, m = 0;
                if (k < rim && dist > 0.001) {
                    const u = 1 - k / rim;               // 1 at the edge, 0 on the inner line
                    const off = A * u * u;               // smooth start, strongest at the edge
                    vx = -dx / dist * off;               // sample further inside: magnified edge
                    vy = -dy / dist * off;
                    m = Math.min(1, u * 1.6);             // rim mask: full on the outer band, fading inward
                }
                const i = (y * W + x) * 4;
                d[i] = Math.round((0.5 + vx / LENS_SCALE) * 255);
                d[i + 1] = Math.round((0.5 + vy / LENS_SCALE) * 255);
                d[i + 2] = Math.round(m * 255);
                d[i + 3] = 255;
            }
        }
        ctx.putImageData(img, 0, 0);
        return c.toDataURL('image/png');
    }

    function initLens(glass) {
        const ua = navigator.userAgent;
        const chromium = /Chrome\/|Chromium\/|Edg\//.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua);
        if (!glass || !chromium || !window.CSS || !CSS.supports('backdrop-filter', 'url(#a)') || !('ResizeObserver' in window)) return;
        const NS = SVGNS, svg = document.createElementNS(NS, 'svg');
        svg.setAttribute('width', '0'); svg.setAttribute('height', '0'); svg.setAttribute('aria-hidden', 'true');
        svg.style.position = 'absolute';
        svg.innerHTML =
            '<filter id="lg-lens" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">' +
            '<feImage x="0" y="0" width="1" height="1" preserveAspectRatio="none" result="map"/>' +
            '<feGaussianBlur in="SourceGraphic" stdDeviation="9" edgeMode="duplicate" result="frost"/>' +
            '<feDisplacementMap in="frost" in2="map" scale="' + LENS_SCALE + '" xChannelSelector="R" yChannelSelector="G" result="bent"/>' +
            '<feColorMatrix in="map" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 1 0 0" result="rim"/>' +
            '<feComposite in="bent" in2="rim" operator="in" result="edge"/>' +
            '<feMerge><feMergeNode in="frost"/><feMergeNode in="edge"/></feMerge>' +
            '</filter>';
        document.body.appendChild(svg);
        const feImg = svg.querySelector('feImage');
        // a map is a per-pixel pass plus a PNG encode: while the pill morphs the
        // last one is stretched to fit, a fresh one is built once it settles
        const maps = new Map();
        let lastW = 0, lastH = 0, fw = 0, fh = 0, timer = 0;
        const build = () => {
            timer = 0;
            const W = Math.round(glass.offsetWidth), H = Math.round(glass.offsetHeight);
            if (W < 8 || H < 8 || (W === lastW && H === lastH)) return;
            lastW = W; lastH = H;
            const key = W + 'x' + H;
            let url = maps.get(key);
            if (!url) { url = buildLensMap(W, H); if (maps.size > 6) maps.clear(); maps.set(key, url); }
            feImg.setAttribute('href', url);
        };
        const fit = () => {
            const W = Math.round(glass.offsetWidth), H = Math.round(glass.offsetHeight);
            if (W !== fw) { fw = W; feImg.setAttribute('width', W); }
            if (H !== fh) { fh = H; feImg.setAttribute('height', H); }
        };
        new ResizeObserver(() => { fit(); clearTimeout(timer); timer = setTimeout(build, 140); }).observe(glass);
        fit(); build();
        document.documentElement.classList.add('lg-lens');
    }

    /* ------------------------------------------------------------------
       UI: header, menu, reveal, gate bar, form
    ------------------------------------------------------------------ */
    function initHeader() {
        const hdr = document.getElementById('hdr');
        const bar = document.getElementById('bar');
        const btn = document.getElementById('menu-btn');
        if (!hdr || !bar) return;

        // exact docked width: measure a hidden clone in docked state
        let dockW = 600;
        function measureDocked() {
            const ghost = document.createElement('div');
            ghost.className = 'hdr docked';
            ghost.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;top:-200px;left:0;right:0;';
            const b = bar.cloneNode(true);
            b.removeAttribute('id');
            b.querySelectorAll('[id]').forEach(n => n.removeAttribute('id'));
            b.style.cssText = 'width:max-content;transition:none;';
            b.querySelectorAll('*').forEach(n => { n.style.cssText = 'transition:none;'; });
            ghost.appendChild(b);
            document.body.appendChild(ghost);
            dockW = Math.ceil(b.getBoundingClientRect().width);
            ghost.remove();
        }
        measureDocked();
        if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { measureDocked(); lastE = -1; render(); });
        window.addEventListener('resize', () => requestAnimationFrame(() => { measureDocked(); lastE = -1; render(); }));

        /* Scroll-linked morph. On the Overview the hero is a short pinned
           scene (#hero-scene): scroll progress across it drives both the
           pill morph and the star's flight, so they share one clock.
           Progress is eased toward the scroll position with a frame-rate
           independent filter, so wheel notches glide instead of stepping. */
        const scene = document.getElementById('hero-scene');
        let range = 240;
        function measureScene() {
            if (!scene) return;
            const vh = window.innerHeight;
            const len = reduceMotion ? 0 : Math.round(Math.min(520, Math.max(300, vh * 0.55)));
            scene.style.setProperty('--scene', len + 'px');
            range = Math.max(240, len);
        }
        measureScene();
        const HDR_END = scene ? 0.72 : 1;            // pill is formed before the star lands
        const brandEl = bar.querySelector('.brand');
        const wordEl = bar.querySelector('.brand-word');
        const slotEl = bar.querySelector('.brand-slot');
        const glassEl = bar.querySelector('.glass');
        // fade the inner line: .bottom-projects has opacity:1 !important after the intro
        const tagEl = scene ? (scene.querySelector('.bottom-projects .tagline') || scene.querySelector('.bottom-projects')) : null;
        const smooth = t => t * t * (3 - 2 * t);
        const lerpN = (a, b, t) => a + (b - a) * t;
        const clamp01 = v => Math.min(1, Math.max(0, v));
        let target = 0, cur = 0, morphRaf = 0, lastT = 0;
        let docked = false, landed = false, onDark = false;
        const darkSections = Array.from(document.querySelectorAll('.pilot-dark-band, .dark'));
        let darkSpans = [];
        const measureDark = () => {
            const y = window.scrollY;
            darkSpans = darkSections.map(sec => { const r = sec.getBoundingClientRect(); return [r.top + y, r.bottom + y]; });
        };
        measureDark();
        window.addEventListener('load', measureDark);
        let lastE = -1, lastDockStar = null;
        window.__svkSceneP = () => cur;

        function render() {
            if (cur === lastE) { checkDark(); return; }   // scene settled: only the dark probe can change
            lastE = cur;
            const e = smooth(clamp01(cur / HDR_END));
            const gutter = Math.min(30, Math.max(18, window.innerWidth * 0.03));
            const expW = hdr.clientWidth - 2 * gutter;
            const mobile = window.innerWidth <= 900;
            bar.style.width = lerpN(expW, dockW, e).toFixed(1) + 'px';
            bar.style.height = lerpN(72, 56, e).toFixed(1) + 'px';
            bar.style.transform = `translate3d(0, ${lerpN(0, 12, e).toFixed(2)}px, 0)`;
            bar.style.paddingLeft = lerpN(0, mobile ? 8 : 10, e).toFixed(1) + 'px';
            bar.style.paddingRight = lerpN(0, mobile ? 6 : 8, e).toFixed(1) + 'px';
            if (glassEl) glassEl.style.opacity = Math.min(1, e * 1.25).toFixed(3);
            if (wordEl) {
                const w = Math.max(0, 1 - e * 1.4);
                wordEl.style.maxWidth = (140 * w).toFixed(1) + 'px';
                wordEl.style.opacity = Math.max(0, 1 - e * 2.6).toFixed(3);
            }
            if (brandEl) brandEl.style.gap = (10 * (1 - e)).toFixed(1) + 'px';
            if (slotEl) { const z = lerpN(38, 36, e).toFixed(1) + 'px'; slotEl.style.width = z; slotEl.style.height = z; }
            if (tagEl) tagEl.style.opacity = clamp01(1 - cur * 2.2).toFixed(3);

            const nowDocked = e > 0.5;
            if (nowDocked !== docked) { docked = nowDocked; hdr.classList.toggle('docked', docked); }
            const nowLanded = e > 0.985;
            if (nowLanded !== landed) { landed = nowLanded; hdr.classList.toggle('landed', landed); }
            checkDark();
            if (window.__svkDockFrame) window.__svkDockFrame();
        }
        function checkDark() {
            if (!darkSpans.length) return;
            const probe = window.scrollY + 40;
            const dark = darkSpans.some(([t, b]) => t <= probe && b >= probe);
            if (dark !== onDark) { onDark = dark; hdr.classList.toggle('on-dark', dark); }
            const ds = dark && docked;
            if (ds !== lastDockStar) { lastDockStar = ds; document.documentElement.classList.toggle('on-dark-star', ds); }
        }

        function step(now) {
            const dt = lastT ? Math.min(64, now - lastT) : 16.7;
            lastT = now;
            const d = target - cur;
            const k = 1 - Math.exp(-dt / 95);        // ~95 ms time constant
            cur = Math.abs(d) < 0.0008 ? target : cur + d * k;
            render();
            if (cur !== target) morphRaf = requestAnimationFrame(step);
            else { morphRaf = 0; lastT = 0; }
        }
        const readTarget = () => clamp01(window.scrollY / range);
        function onScroll() {
            target = readTarget();
            if (reduceMotion) { cur = target; render(); return; }
            if (!morphRaf) morphRaf = requestAnimationFrame(step);
        }
        window.addEventListener('scroll', onScroll, { passive: true });
        window.addEventListener('resize', () => { measureScene(); measureDark(); lastE = -1; target = cur = readTarget(); render(); });
        target = cur = readTarget();
        render();

        if (!reduceMotion) initLens(glassEl);

        if (btn) {
            btn.addEventListener('click', () => {
                const open = hdr.classList.toggle('open');
                btn.setAttribute('aria-expanded', String(open));
            });
            hdr.querySelectorAll('.mnav a').forEach(a => a.addEventListener('click', () => {
                hdr.classList.remove('open');
                btn.setAttribute('aria-expanded', 'false');
            }));
        }
    }

    /* ------------------------------------------------------------------
       Mascot dock: the hero star rises 1:1 with scroll (never dips, never
       overlaps the headline) and lands in the glass pill's brand slot.
       The slot moves while the pill morphs, so the target is re-read
       every frame for a short window after any change.
    ------------------------------------------------------------------ */
    function initMascot() {
        const carrier = document.getElementById('logo-dock-carrier');
        const heroSlot = document.getElementById('logo-hero-slot');
        const navSlot = document.getElementById('brand-slot');
        if (!carrier || !navSlot) return;

        if (sessionStorage.getItem('sverkaus-intro-done')) carrier.classList.remove('animating');
        else if (heroSlot) setTimeout(() => sessionStorage.setItem('sverkaus-intro-done', 'true'), 2250);

        let base = 130, progress = 0, liveUntil = 0, raf = 0;

        function measure() {
            base = window.innerWidth <= 768 ? 90 : 130;
            carrier.style.width = base + 'px';
            carrier.style.height = base + 'px';
        }

        const ease = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
        function frame() {
            const s = navSlot.getBoundingClientRect();
            const navX = s.left + s.width / 2, navY = s.top + s.height / 2;
            const target = (s.width || 36) / base;
            let cx = navX, cy = navY, scale = target, p = 1;
            if (heroSlot) {
                // live hero-slot position (the hero is pinned during the scene)
                const h = heroSlot.getBoundingClientRect();
                const hx = h.left + h.width / 2, hy = h.top + h.height / 2;
                p = window.__svkSceneP ? window.__svkSceneP() : Math.min(1, Math.max(0, window.scrollY / 300));
                // rises first, then drifts left: a soft arc into the slot.
                // Always between its hero slot and the header, so it never
                // drops onto the headline.
                const tY = 1 - Math.pow(1 - p, 1.8);
                const tX = ease(p);
                const tS = 1 - Math.pow(1 - p, 1.6);
                cx = hx + (navX - hx) * tX;
                cy = hy + (navY - hy) * tY;
                scale = Math.pow(target, tS);
            }
            progress = p;
            const half = base / 2;
            carrier.style.transform = `translate3d(${(cx - half).toFixed(2)}px, ${(cy - half).toFixed(2)}px, 0) scale(${scale.toFixed(5)})`;
            carrier.style.opacity = '1';
        }
        window.__svkDockFrame = frame;

        function loop() {
            frame();
            if (performance.now() < liveUntil) raf = requestAnimationFrame(loop);
            else raf = 0;
        }
        function kick(ms) {
            liveUntil = Math.max(liveUntil, performance.now() + (ms || 900));
            if (!raf) raf = requestAnimationFrame(loop);
        }
        window.__svkDockKick = () => kick(900);

        measure(); frame(); kick(1200);
        window.addEventListener('resize', () => { measure(); kick(900); });
        if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { measure(); kick(900); });

        const activate = () => {
            if (!heroSlot) { const home = document.querySelector('.hdr .brand'); window.location.href = (home && home.getAttribute('href')) || '/'; return; }
            if (progress > 0.35) { window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
            carrier.classList.remove('animating'); void carrier.offsetWidth; carrier.classList.add('animating');
        };
        carrier.addEventListener('click', activate);
        carrier.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); activate(); } });
    }

    /* Block 03: workplace list switches the illustration on the stage */
    function initShowcase() {
        const wrap = document.getElementById('workplace-showcase');
        if (!wrap) return;
        const items = wrap.querySelectorAll('.showcase-item');
        const layers = wrap.querySelectorAll('.art-layer');
        const tag = document.getElementById('showcase-tag');
        items.forEach(it => it.addEventListener('click', () => {
            items.forEach(x => { const on = x === it; x.classList.toggle('active', on); x.setAttribute('aria-selected', String(on)); });
            layers.forEach(l => {
                const on = l.dataset.layer === it.dataset.art;
                l.classList.toggle('active', on);
                if (on) { const svg = l.querySelector('svg'); if (svg) svg.dispatchEvent(new Event('replay')); }
            });
            if (tag) tag.textContent = it.dataset.tag || '';
        }));
    }

    /* Original accordion API used by the partners markup */
    window.toggleVacancy = function (id) {
        const item = document.getElementById(id);
        if (!item) return;
        const open = item.classList.toggle('expanded');
        const header = item.querySelector('.vacancy-row-header');
        const txt = item.querySelector('.toggle-text');
        if (header) header.setAttribute('aria-expanded', String(open));
        if (txt) txt.textContent = open ? tr('Close') : tr('Details');
    };
    document.querySelectorAll('.vacancy-row-header').forEach(h => h.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); h.click(); }
    }));

    /* Contact form (original markup) -> /api/partner-inquiry */
    function initForm() {
        const form = document.getElementById('partner-form');
        if (!form) return;
        const intentInput = document.getElementById('partner-intent');
        const status = document.getElementById('partner-status');
        const submit = document.getElementById('partner-submit-btn');
        form.querySelectorAll('.intent-pill').forEach(p => p.addEventListener('click', () => {
            form.querySelectorAll('.intent-pill').forEach(x => { const on = x === p; x.classList.toggle('active', on); x.setAttribute('aria-pressed', String(on)); });
            if (intentInput) intentInput.value = p.dataset.intent || '';
        }));
        const set = (cls, html) => { if (status) { status.className = 'partner-status ' + cls; status.innerHTML = html; } };
        form.addEventListener('submit', async e => {
            e.preventDefault();
            const fd = new FormData(form);
            const em = String(fd.get('email') || '').trim(), m = String(fd.get('message') || '').trim();
            const n = String(fd.get('name') || '').trim() || (form.dataset.nameOptional ? em : '');
            if (!n || !em || !m) { set('error', tr('Please fill in all fields.')); return; }
            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) { set('error', tr('Please enter a valid email.')); return; }
            const intent = intentInput ? intentInput.value : '';
            const extra = Array.from(form.querySelectorAll('[data-brief]')).map(f => [f.dataset.brief, String(f.value || '').trim()]).filter(x => x[1]);
            const body = extra.length ? `Task: ${m}\n` + extra.map(([k, v]) => `${k}: ${v}`).join('\n') : m;
            const mail = `<a href="mailto:gleb@sverkaus.com?subject=${encodeURIComponent('Sverkaus: ' + n)}&body=${encodeURIComponent(body)}">${tr('email us')}</a>`;
            if (submit) submit.disabled = true;
            set('', tr('Sending…'));
            try {
                const res = await fetch('/api/partner-inquiry', {
                    method: 'POST', headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ name: n, email: em, message: intent ? `[${intent}] ${body}` : body, website: fd.get('website') || '', lang: PAGE_LANG })
                });
                if (res.ok) { form.reset(); if (intentInput) intentInput.value = intent; set('success', tr('Sent. We’ll get back to you shortly.')); }
                else set('error', tr('Couldn’t send — please') + SEP + mail + END);
            } catch { set('error', tr('Network error — please') + SEP + mail + END); }
            finally { if (submit) submit.disabled = false; }
        });
    }

    /* Specs: Edge QA gate — episodes flow in, get checked, split into lanes */
    function initQaFlow() {
        const svg = document.getElementById('qa-flow');
        if (!svg) return;
        const LANES = [
            { key: 'RELEASE', y: 70, color: ACCENT, w: 0.78 },
            { key: 'HOLD', y: 150, color: '#d97706', w: 0.1 },
            { key: 'REJECT', y: 230, color: '#94a3b8', w: 0.12 }
        ];
        const gx0 = 330, gx1 = 470, gy = 150;
        const mono = { 'font-family': 'JetBrains Mono, monospace', 'font-size': 11, 'font-weight': 800, 'letter-spacing': '0.08em' };
        el('path', { d: `M30 ${gy} L ${gx0} ${gy}`, stroke: 'rgba(15,23,42,0.12)', 'stroke-width': 2, fill: 'none', 'stroke-dasharray': '2 6', 'stroke-linecap': 'round' }, svg);
        const lanePaths = LANES.map(l => {
            const d = `M${gx1} ${gy} C ${gx1 + 90} ${gy}, ${gx1 + 80} ${l.y}, ${gx1 + 170} ${l.y} L 700 ${l.y}`;
            el('path', { d, stroke: l.color, 'stroke-opacity': 0.28, 'stroke-width': 2, fill: 'none', 'stroke-dasharray': '2 6', 'stroke-linecap': 'round' }, svg);
            const t = el('text', Object.assign({ x: 712, y: l.y + 4, fill: l.color }, mono), svg); t.textContent = l.key;
            return el('path', { d, fill: 'none', stroke: 'none' }, svg);
        });
        const inPath = el('path', { d: `M30 ${gy} L ${gx0 + 10} ${gy}`, fill: 'none', stroke: 'none' }, svg);
        el('rect', { x: gx0, y: gy - 62, width: gx1 - gx0, height: 124, rx: 22, fill: '#0f172a' }, svg);
        const lbl = el('text', Object.assign({ x: (gx0 + gx1) / 2, y: gy - 30, fill: '#93c5fd', 'text-anchor': 'middle' }, mono), svg); lbl.textContent = 'EDGE QA';
        const scan = el('rect', { x: gx0 + 16, y: gy - 12, width: 3, height: 50, rx: 1.5, fill: '#60a5fa', opacity: 0.9 }, svg);
        const ticks = ['sync', 'calib', 'view', 'reach', 'privacy'];
        const tickEls = ticks.map((_, i) => el('circle', { cx: gx0 + 30 + i * 20, cy: gy + 46, r: 3.5, fill: 'rgba(255,255,255,0.25)' }, svg));
        const layer = el('g', {}, svg);
        const inLen = inPath.getTotalLength();
        const laneLen = lanePaths.map(p => p.getTotalLength());
        const parts = [];
        let last = 0, spawnAcc = 0;
        function pick() { const r = Math.random(); return r < LANES[0].w ? 0 : (r < LANES[0].w + LANES[1].w ? 1 : 2); }
        function spawn() { parts.push({ phase: 0, t: 0, lane: pick(), c: el('circle', { r: 5.5, fill: '#0f172a' }, layer) }); }
        function tick(now) {
            const dt = Math.min(0.05, (now - (last || now)) / 1000); last = now;
            spawnAcc += dt;
            if (spawnAcc > 0.55) { spawnAcc = 0; spawn(); }
            const sx = gx0 + 16 + ((now / 1000) % 1) * (gx1 - gx0 - 34);
            scan.setAttribute('x', sx.toFixed(1));
            const lit = Math.floor((now / 260) % ticks.length);
            tickEls.forEach((t, i) => t.setAttribute('fill', i <= lit ? '#60a5fa' : 'rgba(255,255,255,0.25)'));
            for (let i = parts.length - 1; i >= 0; i--) {
                const p = parts[i];
                p.t += dt;
                let pt, op = 1;
                if (p.phase === 0) {
                    const u = Math.min(1, p.t / 1.6);
                    pt = inPath.getPointAtLength(u * inLen);
                    op = Math.min(1, u * 5);
                    if (u >= 1) { p.phase = 1; p.t = 0; p.c.setAttribute('fill', LANES[p.lane].color); }
                } else {
                    const u = Math.min(1, p.t / 1.9);
                    pt = lanePaths[p.lane].getPointAtLength(u * laneLen[p.lane]);
                    op = u > 0.85 ? (1 - u) / 0.15 : 1;
                    if (u >= 1) { p.c.remove(); parts.splice(i, 1); continue; }
                }
                p.c.setAttribute('cx', pt.x.toFixed(1)); p.c.setAttribute('cy', pt.y.toFixed(1)); p.c.setAttribute('opacity', op.toFixed(2));
            }
            raf = running ? requestAnimationFrame(tick) : 0;
        }
        let raf = 0, running = false;
        if (reduceMotion) { for (let i = 0; i < 3; i++) spawn(); return; }
        new IntersectionObserver(es => es.forEach(e => {
            if (e.isIntersecting && !running) { running = true; last = 0; raf = requestAnimationFrame(tick); }
            else if (!e.isIntersecting) running = false;
        }), { threshold: 0.1 }).observe(svg);
    }

    /* Specs: data engine loop — a pulse orbits six stages */
    function initEngine() {
        const svg = document.getElementById('engine-loop');
        if (!svg) return;
        const C = 260, R = 170;
        const names = ['Diagnose', 'Identify', 'Collect', 'Validate', 'Evaluate', 'Iterate'].map(tr);
        el('circle', { cx: C, cy: C, r: R, fill: 'none', stroke: 'rgba(15,23,42,0.1)', 'stroke-width': 2, 'stroke-dasharray': '2 7', 'stroke-linecap': 'round' }, svg);
        const arc = el('circle', { cx: C, cy: C, r: R, fill: 'none', stroke: ACCENT, 'stroke-width': 3, 'stroke-linecap': 'round', transform: `rotate(-90 ${C} ${C})`, 'stroke-dasharray': `0 ${2 * Math.PI * R}` }, svg);
        const nodes = names.map((n, i) => {
            const a = -Math.PI / 2 + i * Math.PI / 3;
            const x = C + R * Math.cos(a), y = C + R * Math.sin(a);
            const g = el('g', {}, svg);
            const dot = el('circle', { cx: x, cy: y, r: 9, fill: '#fff', stroke: INK, 'stroke-width': 2 }, g);
            const lx = C + (R + 34) * Math.cos(a), ly = C + (R + 34) * Math.sin(a) + 5;
            const t = el('text', { x: lx, y: ly, 'text-anchor': Math.abs(Math.cos(a)) < 0.2 ? 'middle' : (Math.cos(a) > 0 ? 'start' : 'end'), 'font-family': 'var(--font-display)', 'font-size': 19, 'font-weight': 900, fill: INK }, g);
            t.textContent = n;
            const num = el('text', { x: lx, y: ly - 20, 'text-anchor': t.getAttribute('text-anchor'), 'font-family': 'JetBrains Mono, monospace', 'font-size': 10, 'font-weight': 800, fill: ACCENT, 'letter-spacing': '0.1em' }, g);
            num.textContent = '0' + (i + 1);
            return { a, dot, t };
        });
        const ct = el('text', { x: C, y: C - 4, 'text-anchor': 'middle', 'font-family': 'var(--font-display)', 'font-size': 30, 'font-weight': 900, fill: INK }, svg);
        ct.textContent = tr('Data Engine');
        const cs = el('text', { x: C, y: C + 22, 'text-anchor': 'middle', 'font-family': 'JetBrains Mono, monospace', 'font-size': 10.5, 'font-weight': 800, fill: '#64748b', 'letter-spacing': '0.12em' }, svg);
        cs.textContent = tr('BATCH AFTER BATCH');
        const pulse = el('circle', { r: 6, fill: ACCENT, cx: C, cy: C - R }, svg);
        const P = 9000, circ = 2 * Math.PI * R;
        let running = false;
        function frame(now) {
            const u = (now % P) / P;
            const a = -Math.PI / 2 + u * 2 * Math.PI;
            pulse.setAttribute('cx', (C + R * Math.cos(a)).toFixed(1));
            pulse.setAttribute('cy', (C + R * Math.sin(a)).toFixed(1));
            arc.setAttribute('stroke-dasharray', `${(u * circ).toFixed(1)} ${circ.toFixed(1)}`);
            nodes.forEach((n, i) => {
                const passed = u * 6 >= i - 0.02;
                const near = Math.abs(u * 6 - i) < 0.35 || (i === 0 && u > 0.97);
                n.dot.setAttribute('fill', passed ? ACCENT : '#fff');
                n.dot.setAttribute('stroke', passed ? ACCENT : INK);
                n.dot.setAttribute('r', near ? 12 : 9);
                n.t.setAttribute('fill', near ? ACCENT : INK);
            });
            if (running) requestAnimationFrame(frame);
        }
        if (reduceMotion) { frame(P * 0.99); return; }
        new IntersectionObserver(es => es.forEach(e => {
            if (e.isIntersecting && !running) { running = true; requestAnimationFrame(frame); }
            else if (!e.isIntersecting) running = false;
        }), { threshold: 0.1 }).observe(svg);
    }

    window.__svkHand = { project, POSES, createHandRenderer, el };

    // Remember an explicit language choice so the Accept-Language redirect (vercel.json) never overrides it.
    document.addEventListener('click', (e) => {
        const a = e.target.closest && e.target.closest('a[hreflang]');
        if (!a || !a.closest('.lang-row')) return;
        document.cookie = 'svk_lang=' + a.getAttribute('hreflang') + '; path=/; max-age=31536000; SameSite=Lax';
    }, true);

    function boot() {
        initHeader();
        initMascot();
        initHero();
        initTiles();
        initShowcase();
        initQaFlow();
        initEngine();
        initForm();
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
})();
