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
        const prompt = () => box.dataset['prompt' + aud.charAt(0).toUpperCase() + aud.slice(1)] || box.dataset.promptOne || box.dataset.promptBuyer || '';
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
                { transform: t(from, 1, 1), easing: 'cubic-bezier(.45,0,.55,1)' },
                { transform: t(from + d * 0.5, 1.22, 0.86), offset: 0.42, easing: 'cubic-bezier(.2,.8,.3,1)' },
                { transform: t(end + k * 3, 0.96, 1.04), offset: 0.74, easing: 'cubic-bezier(.4,0,.3,1)' },
                { transform: t(end, 1, 1) }
            ], { duration: 760 });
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
        // Gemini has no prompt parameter: copy the prompt, then open Gemini
        const gem = box.querySelector('.ask-btn[data-ai="gemini"]');
        if (gem) gem.addEventListener('click', () => {
            const done = () => {
                if (!toast) return;
                toast.textContent = copied;
                toast.classList.add('show');
                setTimeout(() => toast.classList.remove('show'), 4000);
            };
            try {
                if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(prompt()).then(done, () => {});
            } catch (e) { /* clipboard unavailable */ }
        });
        apply();
    }

    function initLines() {
        const lines = document.querySelectorAll('.mn-lines li');
        if (!lines.length || !('IntersectionObserver' in window)) return;
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        document.documentElement.classList.add('js-mn');
        const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('lit'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -25% 0px', threshold: 0.5 });
        lines.forEach(l => io.observe(l));
    }

    // Footer language picker: close on outside click or Escape
    function initLangPick() {
        const pick = document.querySelector('.lang-pick');
        if (!pick) return;
        document.addEventListener('click', e => { if (pick.open && !pick.contains(e.target)) pick.open = false; });
        document.addEventListener('keydown', e => {
            if (e.key === 'Escape' && pick.open) { pick.open = false; pick.querySelector('summary').focus(); }
        });
    }

    function boot() { initAsk(); initLines(); initLangPick(); }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
})();
