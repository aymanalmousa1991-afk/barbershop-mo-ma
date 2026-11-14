/**
 * Klanten herkennen, no-shows tellen en geblokkeerde klanten weren van online boeken.
 *
 * Een klant = dezelfde NAAM én hetzelfde telefoonnummer OF e-mailadres (alles genormaliseerd).
 * Alleen op telefoon/e-mail kan niet: gezinsleden boeken vaak met hetzelfde nummer, en dan zouden
 * zij elkaars no-shows en blokkade krijgen. Een handmatige blokkade zonder naam geldt wel voor
 * iedereen met dat nummer/e-mailadres.
 */

const BLOCKED_MESSAGE = 'Er is iets misgegaan. Neem alstublieft telefonisch contact met ons op.';

// 06-12 34 56 78, +31 6 12345678 en 0031612345678 → 0612345678
function normalizePhone(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0031')) return '0' + digits.slice(4);
  if (digits.startsWith('31') && digits.length === 11) return '0' + digits.slice(2);
  return digits;
}

function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

// "  Jan  de Vries " en "jan de vries" → "jan de vries"; accenten weg (José → jose)
function normalizeName(name) {
  return String(name || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

// Zelfde contact (telefoon of e-mail)?
function sameContact(row, phone, email) {
  const p = normalizePhone(phone);
  const e = normalizeEmail(email);
  return Boolean((p && normalizePhone(row.phone) === p) || (e && normalizeEmail(row.email) === e));
}

// Hoort deze rij bij dezelfde klant? Is er geen naam bekend (handmatige blokkade), dan telt alleen het contact.
function sameCustomer(row, phone, email, name) {
  if (!sameContact(row, phone, email)) return false;
  const n = normalizeName(name);
  return !n || normalizeName(row.name) === n;
}

// Is deze klant geblokkeerd? callback(err, blockedRow | null)
// Een blokkade mét naam geldt alleen voor die naam; een blokkade zonder naam voor iedereen met dat contact.
function findBlocked(db, phone, email, name, callback) {
  const p = normalizePhone(phone);
  const e = normalizeEmail(email);
  if (!p && !e) return callback(null, null);
  db.all(
    "SELECT * FROM blocked_customers WHERE (? != '' AND phone = ?) OR (? != '' AND email = ?)",
    [p, p, e, e],
    (err, rows) => {
      if (err) return callback(err);
      const n = normalizeName(name);
      callback(null, (rows || []).find(b => !normalizeName(b.name) || normalizeName(b.name) === n) || null);
    }
  );
}

// Aantal no-shows van deze klant. callback(err, count)
function countNoShows(db, phone, email, name, callback) {
  db.all('SELECT name, phone, email FROM appointments WHERE no_show = 1', (err, rows) => {
    if (err) return callback(err);
    callback(null, (rows || []).filter(r => sameCustomer(r, phone, email, name)).length);
  });
}

// Voegt aan elke afspraak `no_show_history` toe: hoe vaak dezelfde klant bij ANDERE afspraken niet verscheen.
// callback(err, rows)
function addNoShowHistory(db, rows, callback) {
  db.all('SELECT id, name, phone, email FROM appointments WHERE no_show = 1', (err, noShows) => {
    if (err) return callback(err);
    // Index op naam+telefoon en naam+e-mail → ids van no-show-afspraken
    const index = new Map();
    const add = (k, id) => { if (k) (index.get(k) || index.set(k, new Set()).get(k)).add(id); };
    const keys = (r) => {
      const n = normalizeName(r.name);
      const p = normalizePhone(r.phone);
      const e = normalizeEmail(r.email);
      return [n && p ? 'p:' + n + '|' + p : null, n && e ? 'e:' + n + '|' + e : null];
    };
    (noShows || []).forEach(ns => keys(ns).forEach(k => add(k, ns.id)));

    callback(null, (rows || []).map(r => {
      const ids = new Set();
      keys(r).forEach(k => (index.get(k) || []).forEach(id => ids.add(id)));
      ids.delete(r.id);
      return { ...r, no_show_history: ids.size };
    }));
  });
}

// Express-middleware: weigert online boekingen van geblokkeerde klanten met een neutrale melding
function rejectBlockedCustomer(db) {
  return (req, res, next) => {
    const { phone, email, name } = req.body || {};
    findBlocked(db, phone, email, name, (err, blocked) => {
      if (err) {
        console.error('Database error (blokkade):', err);
        return res.status(500).json({ success: false, error: BLOCKED_MESSAGE });
      }
      if (blocked) {
        console.log(`🚫 Online boeking geweigerd voor geblokkeerde klant (id ${blocked.id})`);
        return res.status(403).json({ success: false, error: BLOCKED_MESSAGE });
      }
      next();
    });
  };
}

module.exports = {
  BLOCKED_MESSAGE, normalizePhone, normalizeEmail, normalizeName, sameCustomer,
  findBlocked, countNoShows, addNoShowHistory, rejectBlockedCustomer,
};
