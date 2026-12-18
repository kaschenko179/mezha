// HTML arrives in the preferred HTTP language. Reconcile with the device's ordered
// preferences and a deliberate choice, including when returning from the back cache.
const locale = (() => {
  const languages = JSON.parse(document.querySelector('#languages').textContent);
  const picker = document.querySelector('#language');
  const badge = document.querySelector('#language-code');
  const supported = code => Object.prototype.hasOwnProperty.call(languages, code);
  const auto = new Option('', '');
  picker.add(auto);
  for (const [code, strings] of Object.entries(languages)) {
    const option = new Option(strings.name, code);
    option.lang = code;
    picker.add(option);
  }

  function browserLanguage() {
    const tags = [...(navigator.languages || []), navigator.language];
    return tags.map(tag => (tag || '').toLowerCase().split(/[-_]/)[0]).find(supported)
      || (tags.some(Boolean) ? 'uk' : document.documentElement.lang);
  }

  function preference() {
    try {
      const code = document.cookie.split('; ').find(value => value.startsWith('mezha_lang='))?.split('=')[1];
      return supported(code) ? code : '';
    } catch {
      return '';
    }
  }

  function apply(choice) {
    const code = choice || browserLanguage();
    const strings = languages[code];
    picker.value = choice;
    auto.textContent = strings.auto + ' (' + languages[browserLanguage()].name + ')';
    badge.textContent = code;
    if (document.documentElement.lang === code) return;
    document.documentElement.lang = code;
    for (const element of document.querySelectorAll('[data-text]')) {
      element.textContent = strings[element.dataset.text];
    }
    for (const [key, attribute] of Object.entries({
      label: 'aria-label', title: 'title', placeholder: 'placeholder', meta: 'content',
    })) {
      for (const element of document.querySelectorAll('[data-' + key + ']')) {
        element.setAttribute(attribute, strings[element.dataset[key]]);
      }
    }
    window.dispatchEvent(new Event('mezha:language'));
  }

  picker.addEventListener('change', () => {
    const choice = picker.value;
    try {
      const path = new URL('.', document.baseURI).pathname;
      document.cookie = 'mezha_lang=' + choice + '; Path=' + path + '; SameSite=Lax; Max-Age=' + (choice ? 31536000 : 0);
    } catch {
      // Blocked cookies must not prevent switching languages on the current page.
    }
    apply(choice);
  });
  window.addEventListener('languagechange', () => apply(picker.value));
  window.addEventListener('pageshow', event => { if (event.persisted) apply(preference()); });
  apply(preference());
  return {
    get code() { return document.documentElement.lang; },
    get text() { return languages[this.code]; },
    picker,
  };
})();
