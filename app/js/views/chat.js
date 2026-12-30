/*
 * chat.js — The AI chat with Nova, the planet buddy (1.12).
 *
 * Opens as a sheet from the planet buddy (corner of every tab, or "Ask Nova"
 * on Today). The server (Chat.gs) anonymises everything before it reaches
 * the AI and counts messages (10 a day for members, 30 for the manager).
 *
 * Today's chat is saved on this device only (localStorage, key wn:chat) and
 * is cleared on the next day: the server never stores the text, so nobody
 * else can read it. Text is shown with textContent only.
 */
import * as api from '../api.js';
import { h, icon, openSheet } from '../ui.js';
import { store } from '../store.js';
import { planetSvg } from '../mascot.js';

const MAX = 500;

function todayKey() {
  const d = api.serverNow();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Today's messages on this device ([] on a new day). */
function loadChat() {
  const c = store.get('chat');
  if (!c || c.day !== todayKey()) { store.del('chat'); return []; }
  return c.msgs || [];
}
function saveChat(msgs) { store.set('chat', { day: todayKey(), msgs: msgs.slice(-40) }); }

const STARTERS = {
  member: ['What should I do next?', 'Plan my day', 'How is my week going?', 'How do I add a task?'],
  manager: ['Who might need help today?', 'What is overdue on the team?', 'Plan my morning', 'How do I set hours for one day?']
};

export function openChat(app) {
  const mgr = !!app.me?.is_manager;
  let msgs = loadChat();
  let busy = false;

  const log = h('div', { class: 'chat-log', role: 'log', 'aria-live': 'polite', 'aria-label': 'Chat with Nova' });
  const left = h('p', { class: 'small muted chat-left' }, 'Checking…');
  const input = h('textarea', { class: 'input chat-input', rows: '2', maxlength: String(MAX), placeholder: 'Ask Nova…', 'aria-label': 'Your message' });
  const sendBtn = h('button', { type: 'button', class: 'btn btn-primary chat-send', 'aria-label': 'Send' }, icon('send', 18));
  // 1.13.5: start over. Clears the chat on this device; the day's message count stays as it is.
  const newBtn = h('button', { type: 'button', class: 'btn btn-ghost btn-small chat-new', onclick: () => {
    if (busy) return;
    msgs = []; store.del('chat'); draw(); input.focus();
  } }, 'New chat');
  const starters = h('div', { class: 'chips chat-starters' }, (mgr ? STARTERS.manager : STARTERS.member).map((q) =>
    h('button', { type: 'button', class: 'chip', onclick: () => { input.value = q; send(); } }, q)));

  const bubble = (m) => h('div', { class: 'chat-msg ' + (m.from === 'me' ? 'chat-me' : 'chat-nova' + (m.error ? ' chat-error' : '')) },
    m.from === 'me' ? null : h('span', { class: 'chat-avatar', 'aria-hidden': 'true' }, planetSvg(28)),
    h('p', { class: 'chat-text' }, m.text));

  function draw() {
    const first = { from: 'nova', text: mgr
      ? 'Hi! I\'m Nova. Ask me about the team\'s day, what to look at first, or how to do something in the app.'
      : 'Hi! I\'m Nova. Ask me what to do next, how your week is going, or how to do something in the app.' };
    log.replaceChildren(bubble(first), ...msgs.map(bubble));
    starters.hidden = msgs.length > 0 || input.disabled;
    newBtn.hidden = !msgs.length;
    newBtn.disabled = busy;
    log.scrollTop = log.scrollHeight;
  }

  function setLeft(n, limit, on) {
    if (on === false) {
      left.textContent = mgr ? 'The AI chat is off. Turn it on in Settings → AI.' : 'The AI chat is off for now. Your manager can turn it on.';
      input.disabled = true; sendBtn.disabled = true; starters.hidden = true;
      return;
    }
    left.textContent = `${n} of ${limit} messages left today · This chat stays on this device and clears tomorrow.`;
    input.disabled = n <= 0; sendBtn.disabled = n <= 0;
  }
  let limit = mgr ? 30 : 10;

  async function send() {
    const text = input.value.trim();
    if (!text || busy) return;
    busy = true; sendBtn.disabled = true;
    const history = msgs.filter((m) => !m.error && !m.failed).slice(-6).map((m) => ({ from: m.from, text: m.text }));
    const mine = { from: 'me', text: text.slice(0, MAX) };
    msgs.push(mine);
    input.value = '';
    draw();
    const typing = h('div', { class: 'chat-msg chat-nova chat-typing', 'aria-label': 'Nova is typing' },
      h('span', { class: 'chat-avatar', 'aria-hidden': 'true' }, planetSvg(28)), h('span', { class: 'dots' }, h('i'), h('i'), h('i')));
    log.append(typing); log.scrollTop = log.scrollHeight;
    try {
      const r = await api.send('chat', { message: text, history });
      msgs.push({ from: 'nova', text: r.reply });
      if (r.off) setLeft(0, limit, false); else setLeft(r.left, limit, true);
    } catch (e) {
      mine.failed = true; // no answer came: shown now, but not saved or sent along with the next message
      msgs.push({ from: 'nova', text: e.message, error: true });
    }
    saveChat(msgs.filter((m) => !m.error && !m.failed));
    busy = false;
    if (!input.disabled) sendBtn.disabled = false;
    draw();
    input.focus();
  }

  sendBtn.addEventListener('click', send);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } });

  draw();
  const sheet = openSheet({
    title: 'Ask Nova',
    body: [newBtn, log, starters, h('div', { class: 'chat-row' }, input, sendBtn), left,
      h('p', { class: 'small muted' }, 'Names are hidden before anything is sent to the AI. Nova can\'t change anything in the app; it tells you where to tap.')],
    actions: [{ label: 'Close' }]
  });
  input.focus();

  api.read('chatStatus', {}).then((st) => { limit = st.limit; setLeft(st.left, st.limit, st.on); })
    .catch(() => { left.textContent = 'You\'re offline. Chat needs a connection.'; });
  return sheet;
}
