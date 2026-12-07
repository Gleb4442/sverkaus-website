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
        box.querySelectorAll('.seg').forEach(b => b.addEventListener('click', () => {
            aud = b.dataset.aud;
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

    function boot() { initAsk(); initLines(); }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
})();
