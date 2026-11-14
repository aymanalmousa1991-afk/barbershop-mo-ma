/**
 * Admin routes voor Mo&Ma Barbershop
 * Nieuwe functionaliteiten: wachtwoord reset, services beheer, afwezigheid, verplaatsen
 */
const express = require('express');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const multer = require('multer');
const path = require('path');
const { blockMinutes } = require('./slots.cjs');
const { normalizePhone, normalizeEmail, sameCustomer, findBlocked, countNoShows } = require('./customers.cjs');
const router = express.Router();

// Map voor galerijfoto's; moet gelijk zijn aan UPLOADS_DIR/photos in server.cjs (geserveerd op /uploads/photos)
const PHOTOS_DIR = process.env.FLY_VM ? '/app/data/uploads/photos' : path.join(__dirname, '../uploads/photos');

// Multer configuratie voor foto uploads
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    require('fs').mkdirSync(PHOTOS_DIR, { recursive: true });
    cb(null, PHOTOS_DIR);
  },
  filename: function (req, file, cb) {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    const ext = path.extname(file.originalname);
    cb(null, uniqueSuffix + ext);
  }
});
const upload = multer({
  storage: storage,
  fileFilter: function (req, file, cb) {
    const allowed = /\.(jpg|jpeg|png|gif|webp|svg)$/i;
    if (allowed.test(path.extname(file.originalname))) {
      cb(null, true);
    } else {
      cb(new Error('Alleen afbeeldingen zijn toegestaan (jpg, jpeg, png, gif, webp, svg)'));
    }
  },
  limits: { fileSize: 10 * 1024 * 1024 } // 10MB max
});

module.exports = function(db, authenticateToken, servicesMap, invalidateServicesCache, getDurationByKey = () => 30, sendBookingConfirmation = () => {}) {

  // ========== WACHTWOORD RESET ==========

  router.post('/auth/change-password', authenticateToken, (req, res) => {
    try {
      const { currentPassword, newPassword } = req.body;
      if (!currentPassword || !newPassword) {
        return res.status(400).json({ success: false, error: 'Huidig en nieuw wachtwoord zijn verplicht' });
      }
      if (newPassword.length < 8) {
        return res.status(400).json({ success: false, error: 'Nieuw wachtwoord moet minimaal 8 karakters zijn' });
      }

      db.get('SELECT * FROM admin WHERE id = ?', [req.user.id], (err, user) => {
        if (err || !user) return res.status(404).json({ success: false, error: 'Gebruiker niet gevonden' });
        
        if (!bcrypt.compareSync(currentPassword, user.passwordHash)) {
          return res.status(401).json({ success: false, error: 'Huidig wachtwoord is onjuist' });
        }

        const newHash = bcrypt.hashSync(newPassword, 10);
        db.run('UPDATE admin SET passwordHash = ? WHERE id = ?', [newHash, req.user.id], (err2) => {
          if (err2) return res.status(500).json({ success: false, error: 'Wachtwoord updaten mislukt' });
          res.json({ success: true, message: 'Wachtwoord succesvol gewijzigd' });
        });
      });
    } catch (err) {
      res.status(500).json({ success: false, error: 'Interne server fout' });
    }
  });

  // Gebruikersnaam wijzigen (ter bevestiging is het huidige wachtwoord nodig)
  router.post('/auth/change-username', authenticateToken, (req, res) => {
    const { currentPassword } = req.body;
    const newUsername = String(req.body.newUsername || '').trim();
    if (!currentPassword || !newUsername) {
      return res.status(400).json({ success: false, error: 'Nieuwe gebruikersnaam en huidig wachtwoord zijn verplicht' });
    }
    if (newUsername.length < 3 || newUsername.length > 30) {
      return res.status(400).json({ success: false, error: 'De gebruikersnaam moet 3 tot 30 tekens lang zijn' });
    }
    if (!/^[A-Za-z0-9._@-]+$/.test(newUsername)) {
      return res.status(400).json({ success: false, error: 'Gebruik alleen letters, cijfers en . _ - @ (geen spaties)' });
    }

    db.get('SELECT * FROM admin WHERE id = ?', [req.user.id], (err, user) => {
      if (err || !user) return res.status(404).json({ success: false, error: 'Gebruiker niet gevonden' });
      if (!bcrypt.compareSync(currentPassword, user.passwordHash)) {
        return res.status(401).json({ success: false, error: 'Huidig wachtwoord is onjuist' });
      }
      if (newUsername === user.username) {
        return res.status(400).json({ success: false, error: 'Dit is al je huidige gebruikersnaam' });
      }
      db.get('SELECT id FROM admin WHERE username = ? COLLATE NOCASE AND id != ?', [newUsername, user.id], (err2, taken) => {
        if (err2) return res.status(500).json({ success: false, error: 'Database fout' });
        if (taken) return res.status(409).json({ success: false, error: 'Deze gebruikersnaam is al in gebruik' });
        db.run('UPDATE admin SET username = ? WHERE id = ?', [newUsername, user.id], (err3) => {
          if (err3) return res.status(500).json({ success: false, error: 'Gebruikersnaam wijzigen mislukt' });
          res.json({ success: true, message: 'Gebruikersnaam gewijzigd', data: { username: newUsername } });
        });
      });
    });
  });

  router.post('/auth/forgot-password', (req, res) => {
    try {
      const { username } = req.body;
      if (!username) return res.status(400).json({ success: false, error: 'Gebruikersnaam is verplicht' });

      db.get('SELECT id FROM admin WHERE username = ?', [username], (err, user) => {
        if (err || !user) {
          return res.json({ success: true, message: 'Als dit account bestaat, is er een reset link gegenereerd.' });
        }

        const token = crypto.randomBytes(32).toString('hex');
        const expiresAt = new Date(Date.now() + 3600000).toISOString();

        db.run('INSERT INTO password_reset_tokens (admin_id, token, expires_at) VALUES (?, ?, ?)',
          [user.id, token, expiresAt], (err2) => {
            if (err2) return res.status(500).json({ success: false, error: 'Interne fout' });
            console.log(`🔐 Reset token: ${token}`);
            res.json({ success: true, message: 'Reset link gegenereerd.', resetToken: token });
          }
        );
      });
    } catch (err) {
      res.status(500).json({ success: false, error: 'Interne server fout' });
    }
  });

  router.post('/auth/reset-password', (req, res) => {
    try {
      const { token, newPassword } = req.body;
      if (!token || !newPassword) return res.status(400).json({ success: false, error: 'Token en wachtwoord zijn verplicht' });
      if (newPassword.length < 8) return res.status(400).json({ success: false, error: 'Wachtwoord moet minimaal 8 karakters zijn' });

      db.get('SELECT * FROM password_reset_tokens WHERE token = ? AND used = 0 AND expires_at > datetime("now")', [token], (err, row) => {
        if (err || !row) return res.status(400).json({ success: false, error: 'Ongeldige of verlopen token' });

        const newHash = bcrypt.hashSync(newPassword, 10);
        db.run('UPDATE admin SET passwordHash = ? WHERE id = ?', [newHash, row.admin_id]);
        db.run('UPDATE password_reset_tokens SET used = 1 WHERE id = ?', [row.id]);
        res.json({ success: true, message: 'Wachtwoord gereset. Je kunt nu inloggen.' });
      });
    } catch (err) {
      res.status(500).json({ success: false, error: 'Interne server fout' });
    }
  });

  // ========== SERVICES BEHEER ==========

  // Categorieën van diensten (gelijk aan src/lib/serviceCategories.ts)
  const SERVICE_CATEGORIES = ['heren', 'baard', 'jong', 'overige'];
  const validCategory = (c) => (SERVICE_CATEGORIES.includes(c) ? c : 'overige');
  // Technische sleutel uit de naam: "Knippen + Baard" → "knippen-baard"
  const slugify = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);

  router.get('/services', authenticateToken, (req, res) => {
    db.all('SELECT * FROM services ORDER BY sort_order ASC, name ASC', (err, rows) => {
      if (err) return res.status(500).json({ success: false, error: 'Diensten ophalen mislukt' });
      res.json({ success: true, data: rows || [] });
    });
  });

  router.post('/services', authenticateToken, (req, res) => {
    const { name, duration, price, description } = req.body;
    if (!name || !String(name).trim()) return res.status(400).json({ success: false, error: 'Naam is verplicht' });
    const category = validCategory(req.body.category);
    const baseKey = slugify(req.body.key) || slugify(name) || 'dienst';

    // Unieke key: bij een dubbele naam "-2", "-3" ... toevoegen
    db.all('SELECT key FROM services WHERE key = ? OR key LIKE ?', [baseKey, baseKey + '-%'], (err0, rows) => {
      if (err0) return res.status(500).json({ success: false, error: 'Database fout' });
      const taken = new Set((rows || []).map(r => r.key));
      let key = baseKey;
      for (let i = 2; taken.has(key); i++) key = `${baseKey}-${i}`;

      // Nieuwe dienst achteraan in zijn categorie
      db.get('SELECT COALESCE(MAX(sort_order), -1) + 1 AS next FROM services WHERE category = ?', [category], (err1, row) => {
        const sortOrder = (!err1 && row) ? row.next : 100;
        db.run('INSERT INTO services (key, name, duration, price, description, category, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?)',
          [key, String(name).trim(), duration || 30, price || 0, description || '', category, sortOrder],
          function(err) {
            if (err) {
              if (err.message.includes('UNIQUE')) return res.status(409).json({ success: false, error: 'Deze dienst bestaat al' });
              return res.status(500).json({ success: false, error: 'Dienst aanmaken mislukt' });
            }
            servicesMap[key] = name;
            if (invalidateServicesCache) invalidateServicesCache();
            res.status(201).json({ success: true, data: { id: this.lastID, key } });
          }
        );
      });
    });
  });

  router.put('/services/:key', authenticateToken, (req, res) => {
    const { name, duration, price, description, is_active } = req.body;
    db.run('UPDATE services SET name=?, duration=?, price=?, description=?, is_active=?, category=COALESCE(?, category) WHERE key=?',
      [name, duration, price, description || '', is_active !== undefined ? (is_active ? 1 : 0) : 1,
        req.body.category !== undefined ? validCategory(req.body.category) : null, req.params.key],
      function(err) {
        if (err) return res.status(500).json({ success: false, error: 'Dienst bijwerken mislukt' });
        if (this.changes === 0) return res.status(404).json({ success: false, error: 'Dienst niet gevonden' });
        if (name) servicesMap[req.params.key] = name;
        if (invalidateServicesCache) invalidateServicesCache();
        res.json({ success: true, message: 'Dienst bijgewerkt' });
      }
    );
  });

  router.delete('/services/:key', authenticateToken, (req, res) => {
    db.run('DELETE FROM services WHERE key = ?', [req.params.key], function(err) {
      if (err) return res.status(500).json({ success: false, error: 'Verwijderen mislukt' });
      if (this.changes === 0) return res.status(404).json({ success: false, error: 'Dienst niet gevonden' });
      delete servicesMap[req.params.key];
      if (invalidateServicesCache) invalidateServicesCache();
      res.json({ success: true, message: 'Dienst verwijderd' });
    });
  });

  // ========== AFWEZIGHEID BEHEER ==========

  router.get('/absences', authenticateToken, (req, res) => {
    const { barber_name, date } = req.query;
    let query = 'SELECT * FROM barber_absences WHERE 1=1';
    const params = [];
    if (barber_name) { query += ' AND barber_name = ?'; params.push(barber_name); }
    // Alle afwezigheden die (deels) op deze datum vallen
    if (date) { query += ' AND date <= ? AND COALESCE(end_date, date) >= ?'; params.push(date, date); }
    query += ' ORDER BY date ASC, start_time ASC';

    db.all(query, params, (err, rows) => {
      if (err) return res.status(500).json({ success: false, error: 'Afwezigheden ophalen mislukt' });
      res.json({ success: true, data: rows || [] });
    });
  });

  router.post('/absences', authenticateToken, (req, res) => {
    const { barber_name, date, start_time, end_time, reason, is_full_day } = req.body;
    const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
    const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
    const endDate = req.body.end_date || date;
    if (!barber_name || !date) return res.status(400).json({ success: false, error: 'Kapper en datum zijn verplicht' });
    if (!DATE_RE.test(date) || !DATE_RE.test(endDate)) return res.status(400).json({ success: false, error: 'Ongeldige datum' });
    if (endDate < date) return res.status(400).json({ success: false, error: 'De einddatum moet op of na de begindatum liggen' });
    if (!is_full_day) {
      if (!TIME.test(start_time || '') || !TIME.test(end_time || '')) {
        return res.status(400).json({ success: false, error: 'Vul een geldige begin- en eindtijd in' });
      }
      if (endDate === date && end_time <= start_time) {
        return res.status(400).json({ success: false, error: 'De eindtijd moet na de begintijd liggen' });
      }
    }

    db.run('INSERT OR REPLACE INTO barber_absences (barber_name, date, end_date, start_time, end_time, reason, is_full_day) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [barber_name, date, endDate, is_full_day ? null : start_time, is_full_day ? null : end_time, reason || '', is_full_day ? 1 : 0],
      function(err) {
        if (err) return res.status(500).json({ success: false, error: 'Toevoegen mislukt' });
        res.status(201).json({ success: true, data: { id: this.lastID } });
      }
    );
  });

  router.delete('/absences/:id', authenticateToken, (req, res) => {
    db.run('DELETE FROM barber_absences WHERE id = ?', [req.params.id], function(err) {
      if (err) return res.status(500).json({ success: false, error: 'Verwijderen mislukt' });
      if (this.changes === 0) return res.status(404).json({ success: false, error: 'Niet gevonden' });
      res.json({ success: true, message: 'Afwezigheid verwijderd' });
    });
  });

  // ========== PAUZES PER KAPPER ==========

  const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
  const normalizeDays = (days) => {
    const list = Array.isArray(days) ? days : String(days || '').split(',');
    return [...new Set(list.map(d => String(d).trim()).filter(d => /^[0-6]$/.test(d)))].sort().join(',');
  };
  const validateBreak = (body) => {
    const { barber_name, start_time, end_time } = body;
    if (!barber_name || !start_time || !end_time) return 'Kapper, begintijd en eindtijd zijn verplicht';
    if (!TIME_RE.test(start_time) || !TIME_RE.test(end_time)) return 'Ongeldige tijd (gebruik UU:MM)';
    if (start_time >= end_time) return 'De eindtijd moet na de begintijd liggen';
    if (!normalizeDays(body.days)) return 'Kies minstens één dag';
    return null;
  };

  router.get('/breaks', authenticateToken, (req, res) => {
    db.all('SELECT * FROM barber_breaks ORDER BY barber_name ASC, start_time ASC', (err, rows) => {
      if (err) return res.status(500).json({ success: false, error: 'Pauzes ophalen mislukt' });
      res.json({ success: true, data: rows || [] });
    });
  });

  router.post('/breaks', authenticateToken, (req, res) => {
    const error = validateBreak(req.body);
    if (error) return res.status(400).json({ success: false, error });
    const { barber_name, start_time, end_time } = req.body;
    const days = normalizeDays(req.body.days);
    db.run('INSERT INTO barber_breaks (barber_name, start_time, end_time, days) VALUES (?, ?, ?, ?)',
      [barber_name, start_time, end_time, days], function(err) {
        if (err) return res.status(500).json({ success: false, error: 'Pauze opslaan mislukt' });
        res.status(201).json({ success: true, data: { id: this.lastID, barber_name, start_time, end_time, days } });
      });
  });

  router.put('/breaks/:id', authenticateToken, (req, res) => {
    const error = validateBreak(req.body);
    if (error) return res.status(400).json({ success: false, error });
    const { barber_name, start_time, end_time } = req.body;
    db.run('UPDATE barber_breaks SET barber_name=?, start_time=?, end_time=?, days=? WHERE id=?',
      [barber_name, start_time, end_time, normalizeDays(req.body.days), req.params.id], function(err) {
        if (err) return res.status(500).json({ success: false, error: 'Pauze bijwerken mislukt' });
        if (this.changes === 0) return res.status(404).json({ success: false, error: 'Pauze niet gevonden' });
        res.json({ success: true });
      });
  });

  router.delete('/breaks/:id', authenticateToken, (req, res) => {
    db.run('DELETE FROM barber_breaks WHERE id=?', [req.params.id], function(err) {
      if (err) return res.status(500).json({ success: false, error: 'Pauze verwijderen mislukt' });
      res.json({ success: true });
    });
  });

  // ========== NO-SHOWS EN GEBLOKKEERDE KLANTEN ==========

  // Afspraak markeren als (niet) verschenen. Bij het bereiken van de drempel wordt de klant automatisch geblokkeerd.
  router.put('/appointments/:id/no-show', authenticateToken, (req, res) => {
    const noShow = req.body.no_show ? 1 : 0;
    db.get('SELECT * FROM appointments WHERE id = ?', [req.params.id], (err, apt) => {
      if (err) return res.status(500).json({ success: false, error: 'Database fout' });
      if (!apt) return res.status(404).json({ success: false, error: 'Afspraak niet gevonden' });
      db.run('UPDATE appointments SET no_show = ? WHERE id = ?', [noShow, apt.id], (err2) => {
        if (err2) return res.status(500).json({ success: false, error: 'Opslaan mislukt' });
        countNoShows(db, apt.phone, apt.email, apt.name, (err3, count) => {
          if (err3) return res.status(500).json({ success: false, error: 'Database fout' });
          if (!noShow) return res.json({ success: true, data: { noShowCount: count, blocked: false, newlyBlocked: false } });

          db.get("SELECT content FROM home_content WHERE section = 'noshow_block_threshold'", (err4, row) => {
            const threshold = Math.max(1, parseInt((row && row.content) || '2', 10) || 2);
            const phone = normalizePhone(apt.phone);
            const email = normalizeEmail(apt.email);
            findBlocked(db, phone, email, apt.name, (err5, existing) => {
              if (err5) return res.status(500).json({ success: false, error: 'Database fout' });
              if (existing || count < threshold || (!phone && !email)) {
                return res.json({ success: true, data: { noShowCount: count, threshold, blocked: !!existing, newlyBlocked: false } });
              }
              db.run(
                'INSERT INTO blocked_customers (name, phone, email, reason) VALUES (?, ?, ?, ?)',
                [apt.name || '', phone, email, `Automatisch: ${count}x niet verschenen`],
                (err6) => {
                  if (err6) return res.status(500).json({ success: false, error: 'Blokkeren mislukt' });
                  res.json({ success: true, data: { noShowCount: count, threshold, blocked: true, newlyBlocked: true } });
                }
              );
            });
          });
        });
      });
    });
  });

  // Lijst geblokkeerde klanten, met hun aantal no-shows
  router.get('/blocked', authenticateToken, (req, res) => {
    db.all('SELECT * FROM blocked_customers ORDER BY created_at DESC', (err, blocked) => {
      if (err) return res.status(500).json({ success: false, error: 'Ophalen mislukt' });
      db.all('SELECT name, phone, email FROM appointments WHERE no_show = 1', (err2, noShows) => {
        if (err2) return res.status(500).json({ success: false, error: 'Ophalen mislukt' });
        const data = (blocked || []).map(b => ({
          ...b,
          no_show_count: (noShows || []).filter(r => sameCustomer(r, b.phone, b.email, b.name)).length,
        }));
        res.json({ success: true, data });
      });
    });
  });

  // Handmatig blokkeren
  router.post('/blocked', authenticateToken, (req, res) => {
    const phone = normalizePhone(req.body.phone);
    const email = normalizeEmail(req.body.email);
    const name = String(req.body.name || '').trim();
    if (!phone && !email) {
      return res.status(400).json({ success: false, error: 'Vul een telefoonnummer of e-mailadres in' });
    }
    findBlocked(db, phone, email, name, (err, existing) => {
      if (err) return res.status(500).json({ success: false, error: 'Database fout' });
      if (existing) return res.status(409).json({ success: false, error: 'Deze klant is al geblokkeerd' });
      db.run(
        'INSERT INTO blocked_customers (name, phone, email, reason) VALUES (?, ?, ?, ?)',
        [name, phone, email, String(req.body.reason || 'Handmatig geblokkeerd').trim()],
        function (err2) {
          if (err2) return res.status(500).json({ success: false, error: 'Blokkeren mislukt' });
          res.status(201).json({ success: true, data: { id: this.lastID } });
        }
      );
    });
  });

  // Deblokkeren
  router.delete('/blocked/:id', authenticateToken, (req, res) => {
    db.run('DELETE FROM blocked_customers WHERE id = ?', [req.params.id], function (err) {
      if (err) return res.status(500).json({ success: false, error: 'Deblokkeren mislukt' });
      if (this.changes === 0) return res.status(404).json({ success: false, error: 'Niet gevonden' });
      res.json({ success: true });
    });
  });

  // ========== AFSPRAAK VERPLAATSEN ==========

  router.post('/appointments/:id/move', authenticateToken, (req, res) => {
    const { target_barber_name, date, time } = req.body;
    if (!target_barber_name) return res.status(400).json({ success: false, error: 'Doelkapper is verplicht' });

    db.get('SELECT * FROM appointments WHERE id = ? AND status = "active"', [req.params.id], (err, apt) => {
      if (err || !apt) return res.status(404).json({ success: false, error: 'Afspraak niet gevonden' });

      const targetDate = date || apt.date;
      const targetTime = time || apt.time;

      db.get('SELECT * FROM appointments WHERE date=? AND time=? AND barber_name=? AND status="active" AND id!=?',
        [targetDate, targetTime, target_barber_name, req.params.id], (err2, existing) => {
          if (err2) return res.status(500).json({ success: false, error: 'Database fout' });
          if (existing) return res.status(409).json({ success: false, error: 'Tijdstip is al bezet' });

          db.run('UPDATE appointments SET barber_name=?, date=?, time=? WHERE id=?',
            [target_barber_name, targetDate, targetTime, req.params.id], function(err3) {
              if (err3) return res.status(500).json({ success: false, error: 'Verplaatsen mislukt' });
              res.json({ success: true, message: 'Afspraak verplaatst' });
            });
        });
    });
  });

  // ========== HANDMATIGE AFSPRAAK AANMAKEN (admin) ==========

  router.post('/appointments', authenticateToken, (req, res) => {
    const { name, email, phone, service, barber_name, date, time, notes } = req.body;
    if (!name || !service || !barber_name || !date || !time) {
      return res.status(400).json({ success: false, error: 'Naam, behandeling, kapper, datum en tijd zijn verplicht' });
    }

    // Admin mag buiten de publieke regels boeken (pauze, weken vooruit, zonder e-mail),
    // maar niet overlappen met een bestaande afspraak van dezelfde kapper.
    const toMin = (t) => { const p = t.split(':'); return parseInt(p[0]) * 60 + parseInt(p[1]); };
    const newStart = toMin(time);
    const newEnd = newStart + blockMinutes(getDurationByKey(service, 30));

    db.all('SELECT time, treatment FROM appointments WHERE date=? AND barber_name=? AND status="active"',
      [date, barber_name], (err, rows) => {
        if (err) return res.status(500).json({ success: false, error: 'Database fout' });
        const clash = (rows || []).find(r => {
          const s = toMin(r.time);
          return newStart < s + blockMinutes(getDurationByKey(r.treatment || '', 30)) && newEnd > s;
        });
        if (clash) return res.status(409).json({ success: false, error: 'Dit tijdstip overlapt met een bestaande afspraak om ' + clash.time });

        db.get('SELECT id FROM barbers WHERE name = ?', [barber_name], (err2, barber) => {
          const bid = (!err2 && barber) ? barber.id : null;
          db.run(
            'INSERT INTO appointments (barberId, barber_name, name, email, phone, treatment, date, time, notes, status, created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
            [bid, barber_name, name, email||'', phone||'', service, date, time, notes||'', 'active', 'admin'],
            function(err3) {
              if (err3) return res.status(500).json({ success: false, error: 'Aanmaken mislukt' });
              // Bevestigingsmail naar de klant (als er een e-mailadres is), tenzij de admin dat uitvinkt
              const confirmationSent = Boolean(email) && req.body.send_confirmation !== false;
              if (confirmationSent) {
                sendBookingConfirmation({ id: this.lastID, name, email, treatment: service, barber_name, date, time, notes });
              }
              res.status(201).json({ success: true, data: { id: this.lastID, confirmationSent } });
            });
        });
      });
  });


  // ========== KAPPER BEHEER ==========

  // GET /api/admin/barbers - alle kappers
  router.get('/barbers', authenticateToken, (req, res) => {
    db.all('SELECT id, name, display_name, is_active, created_at FROM barbers ORDER BY display_name ASC', (err, rows) => {
      if (err) return res.status(500).json({ success: false, error: 'Kappers ophalen mislukt' });
      res.json({ success: true, data: rows || [] });
    });
  });

  // POST /api/admin/barbers - nieuwe kapper
  router.post('/barbers', authenticateToken, (req, res) => {
    const { name, display_name } = req.body;
    if (!name || !display_name) {
      return res.status(400).json({ success: false, error: 'Naam (key) en weergavenaam zijn verplicht' });
    }
    db.get('SELECT id FROM barbers WHERE name = ?', [name], (err, existing) => {
      if (err) return res.status(500).json({ success: false, error: 'Database fout' });
      if (existing) return res.status(409).json({ success: false, error: 'Kapper met deze key bestaat al' });
      db.run('INSERT INTO barbers (name, display_name, is_active) VALUES (?, ?, 1)',
        [name, display_name],
        function(err2) {
          if (err2) return res.status(500).json({ success: false, error: 'Aanmaken mislukt' });
          res.status(201).json({ success: true, data: { id: this.lastID, name, display_name, is_active: 1 } });
        }
      );
    });
  });

  // PUT /api/admin/barbers/:name - kapper bijwerken
  router.put('/barbers/:name', authenticateToken, (req, res) => {
    const { display_name, is_active } = req.body;
    db.run('UPDATE barbers SET display_name=?, is_active=? WHERE name=?',
      [display_name, is_active !== undefined ? (is_active ? 1 : 0) : 1, req.params.name],
      function(err) {
        if (err) return res.status(500).json({ success: false, error: 'Bijwerken mislukt' });
        if (this.changes === 0) return res.status(404).json({ success: false, error: 'Kapper niet gevonden' });
        res.json({ success: true, message: 'Kapper bijgewerkt' });
      }
    );
  });

  // DELETE /api/admin/barbers/:name - kapper verwijderen
  router.delete('/barbers/:name', authenticateToken, (req, res) => {
    const { name } = req.params;
    db.get('SELECT COUNT(*) as cnt FROM appointments WHERE barber_name=? AND status="active"', [name], (err, row) => {
      if (err) return res.status(500).json({ success: false, error: 'Database fout' });
      if (row && row.cnt > 0) {
        return res.status(400).json({ success: false, error: 'Deze kapper heeft nog ' + row.cnt + ' actieve afspraken. Zet eerst de status op inactief.' });
      }
      db.run('DELETE FROM barbers WHERE name=?', [name], function(err2) {
        if (err2) return res.status(500).json({ success: false, error: 'Verwijderen mislukt' });
        if (this.changes === 0) return res.status(404).json({ success: false, error: 'Kapper niet gevonden' });
        res.json({ success: true, message: 'Kapper verwijderd' });
      });
    });
  });

  // ========== ALLE AFSPRAKEN (inclusief geannuleerd) ==========
  router.get('/appointments/all', authenticateToken, (req, res) => {
    const { date } = req.query;
    let query = "SELECT *, treatment as service FROM appointments WHERE status != 'deleted'";
    const params = [];
    if (date) {
      query += " AND date = ?";
      params.push(date);
    }
    query += " ORDER BY date ASC, time ASC";
    db.all(query, params, (err, rows) => {
      if (err) return res.status(500).json({ success: false, error: "Fout bij ophalen" });
      res.json({ success: true, data: rows || [] });
    });
  });

    // ========== FOTO BEHEER (admin) ==========

  // GET ALLE FOTO'S (admin)
  router.get('/photos', authenticateToken, (req, res) => {
    db.all('SELECT id, filename, caption, uploaded_at FROM photos ORDER BY uploaded_at DESC',
      (err, rows) => {
        if (err) return res.status(500).json({ success: false, error: 'Fotos ophalen mislukt' });
        res.json({ success: true, data: rows || [] });
      }
    );
  });

  // POST - FOTO UPLOADEN (admin)
  router.post('/photos', authenticateToken, upload.single('photo'), (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ success: false, error: 'Geen bestand geselecteerd' });
      }
      const filename = req.file.filename;
      const caption = req.body.caption || '';
      db.run(
        'INSERT INTO photos (filename, caption) VALUES (?, ?)',
        [filename, caption],
        function(err) {
          if (err) {
            console.error('Database error:', err);
            return res.status(500).json({ success: false, error: 'Foto opslaan mislukt' });
          }
          res.status(201).json({
            success: true,
            message: 'Foto succesvol geupload',
            data: { id: this.lastID, filename, caption }
          });
        }
      );
    } catch (err) {
      console.error('Upload error:', err);
      res.status(500).json({ success: false, error: 'Interne server fout' });
    }
  });

  // DELETE - FOTO VERWIJDEREN (admin)
  router.delete('/photos/:id', authenticateToken, (req, res) => {
    const { id } = req.params;
    db.get('SELECT filename FROM photos WHERE id = ?', [id], (err, row) => {
      if (err) return res.status(500).json({ success: false, error: 'Database fout' });
      if (!row) return res.status(404).json({ success: false, error: 'Foto niet gevonden' });

      db.run('DELETE FROM photos WHERE id = ?', [id], function(err2) {
        if (err2) return res.status(500).json({ success: false, error: 'Verwijderen mislukt' });
        // Verwijder ook het bestand van de schijf (niet-blockend)
        const fs = require('fs');
        const filePath = path.join(PHOTOS_DIR, path.basename(row.filename));
        fs.unlink(filePath, (unlinkErr) => {
          if (unlinkErr) console.error('Kon bestand niet verwijderen:', unlinkErr.message);
        });
        res.json({ success: true, message: 'Foto verwijderd' });
      });
    });
  });

  // ========== RAPPORTAGE ==========

    router.get('/report', authenticateToken, (req, res) => {
    const { from, to } = req.query;
    let query = 'SELECT *, treatment as service FROM appointments WHERE status = "active" AND (no_show IS NULL OR no_show = 0)';
    const params = [];

    if (from) { query += ' AND date >= ?'; params.push(from); }
    if (to) { query += ' AND date <= ?'; params.push(to); }
    query += ' ORDER BY date ASC, time ASC';

    db.all(query, params, (err, rows) => {
      if (err) return res.status(500).json({ success: false, error: 'Rapport ophalen mislukt' });

      const appointments = rows || [];
      const totalAppointments = appointments.length;

      // Haal diensten uit de database voor dynamische prijzen en namen
      db.all('SELECT * FROM services', (err2, servicesRows) => {
        const servicesList = servicesRows || [];
        const prices = {};
        const serviceNames = {};
        servicesList.forEach(s => {
          prices[s.key] = s.price;
          serviceNames[s.key] = s.name;
        });

        // Bereken omzet per service
        const perServiceMap = {};
        let totalRevenue = 0;

        appointments.forEach(r => {
          const svcKey = r.treatment || r.service;
          if (!perServiceMap[svcKey]) {
            perServiceMap[svcKey] = { name: serviceNames[svcKey] || svcKey, count: 0, revenue: 0 };
          }
          perServiceMap[svcKey].count++;
          const price = prices[svcKey] || 0;
          perServiceMap[svcKey].revenue += price;
          totalRevenue += price;
        });

        const perService = Object.values(perServiceMap);

        // Per kapper
        const perBarberMap = {};
        appointments.forEach(r => {
          const bn = r.barber_name || 'onbekend';
          if (!perBarberMap[bn]) perBarberMap[bn] = { name: bn, count: 0 };
          perBarberMap[bn].count++;
        });
        const barberDistribution = Object.values(perBarberMap);

        // Drukste dag/tijd
        let busiestDay = null;
        if (appointments.length > 0) {
          const dayCount = {};
          appointments.forEach(r => {
            if (!dayCount[r.date]) dayCount[r.date] = { date: r.date, count: 0 };
            dayCount[r.date].count++;
          });
          busiestDay = Object.values(dayCount).sort((a, b) => b.count - a.count)[0] || null;
        }

        res.json({
          success: true,
          data: {
            period: { from: from || 'begin', to: to || 'einde' },
            totalAppointments,
            totalRevenue,
            // Op verzoek van de zaak telt elke afspraak als klant (klanten = afspraken)
            uniqueCustomers: totalAppointments,
            perService,
            barberDistribution,
            busiestDay
          }
        });
      });
    });
  });

  return router;
};
