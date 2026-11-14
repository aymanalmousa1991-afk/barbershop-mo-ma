/**
 * Na de afspraak automatisch een mail met de vraag om feedback en een Google-review.
 *
 * Een afspraak krijgt een verzoek als:
 * - hij X uur geleden is afgelopen (alleen afspraken van vandaag en gisteren: bij het aanzetten
 *   krijgen oude klanten dus niet ineens allemaal een mail);
 * - de klant niet als no-show is gemarkeerd, een e-mailadres heeft en niet is afgemeld;
 * - dezelfde klant (naam + e-mail) de afgelopen N dagen nog geen verzoek kreeg.
 * Er wordt alleen tussen 09:00 en 21:00 verstuurd.
 *
 * Bewust GEEN "review gating" (alleen tevreden klanten naar Google sturen): dat verbiedt Google.
 */
const { normalizeEmail, normalizeName } = require('./customers.cjs');
const { signEmail } = require('./rebook.cjs');

const SEND_FROM_HOUR = 9;
const SEND_UNTIL_HOUR = 21;

function dateStr(d) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function getSettings(db, callback) {
  db.all("SELECT section, content FROM home_content WHERE section LIKE 'review_%'", (err, rows) => {
    if (err) return callback(err);
    const c = {};
    (rows || []).forEach(r => { c[r.section] = r.content; });
    callback(null, {
      enabled: c.review_enabled === '1',
      googleUrl: (c.review_google_url || '').trim(),
      delayHours: Math.min(48, Math.max(0, parseInt(c.review_delay_hours || '2', 10) || 0)),
      intervalDays: Math.min(365, Math.max(0, parseInt(c.review_interval_days || '90', 10) || 0)),
    });
  });
}

/**
 * Afspraken waarvoor nu een verzoek verstuurd moet worden.
 * callback(err, [{ ids: number[], name, email }])  (één entry per klant)
 */
function findDueReviewRequests(db, { delayHours, intervalDays, now, getDurationByKey }, callback) {
  const today = dateStr(now);
  const y = new Date(now); y.setDate(y.getDate() - 1);
  const yesterday = dateStr(y);
  const since = new Date(now); since.setDate(since.getDate() - intervalDays);
  const sinceStr = dateStr(since);
  const nowMs = now.getTime();

  db.all(
    `SELECT id, name, email, date, time, treatment FROM appointments
     WHERE status = 'active' AND (no_show IS NULL OR no_show = 0) AND (review_request_sent IS NULL OR review_request_sent = 0)
       AND email IS NOT NULL AND email != '' AND date IN (?, ?)`,
    [yesterday, today],
    (err, rows) => {
      if (err) return callback(err);
      // Alleen afspraken die minstens `delayHours` geleden zijn afgelopen
      const finished = (rows || []).filter(r => {
        const end = new Date(r.date + 'T' + r.time + ':00').getTime() + getDurationByKey(r.treatment || '', 30) * 60000;
        return nowMs >= end + delayHours * 3600000;
      });
      if (finished.length === 0) return callback(null, []);

      db.all(
        'SELECT name, email FROM appointments WHERE review_request_sent = 1 AND date >= ?', [sinceStr],
        (err2, recent) => {
          if (err2) return callback(err2);
          db.all('SELECT email FROM email_optouts', (err3, optouts) => {
            if (err3) return callback(err3);
            const key = (r) => normalizeName(r.name) + '|' + normalizeEmail(r.email);
            const recentlyAsked = new Set((recent || []).map(key));
            const optedOut = new Set((optouts || []).map(o => o.email));

            // Eén verzoek per klant, ook als hij vandaag meerdere afspraken had
            const byCustomer = new Map();
            for (const r of finished) {
              if (optedOut.has(normalizeEmail(r.email)) || recentlyAsked.has(key(r))) continue;
              const c = byCustomer.get(key(r)) || { ids: [], name: r.name, email: normalizeEmail(r.email) };
              c.ids.push(r.id);
              byCustomer.set(key(r), c);
            }
            callback(null, [...byCustomer.values()]);
          });
        }
      );
    }
  );
}

/**
 * Verstuur de verzoeken (via cron). Doet niets als de functie uit staat, er geen Google-link is,
 * of buiten 09:00–21:00.
 */
function runReviewRequests(db, { sendReviewRequestEmail, apiUrl, secret, now = new Date(), getDurationByKey }) {
  if (now.getHours() < SEND_FROM_HOUR || now.getHours() >= SEND_UNTIL_HOUR) return;
  getSettings(db, (err, settings) => {
    if (err) return console.error('❌ [Reviewverzoek] instellingen:', err.message);
    if (!settings.enabled || !settings.googleUrl) return;
    findDueReviewRequests(db, { ...settings, now, getDurationByKey }, async (err2, due) => {
      if (err2) return console.error('❌ [Reviewverzoek]', err2.message);
      if (due.length) console.log(`⭐ [Reviewverzoek] ${due.length} klant(en)`);
      for (const c of due) {
        const result = await sendReviewRequestEmail({
          email: c.email,
          name: c.name,
          reviewUrl: settings.googleUrl,
          unsubscribeLink: `${apiUrl}/api/unsubscribe?email=${encodeURIComponent(c.email)}&sig=${signEmail(c.email, secret)}`,
        });
        if (result.success) {
          db.run(`UPDATE appointments SET review_request_sent = 1 WHERE id IN (${c.ids.map(() => '?').join(',')})`, c.ids);
        }
      }
    });
  });
}

module.exports = { getSettings, findDueReviewRequests, runReviewRequests };
