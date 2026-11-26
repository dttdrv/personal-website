import { STRINGS } from './strings.js?v=6abe9ecbe3';
import { mountWordmark } from './wordmark.js?v=6abe9ecbe3';

document.documentElement.classList.remove('no-js');
document.documentElement.classList.add('js');

function detectLang() {
  const param = new URLSearchParams(location.search).get('lang');
  if (param === 'bg' || param === 'en') return param;
  return (navigator.language || 'en').toLowerCase().startsWith('bg') ? 'bg' : 'en';
}

const lang = detectLang();
const wordmark = mountWordmark(document.getElementById('wordmark-canvas'), () => lang);

if (lang !== 'en') {
  document.documentElement.lang = lang;
  for (const el of document.querySelectorAll('[data-i18n]')) {
    const text = STRINGS[lang]?.[el.dataset.i18n];
    if (text) el.textContent = text;
  }
  wordmark.setLang(lang);
}
