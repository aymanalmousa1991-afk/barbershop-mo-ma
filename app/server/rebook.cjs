/**
 * Herinnering "maak een nieuwe afspraak" voor klanten die X weken geen afspraak hebben.
 *
 * Een klant (naam + e-mail) krijgt een mail als:
 * - zijn laatste bezoek (geen no-show) X weken geleden is, binnen een venster van 2 weken
 *   (zo krijgen klanten van maanden geleden niet ineens allemaal een mail bij het aanzetten);
 * - hij nog geen nieuwe afspraak heeft staan;
 * - hij voor dat bezoek nog geen herinnering kreeg, niet is afgemeld en niet geblokkeerd is.
 */
const crypto = require('crypto');
const { normalizeEmail, normalizeName, findBlocked } = require('./customers.cjs');

const WINDOW_DAYS = 14;

function dateStr(d) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function daysAgo(today, days) {
  const d = new Date(today + 'T12:00:00');
  d.setDate(d.getDate() - days);
  return dateStr(d);
}

// Afmeldlink ondertekenen, zodat niemand anderen kan afmelden
function signEmail(email, secret) {
  return crypto.createHmac('sha256', secret).update(normalizeEmail(email)).digest('hex').slice(0, 32);
}

function verifyEmailSignature(email, sig, secret) {
  const expected = signEmail(email, secret);
  return typeof sig === 'string' && sig.length === expected.length &&
    crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
}

function getSettings(db, callback) {
  db.all("SELECT section, content FROM home_content WHERE section IN ('rebook_enabled','rebook_weeks')", (err, rows) => {
    if (err) return callback(err);
    const c = {};
    (rows || []).forEach(r => { c[r.section] = r.content; });
    callback(null, {
      enabled: c.rebook_enabled === '1',
      weeks: Math.min(52, Math.max(1, parseInt(c.rebook_weeks || '4', 10) || 4)),
    });
  });
}

/**
 * Klanten die nu een herinnering zouden krijgen. callback(err, [{ name, email, lastVisit }])
 */
function findDueCustomers(db, { weeks, today }, callback) {
  const latest = daysAgo(today, weeks * 7);           // laatste bezoek op of vóór deze datum
  const earliest = daysAgo(today, weeks * 7 + WINDOW_DAYS); // ... maar niet vóór deze datum

  db.all(
    `SELECT name, email, date FROM appointments
     WHERE status = 'active' AND (no_show IS NULL OR no_show = 0) AND email IS NOT NULL AND email != ''`,
    (err, rows) => {
      if (err) return callback(err);
      // Per klant (naam + e-mail): laatste bezoek tot en met vandaag, en of er een toekomstige afspraak is
      const customers = new Map();
      for (const r of rows || []) {
        const key = normalizeName(r.name) + '|' + normalizeEmail(r.email);
        const c = customers.get(key) || { key, name: r.name, email: normalizeEmail(r.email), lastVisit: null, hasFuture: false };
        if (r.date > today) c.hasFuture = true;
        else if (!c.lastVisit || r.date > c.lastVisit) { c.lastVisit = r.date; c.name = r.name; }
        customers.set(key, c);
      }
      const candidates = [...customers.values()].filter(c =>
        !c.hasFuture && c.lastVisit && c.lastVisit <= latest && c.lastVisit >= earliest);
      if (candidates.length === 0) return callback(null, []);

      db.all('SELECT email FROM email_optouts', (err2, optouts) => {
        if (err2) return callback(err2);
        const optedOut = new Set((optouts || []).map(o => o.email));
        db.all('SELECT customer_key, last_visit_date FROM rebook_reminders', (err3, sent) => {
          if (err3) return callback(err3);
          const alreadySent = new Set((sent || []).map(s => s.customer_key + '@' + s.last_visit_date));
          const remaining = candidates.filter(c => !optedOut.has(c.email) && !alreadySent.has(c.key + '@' + c.lastVisit));

          // Geblokkeerde klanten overslaan
          const due = [];
          let pending = remaining.length;
          if (pending === 0) return callback(null, []);
          remaining.forEach(c => findBlocked(db, '', c.email, c.name, (err4, blocked) => {
            if (!err4 && !blocked) due.push(c);
            if (--pending === 0) callback(null, due.sort((a, b) => a.lastVisit.localeCompare(b.lastVisit)));
          }));
        });
      });
    }
  );
}

/**
 * Verstuur de herinneringen (dagelijks via cron). Doet niets als de functie uit staat.
 */
function runRebookReminders(db, { sendRebookEmail, appUrl, apiUrl, secret, today }) {
  getSettings(db, (err, settings) => {
    if (err) return console.error('❌ [Herinnering nieuwe afspraak] instellingen:', err.message);
    if (!settings.enabled) return;
    findDueCustomers(db, { weeks: settings.weeks, today }, async (err2, due) => {
      if (err2) return console.error('❌ [Herinnering nieuwe afspraak]', err2.message);
      console.log(`🔁 [Herinnering nieuwe afspraak] ${due.length} klant(en)`);
      for (const c of due) {
        const unsubscribeLink = `${apiUrl}/api/unsubscribe?email=${encodeURIComponent(c.email)}&sig=${signEmail(c.email, secret)}`;
        const result = await sendRebookEmail({
          email: c.email, name: c.name, weeks: settings.weeks,
          bookingLink: `${appUrl}/?page=booking`, unsubscribeLink,
        });
        if (result.success) {
          db.run('INSERT OR IGNORE INTO rebook_reminders (customer_key, email, last_visit_date) VALUES (?, ?, ?)',
            [c.key, c.email, c.lastVisit]);
        }
      }
    });
  });
}

module.exports = { getSettings, findDueCustomers, runRebookReminders, signEmail, verifyEmailSignature };
