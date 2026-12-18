const shell = document.querySelector('.site-shell');
const messageList = document.querySelector('#message-list');
const welcome = document.querySelector('.welcome');
const form = document.querySelector('#chat-form');
const input = document.querySelector('#message-input');
const sendButton = document.querySelector('#send-button');
const characterCount = document.querySelector('#character-count');
const resetDialog = document.querySelector('#reset-dialog');
let messages = [];
let activeRequest = null;
let followAnswer = true;

function updateViewport() {
  // Safari may pan the visual viewport instead of resizing the page for the keyboard.
  const viewport = window.visualViewport;
  if (viewport && viewport.scale === 1) {
    shell.style.setProperty('--viewport-height', viewport.height + 'px');
    shell.style.setProperty('--viewport-top', viewport.offsetTop + 'px');
  }
}

window.visualViewport?.addEventListener('resize', updateViewport);
window.visualViewport?.addEventListener('scroll', updateViewport);
updateViewport();

function scrollToLatest() {
  if (followAnswer && welcome.nextElementSibling) messageList.scrollTop = messageList.scrollHeight;
}

// A rotation can reflow long answers before the resize callback runs.
let listWidth = 0;
let listHeight = 0;
messageList.addEventListener('scroll', () => {
  if (listWidth !== messageList.clientWidth || listHeight !== messageList.clientHeight) return;
  followAnswer = messageList.scrollHeight - messageList.scrollTop - messageList.clientHeight < 48;
}, { passive: true });
new ResizeObserver(() => {
  listWidth = messageList.clientWidth;
  listHeight = messageList.clientHeight;
  scrollToLatest();
}).observe(messageList);

document.querySelector('#new-chat').onclick = () => {
  resetDialog.returnValue = '';
  resetDialog.showModal();
};
resetDialog.addEventListener('close', () => {
  if (resetDialog.returnValue !== 'reset') return;
  messages = [];
  messageList.replaceChildren(welcome);
  messageList.scrollTop = 0;
  input.value = '';
  updateInput();
  input.focus();
});

async function loadQuestions() {
  const list = document.querySelector('#question-list');
  const language = locale.code;
  list.replaceChildren();
  list.hidden = true;
  try {
    const items = await chatClient.questions(language);
    if (language !== locale.code) return;
    list.replaceChildren();
    for (const item of items) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = item.label || item.question;
      button.addEventListener('click', () => sendMessage(item.question));
      list.append(button);
    }
    list.hidden = !list.childElementCount;
  } catch {
    // The chat remains usable without suggested questions.
    if (language === locale.code) list.hidden = true;
  }
}

function updateInput() {
  input.style.height = 'auto';
  input.style.height = input.scrollHeight + 'px';
  characterCount.hidden = input.value.length < 2250;
  characterCount.textContent = input.value.length + '/2500';
  sendButton.disabled = !activeRequest && !input.value.trim();
}

function setSending(controller) {
  activeRequest = controller;
  const busy = Boolean(controller);
  input.disabled = busy;
  locale.picker.disabled = busy;
  document.querySelector('#new-chat').disabled = busy;
  sendButton.classList.toggle('busy', busy);
  sendButton.setAttribute('aria-label', busy ? locale.text.stop : locale.text.send);
  messageList.setAttribute('aria-busy', String(busy));
  updateInput();
}

function appendMessage(role, content) {
  const row = document.createElement('div');
  row.className = 'message-row from-' + role;
  const paragraph = document.createElement('p');
  paragraph.dir = 'auto';
  if (role === 'assistant') paragraph.lang = locale.code;
  if (role === 'assistant') {
    const avatar = document.createElement('span');
    avatar.className = 'message-avatar';
    row.append(avatar);
    paragraph.className = 'typing';
    paragraph.setAttribute('aria-label', locale.text.typing);
    paragraph.append(document.createElement('i'), document.createElement('i'), document.createElement('i'));
  } else {
    paragraph.textContent = content;
  }
  row.append(paragraph);
  messageList.append(row);
  return paragraph;
}

function showError(key, question) {
  const error = document.createElement('div');
  error.className = 'chat-error';
  error.setAttribute('role', 'alert');
  const text = document.createElement('p');
  text.dataset.text = key;
  text.textContent = locale.text[key];
  const retry = document.createElement('button');
  retry.dataset.text = 'retry';
  retry.textContent = locale.text.retry;
  retry.onclick = () => sendMessage(question);
  error.append(text, retry);
  messageList.append(error);
  followAnswer = true;
  scrollToLatest();
}

async function sendMessage(question) {
  const draft = input.value;
  const content = (question ?? draft).trim();
  if (!content || activeRequest) return;
  const controller = new AbortController();
  if (!question) input.value = '';
  setSending(controller);
  messageList.querySelector('.chat-error')?.remove();
  const user = appendMessage('user', content);
  const reply = appendMessage('assistant');
  followAnswer = true;
  scrollToLatest();

  const pending = [...messages.slice(-10), { role: 'user', content }];
  const sources = [];
  let answer = '';
  let frame;
  function paint() {
    frame = null;
    reply.classList.remove('typing');
    reply.removeAttribute('aria-label');
    reply.textContent = answer;
    scrollToLatest();
  }

  try {
    await chatClient.answer(pending, locale.code, controller.signal, (token) => {
      answer += token;
      if (!frame) frame = requestAnimationFrame(paint);
    }, sources);
    if (!answer.trim()) throw new Error('incomplete');
    cancelAnimationFrame(frame);
    paint();
    sources.forEach((url, index) => {
      const link = document.createElement('a');
      link.href = url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.className = 'source-link';
      const label = document.createElement('span');
      label.dataset.text = 'source';
      label.textContent = locale.text.source;
      link.append(label, sources.length === 1 ? ' ↗' : ' · ' + (index + 1) + ' ↗');
      reply.append(link);
    });
    scrollToLatest();
    messages = [...pending, { role: 'assistant', content: Array.from(answer.trim()).slice(0, 2500).join('') }];
  } catch (error) {
    cancelAnimationFrame(frame);
    user.parentElement.remove();
    reply.parentElement.remove();
    input.value = draft || content;
    if (!controller.signal.aborted) {
      const key = error instanceof TypeError ? 'network'
        : error instanceof SyntaxError || error.message === 'incomplete' ? 'incomplete' : 'failure';
      showError(key, draft ? question : undefined);
    }
  } finally {
    setSending(null);
  }
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  if (activeRequest) activeRequest.abort();
  else void sendMessage();
});
input.addEventListener('input', updateInput);
input.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    void sendMessage();
  }
});
window.addEventListener('resize', updateInput);

window.addEventListener('mezha:language', () => {
  void loadQuestions();
  updateInput();
});
void loadQuestions();
