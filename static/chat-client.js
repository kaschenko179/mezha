// GitHub Pages: search the public catalogue in the browser, without posting messages.
const chatClient = (() => {
  const cache = new Map();

  async function catalogue(language) {
    if (!cache.has(language)) {
      const response = await fetch('data/' + language + '.json');
      if (!response.ok) throw new Error('failure');
      cache.set(language, await response.json());
    }
    return cache.get(language);
  }

  function normalize(text) {
    return (text.toLowerCase().replace(/ß/g, 'ss').match(/[\p{L}\p{N}_]+/gu) || []).join(' ');
  }

  function lookup(data, text) {
    const query = normalize(text);
    const button = data.questions.find(item => normalize(item.label || item.question) === query);
    const exact = data.entries.find(item =>
      item.question === button?.question || normalize(item.question) === query);
    if (exact) return { item: exact, exact: true };

    const stems = new Set(query.split(' ').filter(word => word.length >= 3).map(word =>
      word.slice(0, data.long.some(prefix => word.startsWith(prefix)) ? 6 : 5)));
    let best = null;
    let highest = 0;
    for (const item of data.entries) {
      let score = 0;
      for (const stem of stems) {
        if (item.keywords.includes(stem)) score += data.broad.includes(stem) ? 1 : 4;
        else if (item.terms.includes(stem)) score += 3;
      }
      if (score > highest) {
        highest = score;
        best = item;
      }
    }
    return { item: best, exact: false };
  }

  return {
    async questions(language) {
      return (await catalogue(language)).questions;
    },

    async answer(messages, language, signal, onToken, sources) {
      const data = await catalogue(language);
      if (signal.aborted) throw new DOMException('Cancelled', 'AbortError');
      const { item, exact } = lookup(data, messages[messages.length - 1].content);
      if (!item) {
        onToken(data.unknown);
        sources.push('https://dpsu.gov.ua/uk/peretinannya-kordonu');
        return;
      }
      const heading = exact ? '' : locale.text.related + ' ' + item.question + '\n\n';
      onToken(heading + item.answer);
      sources.push(item.source);
    },
  };
})();
