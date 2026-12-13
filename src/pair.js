'use strict';
// Family pairing with no database.
// 1. The elder's app asks for a one-time code (nonce) and shows https://t.me/<bot>?start=<nonce> as a QR code and a link.
// 2. A family member opens it and presses Start; Telegram delivers "/start <nonce>" to the bot.
// 3. The elder's app polls /api/pair/check. The server reads the bot's recent messages (getUpdates), finds the code,
//    and returns a signed token holding that family member's chat id. The elder's phone keeps the token;
//    alerts carry it, and the server checks the signature before sending. Nothing is stored on the server.
const crypto = require('crypto');
const { clean } = require('./llm');

const b64u = (buf) => Buffer.from(buf).toString('base64url');

function createPairing(cfg, fetchFn = fetch, now = Date.now) {
  // The signing secret: PAIR_SECRET if set, otherwise derived from the bot token (rotating the token unpairs everyone).
  const secret = cfg.pairSecret || (cfg.token ? crypto.createHmac('sha256', cfg.token).update('pehle-poocho-pairing').digest() : null);
  const enabled = () => Boolean(cfg.token && secret);
  const api = (method) => `https://api.telegram.org/bot${cfg.token}/${method}`;

  function sign(payload) {
    const body = b64u(JSON.stringify(payload));
    const mac = b64u(crypto.createHmac('sha256', secret).update(body).digest()).slice(0, 32);
    return `${body}.${mac}`;
  }
  // Returns { chatId, name } for a genuine token, otherwise null.
  function verify(token) {
    if (!enabled() || typeof token !== 'string' || token.length > 400) return null;
    const [body, mac] = token.split('.');
    if (!body || !mac) return null;
    const want = b64u(crypto.createHmac('sha256', secret).update(body).digest()).slice(0, 32);
    if (mac.length !== want.length || !crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(want))) return null;
    try {
      const p = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
      return p && p.v === 1 && /^-?\d{1,20}$/.test(String(p.c)) ? { chatId: String(p.c), name: clean(p.n, 40) || 'Family' } : null;
    } catch { return null; }
  }

  function start() {
    const nonce = b64u(crypto.randomBytes(12)); // 16 characters, allowed in a Telegram start parameter
    const bot = cfg.botUsername || 'PehlePoochBot';
    return { nonce, bot, link: `https://t.me/${bot}?start=${nonce}` };
  }

  // Looks for "/start <nonce>" among the bot's recent messages.
  function tell(chatId, text, entities) {
    return fetchFn(api('sendMessage'), {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: true, ...(entities ? { entities } : {}) }),
      signal: AbortSignal.timeout(6000),
    }).then((r) => r.ok).catch(() => false);
  }

  // role 'elder': the protected person connecting their own Telegram (always the first one paired on their phone).
  async function check(nonce, elderName, role) {
    if (!enabled()) return { paired: false, reason: 'not_configured' };
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(String(nonce || ''))) return { paired: false, reason: 'bad_nonce' };
    let updates;
    try {
      const res = await fetchFn(`${api('getUpdates')}?limit=100&allowed_updates=%5B%22message%22%5D`, { signal: AbortSignal.timeout(6000) });
      if (!res.ok) return { paired: false, reason: 'telegram_error' };
      updates = (await res.json()).result || [];
    } catch { return { paired: false, reason: 'telegram_error' }; }
    const hit = updates.find((u) => u.message && u.message.chat && typeof u.message.text === 'string' && u.message.text.trim() === `/start ${nonce}`);
    if (!hit) {
      // Telegram keeps at most 100 unread updates; once that many are waiting, let the oldest go so new codes are seen.
      if (updates.length >= 90) fetchFn(`${api('getUpdates')}?offset=${updates[40].update_id}&limit=1`, { signal: AbortSignal.timeout(4000) }).catch(() => {});
      return { paired: false, reason: 'waiting' };
    }
    const chat = hit.message.chat;
    const name = clean(chat.first_name || chat.title || 'Family', 40) || 'Family';
    const elder = clean(elderName, 40) || 'your family member';
    // a short welcome, so the person knows it worked; failure here does not undo the pairing
    const welcome = role === 'elder'
      ? `Pehle Poocho is set up for you, ${name}.\nNext, add your family from the app. When a call looks like a scam, they get a message here. Nobody sees what was said.`
      : `You are now connected to ${elder}'s Pehle Poocho.\nIf a call looks like a scam, you will get a message here. You will never see what was said.`;
    tell(chat.id, welcome);
    return { paired: true, name, token: sign({ v: 1, c: chat.id, n: name, t: Math.floor(now() / 1000) }) };
  }


  // A family list from the phone: items are tokens or { token, name } (names can be edited on the phone).
  // Only genuine tokens count; the same chat twice counts once. The first item is the protected person.
  function members(items, max = 4) {
    const out = [];
    for (const it of (Array.isArray(items) ? items : []).slice(0, max)) {
      const p = verify(typeof it === 'string' ? it : it && it.token);
      if (!p || out.some((m) => m.chatId === p.chatId)) continue;
      const nm = it && typeof it === 'object' ? clean(it.name, 40) : '';
      out.push({ chatId: p.chatId, name: nm || p.name });
    }
    return out;
  }

  // Sends the family list to everyone paired, the protected person included, and a goodbye to a removed one.
  async function roster(items, { joined, removed, renamed, origin } = {}) {
    if (!enabled()) return { sent: 0, reason: 'not_configured' };
    const all = members(items);
    if (!all.length && !removed) return { sent: 0, of: 0 };
    const elder = all[0] ? all[0].name : 'your family member';
    const fam = all.slice(1);
    const gone = removed ? members([removed], 1)[0] : null;
    const jn = clean(joined, 40);
    const rn = renamed && typeof renamed === 'object' ? { from: clean(renamed.from, 40), to: clean(renamed.to, 40) } : null;
    const news = gone ? `${gone.name} was removed.` : rn && rn.from && rn.to ? `${rn.from} is now called ${rn.to}.` : jn ? `${jn} just joined.` : '';
    const lines = [`${elder}'s Pehle Poocho family:`, `• ${elder} (protected)`, ...fam.map((m) => `• ${m.name}`)];
    if (news) lines.push(news);
    lines.push(fam.length ? `If a call looks like a scam, ${fam.map((m) => m.name).join(' and ')} get${fam.length === 1 ? 's' : ''} a message here.` + (fam.length > 1 ? ' Agree who calls first.' : '')
      : 'No family is connected yet. Add them from the app.');
    const text = lines.join('\n');
    // each person also gets a link that shows this family in the app on their own phone (names only, in the # part,
    // so it never reaches a server)
    // Sent as a tappable text link (an entity), so Telegram never cuts the address at the '#'.
    const LINK = 'Open the family list in the app';
    const results = await Promise.all(all.map((m, i) => {
      if (!origin) return tell(m.chatId, text);
      const url = `${origin}/app/#fam=` + b64u(JSON.stringify({ v: 1, m: all.map((x) => x.name), me: i }));
      // offsets are in UTF-16 units, which is what a JS string length counts
      // if Telegram refuses the link for any reason, the list still goes out as plain text
      return tell(m.chatId, text + '\n' + LINK, [{ type: 'text_link', offset: text.length + 1, length: LINK.length, url }])
        .then((ok) => ok || tell(m.chatId, text));
    }));
    if (gone && !all.some((m) => m.chatId === gone.chatId)) {
      await tell(gone.chatId, `You were removed from ${elder}'s Pehle Poocho. You will not get alerts from that phone any more.`);
    }
    return { sent: results.filter(Boolean).length, of: all.length };
  }

  return { enabled, start, check, verify, sign, roster, members };
}

module.exports = { createPairing };
