// Rudy Logbuch – Push-Nachrichten (Version 2.7)
// 1) "Rudy wurde gefüttert" an alle anderen, sobald Futter eingetragen wird
// 2) "Gassi überfällig", wenn die letzte Runde länger her ist als die rote Pipi-Warnzeit (nur 8–22 Uhr, eine Erinnerung je Runde)
const { onDocumentCreated } = require('firebase-functions/v2/firestore');
const { onSchedule } = require('firebase-functions/v2/scheduler');
const { setGlobalOptions } = require('firebase-functions/v2');
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { getMessaging } = require('firebase-admin/messaging');

const REGION = process.env.RUDY_REGION || 'europe-west3'; // muss zum Firestore-Standort passen
setGlobalOptions({ region: REGION, maxInstances: 2 });
initializeApp();
const db = getFirestore();
const TZ = 'Europe/Berlin';
const APP = 'https://beckermannandreas.github.io/rudy/';

const hhmm = ms => new Date(ms).toLocaleTimeString('de-DE', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });
const berlinHour = ms => Number(new Date(ms).toLocaleString('en-GB', { timeZone: TZ, hour: '2-digit', hourCycle: 'h23' }));
const dur = h => { const m = Math.round(h * 60); return Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0') + ' Std'; };

// an alle Geräte senden, die den Anlass eingeschaltet haben; ungültige Geräte aufräumen
// wants(x): soll dieses Gerät die Nachricht bekommen? (x = Einstellungen des Geräts)
async function send(kind, title, body, exceptWho, wants, tag) {
  const ok = wants || (x => x[kind] !== false);
  const snap = await db.collection('push').get();
  const except = [].concat(exceptWho || []);
  const targets = snap.docs.filter(d => { const x = d.data(); return x.token && ok(x) && !except.includes(x.who); });
  if (!targets.length) return 0;
  const res = await getMessaging().sendEach(targets.map(d => ({
    token: d.data().token,
    // nur Daten: der eigene Service Worker zeigt die Nachricht selbst an (zuverlässiger auf dem iPhone)
    webpush: { headers: { Urgency: 'high', TTL: '3600' }, data: { title, body, tag: tag || ('rudy-' + kind), link: APP } }
  })));
  const dead = [];
  res.responses.forEach((r, i) => {
    const c = r.error && r.error.code;
    if (c === 'messaging/registration-token-not-registered' || c === 'messaging/invalid-registration-token') dead.push(targets[i].ref.delete());
  });
  await Promise.all(dead);
  return res.successCount;
}

// Neuer Eintrag: Futter an alle mit "futter" oder "alle"; Gassi-Runden an Geräte mit "alle" (Jeder neue Eintrag, Standard an)
const what = x => { const p = x.pipi || x.type === 'pipi', k = x.kaka || x.type === 'kaka'; return k ? (p ? 'Pipi + Kaka' : 'Kaka') : p ? 'Pipi' : 'Gassi ohne Geschäft'; };
exports.futterPush = onDocumentCreated('events/{id}', async ev => {
  const x = ev.data && ev.data.data();
  if (!x || !['futter', 'gassi', 'pipi', 'kaka'].includes(x.type)) return;
  const at = Number(x.at) || 0;
  if (Math.abs(Date.now() - at) > 30 * 60e3) return; // Nachträge und Daten-Import nicht melden
  // mehrere Personen möglich: who + also[]
  const ws = [String(x.who || ''), ...(Array.isArray(x.also) ? x.also.map(String) : [])].filter((v, i, a) => v && a.indexOf(v) === i);
  const who = ws.length >= 4 ? 'Familie' : ws.length < 3 ? ws.join(' & ') : ws.slice(0, -1).join(', ') + ' & ' + ws[ws.length - 1];
  if (x.type === 'futter') {
    await send('futter', 'Rudy wurde gefüttert' + (who ? ' (' + who + ')' : ''), 'um ' + hhmm(at) + ' Uhr', ws, d => d.futter !== false || d.alle !== false);
  } else {
    await send('alle', (who ? who + ': ' : '') + what(x), 'um ' + hhmm(at) + ' Uhr' + (x.len ? ' · Runde ' + x.len : ''), ws, d => d.alle !== false, 'rudy-e-' + ev.params.id);
  }
});

async function gassi() {
  const now = Date.now(), h = berlinHour(now);
  if (h < 8 || h >= 22) return; // nur 8–22 Uhr
  const [evs, set, st] = await Promise.all([
    db.collection('events').orderBy('at', 'desc').limit(30).get(),
    db.doc('settings/main').get(),
    db.doc('settings/push').get()
  ]);
  const last = evs.docs.map(d => ({ id: d.id, ...d.data() })).find(e => ['gassi', 'pipi', 'kaka'].includes(e.type) && Number(e.at) <= now);
  if (!last) return;
  const lim = set.exists && set.data().limits && set.data().limits.pipi;
  const red = (lim && Number(lim.r) > 0) ? Number(lim.r) : 6;
  const gap = (now - Number(last.at)) / 36e5;
  if (gap < red) return;
  if (st.exists && st.data().gassiFor === last.id) return; // für diese Runde schon erinnert
  await db.doc('settings/push').set({ gassiFor: last.id, gassiAt: now }, { merge: true });
  await send('gassi', 'Gassi überfällig', 'Letzte Runde vor ' + dur(gap) + ' (' + hhmm(Number(last.at)) + ' Uhr' + (last.who ? ', ' + last.who : '') + ')');
}

// Tabletten-App (/tabletten/): fällige, nicht abgehakte Zeiten an die Geräte der jeweiligen Person
async function tabletten() {
  const { dueSlots, dayKey } = require('./tabletten');
  const now = Date.now(), today = dayKey(now), T = db.collection('tabletten');
  const [devs, people, logs] = await Promise.all([
    T.where('kind', '==', 'dev').get(), T.where('kind', '==', 'person').get(), T.where('date', '==', today).get()
  ]);
  const log = Object.fromEntries(logs.docs.map(d => [d.id, d.data()]));
  for (const doc of people.docs) {
    const pid = doc.id.slice(2), person = doc.data(), id = 'l_' + pid + '_' + today;
    const mine = devs.docs.filter(d => d.data().pid === pid && d.data().token);
    const due = mine.length ? dueSlots(person, log[id], now) : [];
    if (!due.length) continue;
    const sent = Object.fromEntries(due.map(s => [s.id, { n: s.n, time: s.time }]));
    await T.doc(id).set({ pid, date: today, sent }, { merge: true }); // erst merken, dann senden: nie doppelt
    const msgs = due.flatMap(s => mine.map(d => ({ ref: d.ref, m: {
      token: d.data().token,
      webpush: { headers: { Urgency: 'high', TTL: '3600' }, data: {
        title: s.n > 1 ? 'Noch nicht abgehakt' : 'Zeit für deine Tabletten', body: s.label + ' · ' + s.time + ' Uhr', tag: 'tabl-' + s.id } }
    } })));
    const res = await getMessaging().sendEach(msgs.map(x => x.m));
    const dead = new Set();
    res.responses.forEach((r, i) => {
      const c = r.error && r.error.code;
      if (c === 'messaging/registration-token-not-registered' || c === 'messaging/invalid-registration-token') dead.add(msgs[i].ref);
      else if (c) console.warn('Tabletten-Push fehlgeschlagen', c);
    });
    await Promise.all([...dead].map(r => r.delete()));
  }
}

// Gemeinsamer Zeitplan alle 5 Minuten. Rudy zuerst und wie bisher alle 15 Minuten;
// ein Fehler bei den Tabletten wird nur protokolliert und stört Rudy nicht.
exports.gassiCheck = onSchedule({ schedule: '*/5 * * * *', timeZone: TZ }, async () => {
  let err = null;
  if (new Date().getMinutes() % 15 < 5) { try { await gassi(); } catch (e) { err = e; } }
  try { await tabletten(); } catch (e) { console.error('Tabletten-Prüfung fehlgeschlagen', e); }
  if (err) throw err;
});
