'use strict';
// The "Act" step. Sends a short message to the family. Telegram for now; the interface is just send(text).
const { SCAM_LABELS } = require('./rules');
const { clean } = require('./llm');

function safeName(s, fallback) { return clean(s, 40) || fallback; }
function safePhone(s) { return /^\+?[0-9 ]{6,16}$/.test(String(s || '').trim()) ? String(s).trim() : ''; }

function buildAlertText({ risk, scamType, summary, elderName, elderPhone, when }) {
  const elder = safeName(elderName, 'Your family member');
  const phone = safePhone(elderPhone);
  const head = risk === 'HIGH'
    ? `${elder} may be getting a scam call. This matches a known scam pattern.`
    : `${elder} described a call that may be a scam. The app is not sure, so please check.`;
  const lines = ['Pehle Pooch alert', head,
    `What it looks like: ${SCAM_LABELS[scamType] || SCAM_LABELS.other}`];
  const s = clean(summary, 160);
  if (s) lines.push(`Summary: ${s}`);
  if (phone) lines.push(`Call ${elder}: ${phone}`);
  lines.push(`Time: ${when}`);
  return lines.join('\n');
}

function createAlerts(cfg, fetchFn = fetch, now = Date.now) {
  const recent = new Map();
  const sentAt = [];   // times of messages actually sent, for the hourly cap
  const enabled = () => Boolean(cfg.token && cfg.chatId);

  async function send(payload) {
    if (!enabled()) return { sent: false, reason: 'not_configured' };
    const when = new Date(now()).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', hour12: true });
    const text = buildAlertText({ ...payload, when });
    const key = text.replace(/Time:.*$/m, '');
    const t = now();
    while (sentAt.length && t - sentAt[0] > 3600000) sentAt.shift();
    if (sentAt.length >= (cfg.perHour || 20)) return { sent: false, reason: 'cap' };
    if (recent.has(key) && t - recent.get(key) < 45000) return { sent: false, reason: 'duplicate' };
    recent.set(key, t);
    for (const [k, v] of recent) if (t - v > 120000) recent.delete(k);
    try {
      const res = await fetchFn(`https://api.telegram.org/bot${cfg.token}/sendMessage`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ chat_id: cfg.chatId, text, disable_web_page_preview: true }),
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) { recent.delete(key); return { sent: false, reason: 'telegram_error' }; }
      sentAt.push(t);
      return { sent: true };
    } catch {
      recent.delete(key);
      return { sent: false, reason: 'telegram_error' };
    }
  }
  return { send, enabled };
}

module.exports = { createAlerts, buildAlertText, safePhone, safeName };
