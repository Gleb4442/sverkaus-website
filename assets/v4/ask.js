/* Sverkaus — ask-an-AI buttons and slogan highlight */
(function () {
    'use strict';
    const SRC = 'https://sverkaus.com/llms-full.txt';
    const PROMPTS = {
        buyer: 'I build robots. Read ' + SRC + ' and tell me what Sverkaus does for robotics teams: what training data they capture in real workplaces, how it differs from typical head-camera video datasets, which sensors and export formats they support, how quality and data rights are handled, and how a pilot starts. Be concrete.',
        site: 'I run a factory or warehouse. Read ' + SRC + ' and tell me what Sverkaus offers sites like mine: how we can earn from agreed data capture during normal shifts, how privacy, staff consent and trade secrets are protected, and the optional path to automation (process review, economics, partner matching, pilot prep). Be concrete.'
    };
    // localized pages may override prompts and UI strings
    const L = window.SVK_ASK || {};
    Object.assign(PROMPTS, L.prompts || {});
    const COPIED = L.copied || 'Prompt copied — paste it into Gemini.';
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
        const toast = document.getElementById('ask-toast');
        let aud = 'buyer';
        const apply = () => box.querySelectorAll('.ask-btn').forEach(a => { a.href = URLS[a.dataset.ai](PROMPTS[aud]); });
        box.querySelectorAll('.seg').forEach(b => b.addEventListener('click', () => {
            aud = b.dataset.aud;
            seg.dataset.aud = aud;
            box.querySelectorAll('.seg').forEach(x => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-pressed', String(on)); });
            apply();
        }));
        // Gemini has no prompt parameter: copy the prompt, then open Gemini
        const gem = box.querySelector('.ask-btn[data-ai="gemini"]');
        if (gem) gem.addEventListener('click', () => {
            const text = PROMPTS[aud];
            const done = () => { if (toast) { toast.textContent = COPIED; toast.classList.add('show'); setTimeout(() => toast.classList.remove('show'), 4000); } };
            if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, () => {});
        });
        apply();
    }

    function initLines() {
        const lines = document.querySelectorAll('.mn-lines li');
        if (!lines.length || !('IntersectionObserver' in window)) return;
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        document.documentElement.classList.add('js-mn');
        const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) e.target.classList.add('lit'); }), { rootMargin: '0px 0px -30% 0px', threshold: 0.6 });
        lines.forEach(l => io.observe(l));
    }

    function boot() { initAsk(); initLines(); }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
})();
