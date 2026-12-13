'use strict';
// The "Act" step. Sends a short message to the family. Telegram for now; the interface is just send(text).
const { SCAM_LABELS } = require('./rules');
const { clean } = require('./llm');
const T = require('./templates');

function safeName(s, fallback) { return clean(s, 40) || fallback; }
function safePhone(s) { return /^\+?[0-9 ]{6,16}$/.test(String(s || '').trim()) ? String(s).trim() : ''; }

function buildAlertText({ risk, scamType, summary, elderName, elderPhone, when, family }) {
  const elder = safeName(elderName, 'Your family member');
  const phone = safePhone(elderPhone);
  const head = risk === 'HIGH'
    ? `${elder} may be getting a scam call. This matches a known scam pattern.`
    : `${elder} described a call that may be a scam. The app is not sure, so please check.`;
  const lines = ['Pehle Poocho alert', head,
    `What it looks like: ${SCAM_LABELS[scamType] || SCAM_LABELS.other}`];
  const why = T.whyKey(scamType);
  if (why) lines.push(`Why: ${T.WHY[why].en}`);
  const s = clean(summary, 160);
  if (s) lines.push(`Summary: ${s}`);
  const who = safeName(elderName, '') || 'them';
  lines.push(phone ? `Call ${elder} now: ${phone}` : `Please call ${who} now.`);
  // every guardian sees who else got this, so they can agree who calls first
  const told = [...new Set((Array.isArray(family) ? family : []).map((n) => safeName(n, '')).filter(Boolean))].slice(0, 3);
  if (told.length > 1) lines.push(`Family told: ${told.join(', ')}`);
  lines.push(`Time: ${when}`);
  return lines.join('\n');
}

function createAlerts(cfg, fetchFn = fetch, now = Date.now) {
  const recent = new Map();
  const sentAt = [];   // times of messages actually sent, for the hourly cap
  const enabled = () => Boolean(cfg.token && cfg.chatId);

  // chatIds: family members paired from the elder's phone (already verified). Without any, the server's own chat is used.
  async function send(payload, chatIds) {
    const to = (chatIds && chatIds.length ? chatIds : cfg.chatId ? [cfg.chatId] : []).slice(0, 3);
    if (!cfg.token || !to.length) return { sent: false, reason: 'not_configured' };
    const when = new Date(now()).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', hour12: true });
    const text = buildAlertText({ ...payload, when });
    const key = to.join(',') + '|' + text.replace(/Time:.*$/m, '');
    const t = now();
    while (sentAt.length && t - sentAt[0] > 3600000) sentAt.shift();
    if (sentAt.length >= (cfg.perHour || 20)) return { sent: false, reason: 'cap' };
    if (recent.has(key) && t - recent.get(key) < 45000) return { sent: false, reason: 'duplicate' };
    recent.set(key, t);
    for (const [k, v] of recent) if (t - v > 120000) recent.delete(k);
    // one message per family member, in parallel; "sent" if at least one arrived
    const results = await Promise.all(to.map(async (chatId) => {
      try {
        const res = await fetchFn(`https://api.telegram.org/bot${cfg.token}/sendMessage`, {
          method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: true }),
          signal: AbortSignal.timeout(8000),
        });
        return res.ok;
      } catch { return false; }
    }));
    const count = results.filter(Boolean).length;
    if (!count) { recent.delete(key); return { sent: false, reason: 'telegram_error' }; }
    sentAt.push(t);
    return { sent: true, delivered: count, of: to.length };
  }
  return { send, enabled };
}

module.exports = { createAlerts, buildAlertText, safePhone, safeName };
