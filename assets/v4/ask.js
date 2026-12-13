/* Sverkaus — ask-an-AI buttons and slogan highlight.
   Prompts live in the markup (data-prompt-buyer / data-prompt-site, or data-prompt-one)
   so localized pages carry their own language. */
(function () {
    'use strict';
    const URLS = {
        chatgpt: q => 'https://chatgpt.com/?hints=search&q=' + encodeURIComponent(q),
        claude: q => 'https://claude.ai/new?q=' + encodeURIComponent(q),
        perplexity: q => 'https://www.perplexity.ai/search?q=' + encodeURIComponent(q),
        gemini: () => 'https://gemini.google.com/app'
    };

    function initAsk() {
        const box = document.getElementById('ask');
        if (!box) return;
        const seg = box.querySelector('.aud-seg');
        const toast = box.querySelector('.ask-toast');
        const copied = box.dataset.copied || 'Prompt copied — paste it into Gemini.';
        let aud = seg ? 'buyer' : 'one';
        // Localized pages carry prompts in their own language. On the English page, a visitor whose
        // browser speaks another language (one the site has no page for, or who picked EN) gets a
        // line asking the assistant to answer in that language.
        const replyIn = (() => {
            const page = (document.documentElement.lang || 'en').toLowerCase().split('-')[0];
            const tag = ((navigator.languages && navigator.languages[0]) || navigator.language || '').replace('_', '-');
            const base = tag.toLowerCase().split('-')[0];
            if (page !== 'en' || !base || base === 'en') return '';
            let name = '';
            try { name = new Intl.DisplayNames(['en'], { type: 'language' }).of(base) || ''; } catch (e) { /* old browser */ }
            if (base === 'zh') name = /-(tw|hk|mo|hant)\b/i.test(tag) ? 'Traditional Chinese' : 'Simplified Chinese';
            return name && name.toLowerCase() !== base ? ` Answer in ${name}.` : ` Answer in the language with code "${tag}".`;
        })();
        const prompt = () => (box.dataset['prompt' + aud.charAt(0).toUpperCase() + aud.slice(1)] || box.dataset.promptOne || box.dataset.promptBuyer || '') + replyIn;
        const apply = () => box.querySelectorAll('.ask-btn').forEach(a => { if (URLS[a.dataset.ai]) a.href = URLS[a.dataset.ai](prompt()); });
        const thumb = seg && seg.querySelector('.seg-thumb');
        const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        let anim = null;
        if (thumb && !still && thumb.animate) seg.classList.add('js-seg');
        // Liquid slide: the pill stretches as it travels, then settles with a soft bounce.
        const glide = to => {
            if (!seg.classList.contains('js-seg')) return;
            const from = new DOMMatrix(getComputedStyle(thumb).transform).m41;
            if (anim) anim.cancel();
            const end = to === 'site' ? thumb.offsetWidth : 0;
            const d = end - from;
            if (Math.abs(d) < 1) return;
            const k = Math.sign(d);
            const t = (x, sx, sy) => `translateX(${x}px) scale(${sx}, ${sy})`;
            anim = thumb.animate([
                { transform: t(from, 1, 1) },
                { transform: t(from + d * 0.5, 1.07, 1), offset: 0.45 },
                { transform: t(end, 1, 1) }
            ], { duration: 540, easing: 'cubic-bezier(.32,.72,0,1)' });
            anim.onfinish = () => { anim = null; };
        };
        box.querySelectorAll('.seg').forEach(b => b.addEventListener('click', () => {
            if (b.dataset.aud === aud) return;
            aud = b.dataset.aud;
            glide(aud);
            seg.dataset.aud = aud;
            box.querySelectorAll('.seg').forEach(x => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-pressed', String(on)); });
            apply();
        }));
        // Gemini has no prompt parameter: copy the prompt, hold for a second with a
        // "copied" state so it is seen, then open Gemini.
        const gem = box.querySelector('.ask-btn[data-ai="gemini"]');
        const copiedBtn = box.dataset.copiedBtn || 'Copied';
        const copyText = text => {
            try {
                if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text).catch(() => legacyCopy(text));
            } catch (e) { /* fall through */ }
            legacyCopy(text);
        };
        const legacyCopy = text => {
            try {
                const ta = document.createElement('textarea');
                ta.value = text; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;top:-1000px;opacity:0';
                document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove();
            } catch (e) { /* clipboard unavailable */ }
        };
        if (gem) gem.addEventListener('click', e => {
            e.preventDefault();
            if (gem.classList.contains('is-copied')) return;
            const url = gem.href;
            copyText(prompt());
            const label = gem.querySelector('span');
            const old = label ? label.textContent : '';
            if (label) label.textContent = copiedBtn;
            gem.classList.add('is-copied');
            if (toast) { toast.textContent = copied; toast.classList.add('show'); }
            setTimeout(() => {
                const w = window.open(url, '_blank');
                if (w) { try { w.opener = null; } catch (err) { /* cross-origin */ } }
                else window.location.href = url;
                setTimeout(() => {
                    gem.classList.remove('is-copied');
                    if (label) label.textContent = old;
                    if (toast) toast.classList.remove('show');
                }, 1200);
            }, 1000);
        });
        apply();
    }

    function initLines() {
        const lines = document.querySelectorAll('.mn-lines li');
        if (!lines.length || !('IntersectionObserver' in window)) return;
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        document.documentElement.classList.add('js-mn');
        const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('lit'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -25% 0px', threshold: 0.5 });
        // lines already above the reading line (e.g. after a jump to an anchor) start lit
        const edge = window.innerHeight * 0.75;
        lines.forEach(l => { if (l.getBoundingClientRect().top < edge) l.classList.add('lit'); else io.observe(l); });
    }

    // End-to-end loop: steps light up 1 -> 4 as the section scrolls into view
    function initLoop() {
        const loop = document.querySelector('.loop');
        if (!loop) return;
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        const steps = Array.from(loop.querySelectorAll('.loop-step'));
        const back = loop.querySelector('.loop-back');
        const badges = steps.map(s => s.querySelector('.loop-n'));
        if (steps.length !== 4 || badges.some(b => !b)) return;
        let pos = [], vertical = false, ticking = false, near = true, lastN = -1;
        const measure = () => {
            const r = loop.getBoundingClientRect();
            const c = badges.map(b => { const q = b.getBoundingClientRect(); return { x: q.left + q.width / 2 - r.left, y: q.top + q.height / 2 - r.top }; });
            vertical = Math.abs(c[3].y - c[0].y) > Math.abs(c[3].x - c[0].x);
            pos = c.map(p => vertical ? p.y : p.x);
            loop.style.setProperty('--a', pos[0] + 'px');
            loop.style.setProperty('--len', (pos[3] - pos[0]) + 'px');
            lastN = -1;
            update();
        };
        const update = () => {
            ticking = false;
            const r = loop.getBoundingClientRect();
            const line = window.innerHeight * 0.75 - r.top;
            let n = 0;
            steps.forEach((s, i) => { if (line >= (vertical ? pos[i] : 22 + i * 110)) n = i + 1; });
            if (n === lastN) return;            // nothing changed: no style writes this frame
            lastN = n;
            steps.forEach((s, i) => s.classList.toggle('on', i < n));
            steps.forEach((s, i) => s.classList.toggle('cur', i === n - 1));
            if (back) back.classList.toggle('on', n >= 3);
            const fill = n <= 1 ? 0 : (pos[n - 1] - pos[0]) / (pos[3] - pos[0]);
            loop.style.setProperty('--fill', fill.toFixed(3));
        };
        loop.classList.add('js-loop');
        loop.style.setProperty('--fill', '0');
        measure();
        // only track scroll while the section is near the viewport
        if ('IntersectionObserver' in window) new IntersectionObserver(es => { near = es[0].isIntersecting; if (near) update(); }, { rootMargin: '200px 0px' }).observe(loop);
        window.addEventListener('scroll', () => { if (near && !ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
        window.addEventListener('resize', measure);
        if (document.fonts && document.fonts.ready) document.fonts.ready.then(measure);
    }

    function boot() { initAsk(); initLines(); initLoop(); }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
})();
