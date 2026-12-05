// Chat between the players of one room: a button, a panel with a few ready-made lines and a box to type in.
// The same file serves every game on the site. It knows nothing of the network: the game hands it a `send`
// function and calls `got` for each line that arrives; the host of a room passes every line on to everybody.
// It brings its own styles so a game only has to import it.
const CSS = `
.chat-btn, .chat-peek, .chat-panel { position: fixed; z-index: 40; font: 15px/1.35 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: #fff; box-sizing: border-box; }
.chat-btn[hidden], .chat-peek[hidden], .chat-panel[hidden], .chat-btn b[hidden] { display: none !important; }
.chat-btn { width: 44px; height: 44px; min-height: 0; padding: 0; border-radius: 50%; background: rgba(18, 18, 30, .86); border: 2px solid rgba(255, 255, 255, .28); cursor: pointer; touch-action: manipulation; display: flex; align-items: center; justify-content: center; }
.chat-btn svg { width: 22px; height: 22px; fill: none; stroke: #fff; stroke-width: 2.2; stroke-linejoin: round; stroke-linecap: round; }
.chat-btn b { position: absolute; top: -5px; right: -5px; min-width: 19px; height: 19px; padding: 0 5px; border-radius: 10px; background: #ff5d5d; font-size: 12px; line-height: 19px; text-align: center; }
.chat-peek { max-width: min(70vw, 300px); padding: 7px 12px; border-radius: 14px; background: rgba(18, 18, 30, .9); border: 1px solid rgba(255, 255, 255, .2); font-size: 14px; pointer-events: none; overflow: hidden; text-overflow: ellipsis; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow-wrap: anywhere; }
.chat-panel { left: 50%; transform: translateX(-50%); bottom: 0; width: min(460px, 100%); max-height: min(62vh, 430px); display: flex; flex-direction: column; gap: 8px; padding: 10px 12px max(10px, env(safe-area-inset-bottom)); border-radius: 18px 18px 0 0; background: rgba(18, 18, 30, .95); border: 1px solid rgba(255, 255, 255, .18); border-bottom: 0; box-shadow: 0 -10px 40px rgba(0, 0, 0, .45); -webkit-user-select: text; user-select: text; }
.chat-head { display: flex; align-items: center; justify-content: space-between; font-weight: 800; }
.chat-head button { width: 34px; height: 34px; min-height: 0; padding: 0; border-radius: 50%; border: 0; background: rgba(255, 255, 255, .12); color: #fff; font-size: 18px; line-height: 1; cursor: pointer; }
.chat-log { flex: 1; min-height: 70px; overflow-y: auto; -webkit-overflow-scrolling: touch; display: flex; flex-direction: column; gap: 4px; overflow-wrap: anywhere; }
.chat-log p { margin: 0; }
.chat-log p.none { color: rgba(255, 255, 255, .55); font-size: 14px; }
.chat-log b, .chat-peek b { font-weight: 800; margin-right: 6px; }
.chat-quick { display: flex; gap: 6px; overflow-x: auto; scrollbar-width: none; flex: none; }
.chat-quick button { flex: none; min-height: 34px; padding: 4px 12px; border-radius: 17px; border: 1px solid rgba(255, 255, 255, .22); background: rgba(255, 255, 255, .1); color: #fff; font: inherit; font-size: 14px; font-weight: 600; cursor: pointer; touch-action: manipulation; }
.chat-form { display: flex; gap: 8px; flex: none; }
.chat-form input { flex: 1; min-width: 0; min-height: 42px; padding: 6px 12px; border-radius: 12px; border: 1px solid rgba(255, 255, 255, .25); background: rgba(0, 0, 0, .35); color: #fff; font: inherit; font-size: 16px; -webkit-user-select: text; user-select: text; }
.chat-form button { min-height: 42px; padding: 6px 16px; border-radius: 12px; border: 0; background: #ffd166; color: #16121f; font: inherit; font-weight: 800; cursor: pointer; }
`;
const PHRASES = ['Nice!', 'Oops', 'Wait for me', 'Go go go', 'Help!', 'Thanks', 'Good game', 'Again?'];
export const MAX = 140;
// What may be shown of a line: plain text of a sensible length. Everything is put on the page as text, never as markup.
export const clean = (s, n = MAX) => (typeof s === 'string' ? s : '').replace(/[\u0000-\u001f\u007f\u2028\u2029]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const colour = c => typeof c === 'string' && /^#[0-9a-f]{3,8}$/i.test(c) ? c : '#ffd166';

// send(text): hand a line to the room. active(): is there a room to talk in? place: where the button sits (CSS).
// A press that works with another finger already on the screen: phones send no "click" then, so a button is
// fired by its own finger going down and coming up on it, and the click that may follow is ignored.
function press(e, fn) {
  let id = null, x = 0, y = 0, at = -1e9;
  e.addEventListener('pointerdown', ev => { id = ev.pointerId; x = ev.clientX; y = ev.clientY; });
  e.addEventListener('pointerup', ev => { if (ev.pointerId !== id) return; id = null; if (ev.pointerType !== 'mouse' && Math.hypot(ev.clientX - x, ev.clientY - y) < 14 && !e.disabled) { at = performance.now(); fn(ev); } });
  e.addEventListener('pointercancel', () => { id = null; });
  e.addEventListener('click', ev => { if (performance.now() - at > 700) fn(ev); });
}
export function makeChat({ send, active, place = { top: 'calc(max(10px, env(safe-area-inset-top)) + 54px)', right: 'max(12px, env(safe-area-inset-right))' }, phrases = PHRASES }) {
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
  document.head.append(Object.assign(el('style'), { textContent: CSS }));
  const btn = el('button', 'chat-btn'), badge = el('b'), peek = el('div', 'chat-peek'), panel = el('div', 'chat-panel');
  const head = el('div', 'chat-head', 'Chat'), x = el('button', '', '×'), log = el('div', 'chat-log'), quick = el('div', 'chat-quick'), form = el('form', 'chat-form'), box = el('input'), go = el('button', '', 'Send');
  btn.type = 'button'; btn.setAttribute('aria-label', 'Chat'); x.type = 'button'; x.setAttribute('aria-label', 'Close chat');
  btn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v11H10l-5 4v-4H4z"/></svg>';
  Object.assign(box, { maxLength: MAX, placeholder: 'Say something', autocomplete: 'off', enterKeyHint: 'send' }); box.setAttribute('aria-label', 'Message');
  Object.assign(btn.style, place);
  // The preview of a new line sits beside the button, on whichever side has the room.
  Object.assign(peek.style, { top: place.top, bottom: place.bottom }, place.left ? { left: `calc(${place.left} + 52px)` } : { right: `calc(${place.right} + 52px)` });
  btn.append(badge); head.append(x); form.append(box, go); panel.append(head, log, quick, form);
  for (const e of [btn, peek, panel]) { e.hidden = true; document.body.append(e); }
  badge.hidden = true;
  for (const p of phrases) { const b = el('button', '', p); b.type = 'button'; b.onclick = () => say(p); quick.append(b); }

  let open = false, unread = 0, shown = false, hide = 0;
  const empty = () => { log.textContent = ''; log.append(el('p', 'none', 'Nobody has said anything yet.')); };
  const mark = () => { badge.hidden = !unread; badge.textContent = unread > 9 ? '9+' : unread; };
  function setOpen(on) {
    open = on && shown; panel.hidden = !open;
    if (open) { unread = 0; mark(); peek.hidden = true; log.scrollTop = log.scrollHeight; } else box.blur();
  }
  function say(text) { text = clean(text); if (text && shown) send(text); }
  function line(name, c, text) { const p = el('p'), b = el('b', '', name); b.style.color = c; p.append(b, text); return p; }
  // A line has arrived: { name, c: its colour, text }.
  function got(m) {
    const text = m && clean(m.text), name = m && (clean(m.name, 12) || 'Player');
    if (!text || !shown) return;
    if (log.firstChild && log.firstChild.className === 'none') log.textContent = '';
    log.append(line(name, colour(m.c), text));
    while (log.childElementCount > 60) log.firstChild.remove();
    if (open) { log.scrollTop = log.scrollHeight; return; }
    unread++; mark();
    peek.textContent = ''; peek.append(...line(name, colour(m.c), text).childNodes); peek.hidden = false;
    clearTimeout(hide); hide = setTimeout(() => { peek.hidden = true; }, 4500);
  }
  press(btn, () => setOpen(!open));
  press(x, () => setOpen(false));
  form.onsubmit = e => { e.preventDefault(); say(box.value); box.value = ''; };
  // Typing must not reach the game's own keys.
  for (const t of ['keydown', 'keyup', 'keypress']) box.addEventListener(t, e => { e.stopPropagation(); if (t === 'keydown' && e.key === 'Escape') setOpen(false); });
  // The button is there whenever there is a room, in the lobby and during play, and gone (with what was said) when there is none.
  function sync() {
    const on = !!active();
    if (on === shown) return;
    shown = on; btn.hidden = !on;
    if (on) empty(); else { setOpen(false); peek.hidden = true; unread = 0; mark(); log.textContent = ''; }
  }
  setInterval(sync, 300); sync();
  return { got, sync, close: () => setOpen(false) };
}

// For the host of a room: is this player sending lines faster than anyone types?
export function tooSoon(who, now = Date.now()) { if (now - (who.said || 0) < 350) return true; who.said = now; return false; }
