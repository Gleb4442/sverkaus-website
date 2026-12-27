(() => {
  const button = document.querySelector('nav button');
  const key = 'sverkaus-one-lang';
  const requested = new URLSearchParams(location.search).get('lang');
  let saved;
  try { saved = localStorage.getItem(key); } catch { /* Storage is optional. */ }
  const initial = [requested, saved].find(lang => ['ru', 'en'].includes(lang));
  const title = document.title;
  const labels = [...document.querySelectorAll('[data-ru]')].map(node => [node, node.textContent]);

  function setLanguage(lang) {
    const russian = lang === 'ru';
    document.documentElement.lang = lang;
    document.title = russian ? 'One — Очистка диска и очередь задач ИИ-агентов для macOS | Sverkaus' : title;
    for (const [node, english] of labels) node.textContent = russian ? node.dataset.ru : english;
    button.lang = russian ? 'en' : 'ru';
    button.textContent = button.lang.toUpperCase();
    button.setAttribute('aria-label', russian ? 'EN — English' : 'RU — Русский');
    try { localStorage.setItem(key, lang); } catch { /* Private browsing. */ }
  }

  setLanguage(initial || (navigator.language.startsWith('ru') ? 'ru' : 'en'));
  button.hidden = false;
  button.addEventListener('click', () => setLanguage(button.lang));
})();
