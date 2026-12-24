// Tabletten-App: welche Erinnerungen sind jetzt fällig? (reine Rechnung, ohne Firebase)
const TZ = 'Europe/Berlin';
const WINDOW = 12;     // Minuten, in denen eine fällige Erinnerung noch gesendet wird
const MAX_REPEAT = 2;  // zusätzliche Erinnerungen, wenn nicht abgehakt

const dayKey = ms => new Date(ms).toLocaleDateString('sv-SE', { timeZone: TZ });
const minutes = t => { const m = /^(\d\d):(\d\d)$/.exec(t || ''); return m ? +m[1] * 60 + +m[2] : null; };
const nowMin = ms => minutes(new Date(ms).toLocaleTimeString('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }));

// log = Haken des Tages; log.sent[slotId] = Nummer der zuletzt gesendeten Erinnerung (1..3)
function dueSlots(person, log, now) {
  const taken = (log && log.taken) || {}, sent = (log && log.sent) || {}, out = [], m = nowMin(now), rep = Number(person.rep) || 0;
  for (const s of person.slots || []) {
    const at = minutes(s.time);
    if (at === null || taken[s.id]) continue;
    for (let k = rep > 0 ? MAX_REPEAT : 0; k >= 0; k--) {
      const late = m - (at + k * rep);
      if (late < 0) continue;
      // sent merkt sich auch die Uhrzeit: wird sie geändert, zählt es neu
      const p = sent[s.id], n = p && p.time === s.time ? p.n : 0;
      if (late < WINDOW && k + 1 > n) out.push({ id: s.id, label: s.label || 'Tabletten', time: s.time, n: k + 1 });
      break;
    }
  }
  return out;
}
module.exports = { dueSlots, dayKey };
