const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const bcrypt = require('bcryptjs');

const DATA_DIR = process.env.FLY_VM ? '/app/data' : __dirname;
const dbPath = path.join(DATA_DIR, 'database.sqlite');
const db = new sqlite3.Database(dbPath);

// Enable WAL mode for better performance
db.run('PRAGMA journal_mode=WAL');
db.run('PRAGMA foreign_keys=ON');

// Initialize database tables
db.serialize(() => {
  console.log('🔧 Initializing database...');

  // Barbers table
  db.run(`CREATE TABLE IF NOT EXISTS barbers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT UNIQUE NOT NULL,
    display_name TEXT NOT NULL,
    is_active INTEGER DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  // Appointments table
  db.run(`CREATE TABLE IF NOT EXISTS appointments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    barberId INTEGER,
    barber_name TEXT NOT NULL,
    name TEXT NOT NULL,
    email TEXT,
    phone TEXT,
    treatment TEXT NOT NULL,
    date TEXT NOT NULL,
    time TEXT NOT NULL,
    notes TEXT DEFAULT '',
    status TEXT DEFAULT 'active',
    created_by TEXT DEFAULT 'public',
    reminder_sent INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (barberId) REFERENCES barbers(id)
  )`);

  // Admin table
  db.run(`CREATE TABLE IF NOT EXISTS admin (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE NOT NULL,
    passwordHash TEXT NOT NULL,
    role TEXT DEFAULT 'admin',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  // Services table (beheerbare diensten)
  db.run(`CREATE TABLE IF NOT EXISTS services (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    key TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    duration INTEGER DEFAULT 30,
    price DECIMAL(6,2) DEFAULT 0,
    description TEXT DEFAULT '',
    is_active INTEGER DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  // Barber absences table (afwezigheid)
  db.run(`CREATE TABLE IF NOT EXISTS barber_absences (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    barber_name TEXT NOT NULL,
    date TEXT NOT NULL,
    start_time TEXT,
    end_time TEXT,
    reason TEXT DEFAULT '',
    is_full_day INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(barber_name, date, start_time)
  )`);

  // Password reset tokens table
  db.run(`CREATE TABLE IF NOT EXISTS password_reset_tokens (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    admin_id INTEGER NOT NULL,
    token TEXT UNIQUE NOT NULL,
    expires_at DATETIME NOT NULL,
    used INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (admin_id) REFERENCES admin(id)
  )`);

  // Home content table (editbare teksten)
  db.run(`CREATE TABLE IF NOT EXISTS home_content (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    section TEXT UNIQUE NOT NULL,
    content TEXT DEFAULT '',
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  // Photos table
  db.run(`CREATE TABLE IF NOT EXISTS photos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    filename TEXT UNIQUE NOT NULL,
    caption TEXT DEFAULT '',
    uploaded_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

    // Cancellation tokens table
  db.run(`CREATE TABLE IF NOT EXISTS cancellation_tokens (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    appointment_id INTEGER NOT NULL,
    token TEXT UNIQUE NOT NULL,
    used INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (appointment_id) REFERENCES appointments(id)
  )`);

  // Waitlist table (wachtlijst voor volle dagen)
  db.run(`CREATE TABLE IF NOT EXISTS waitlist (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT,
    phone TEXT NOT NULL,
    preferred_barber TEXT,
    preferred_service TEXT,
    preferred_date TEXT,
    notes TEXT DEFAULT '',
    status TEXT DEFAULT 'waiting',
    contacted INTEGER DEFAULT 0,
    contacted_at DATETIME,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  // Categorie en volgorde van diensten (voor tarievenpagina en online boeken)
  db.run("ALTER TABLE services ADD COLUMN category TEXT DEFAULT 'overige'", (err) => {
    if (err && !err.message.includes('duplicate column')) console.error('Kon category kolom niet toevoegen:', err.message);
  });
  db.run('ALTER TABLE services ADD COLUMN sort_order INTEGER DEFAULT 100', (err) => {
    if (err && !err.message.includes('duplicate column')) console.error('Kon sort_order kolom niet toevoegen:', err.message);
  });
  // Eenmalig: bestaande diensten in hun huidige categorie en volgorde zetten (stond eerder vast in de code)
  db.get("SELECT content FROM home_content WHERE section = 'service_categories_migrated'", (err, row) => {
    if (err || row) return;
    const initial = {
      heren: ['knippen-stylen', 'knippen-baard', 'senioren', 'tondeuse'],
      baard: ['baard', 'baard-nek'],
      jong: ['jong-tm11', 'jong-12-13'],
      overige: ['wassen', 'ontharen-wax', 'wenkbrauwen'],
    };
    for (const [category, keys] of Object.entries(initial)) {
      keys.forEach((key, i) => db.run('UPDATE services SET category = ?, sort_order = ? WHERE key = ?', [category, i, key]));
    }
    db.run("INSERT OR REPLACE INTO home_content (section, content) VALUES ('service_categories_migrated', '1')",
      () => console.log('✅ Diensten ingedeeld in categorieën'));
  });

  // Geblokkeerde klanten (mogen niet online boeken). phone/email genormaliseerd opgeslagen.
  db.run(`CREATE TABLE IF NOT EXISTS blocked_customers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT DEFAULT '',
    phone TEXT DEFAULT '',
    email TEXT DEFAULT '',
    reason TEXT DEFAULT '',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  // Afwezigheid over meerdere dagen: van (date, start_time) t/m (end_date, end_time). Leeg end_date = één dag.
  db.run('ALTER TABLE barber_absences ADD COLUMN end_date TEXT', (err) => {
    if (err && !err.message.includes('duplicate column')) console.error('Kon end_date kolom niet toevoegen:', err.message);
  });

  // Review-/feedbackverzoek na de afspraak: 1 = verstuurd
  db.run('ALTER TABLE appointments ADD COLUMN review_request_sent INTEGER DEFAULT 0', (err) => {
    if (err && !err.message.includes('duplicate column')) console.error('Kon review_request_sent kolom niet toevoegen:', err.message);
  });

  // Verstuurde herinneringen "maak een nieuwe afspraak": max. één per klant per laatste bezoek
  db.run(`CREATE TABLE IF NOT EXISTS rebook_reminders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_key TEXT NOT NULL,
    email TEXT NOT NULL,
    last_visit_date TEXT NOT NULL,
    sent_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(customer_key, last_visit_date)
  )`);

  // Klanten die zich hebben afgemeld voor herinneringsmails (e-mail genormaliseerd)
  db.run(`CREATE TABLE IF NOT EXISTS email_optouts (
    email TEXT PRIMARY KEY,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  // No-show (klant niet verschenen) per afspraak
  db.run('ALTER TABLE appointments ADD COLUMN no_show INTEGER DEFAULT 0', (err) => {
    if (err && !err.message.includes('duplicate column')) console.error('Kon no_show kolom niet toevoegen:', err.message);
  });

  // Pauzes per kapper (terugkerend; days = weekdagen 0=zo..6=za, komma-gescheiden)
  db.run(`CREATE TABLE IF NOT EXISTS barber_breaks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    barber_name TEXT NOT NULL,
    start_time TEXT NOT NULL,
    end_time TEXT NOT NULL,
    days TEXT DEFAULT '1,2,3,4,5,6',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  // Insert default services if table is empty
  db.get('SELECT COUNT(*) as count FROM services', (err, row) => {
    if (err) return;
    if (row.count === 0) {
      const insert = db.prepare('INSERT OR IGNORE INTO services (key, name, duration, price, description, category, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?)');
      insert.run('knippen-stylen', 'Knippen + stylen (wax)', 30, 26.00, 'Knippen en stylen met wax', 'heren', 0);
      insert.run('knippen-baard', 'Knippen + baard stylen/scheren', 45, 35.00, 'Knippen en baard verzorging', 'heren', 1);
      insert.run('senioren', 'Senioren 65+ knippen + stylen', 30, 22.00, 'Knippen en stylen voor senioren', 'heren', 2);
      insert.run('tondeuse', 'Alles één lengte/kaalscheren', 20, 18.00, 'Tondeuse of kaalscheren', 'heren', 3);
      insert.run('baard', 'Baard stylen of scheren', 20, 17.50, 'Baard verzorging', 'baard', 0);
      insert.run('baard-nek', 'Baard + neklijnen bijwerken', 25, 20.00, 'Baard en nek trimmen', 'baard', 1);
      insert.run('jong-tm11', 'Jongens t/m 11 jaar', 20, 18.00, 'Kinderen t/m 11 jaar', 'jong', 0);
      insert.run('jong-12-13', 'Jongens 12-13 jaar', 25, 20.00, 'Jongeren 12-13 jaar', 'jong', 1);
      insert.finalize();
      console.log('✅ Default services created');
    }
  });

  // Insert default barbers if not exist
  db.get('SELECT COUNT(*) as count FROM barbers', (err, row) => {
    if (err) {
      console.error('❌ Error checking barbers:', err);
      return;
    }
    if (row.count === 0) {
      const insert = db.prepare('INSERT OR IGNORE INTO barbers (name, display_name) VALUES (?, ?)');
      insert.run('mo', 'Mo');
      insert.run('ma', 'Ma');
      insert.run('third', 'Derde kapper');
      insert.finalize();
      console.log('✅ Default barbers created: Mo, Ma, Derde kapper');
    } else {
      console.log(`ℹ️  ${row.count} barbers already exist`);
    }
  });


  // Home content table for editable page texts
  db.run(`CREATE TABLE IF NOT EXISTS home_content (
    section TEXT PRIMARY KEY,
    content TEXT,
    updated_at TEXT DEFAULT (datetime('now'))
  )`);

  // Seed default home content values
  const seedHomeContent = [
    ["hero_title", "Jouw Stijl, Ons Vakmanschap"],
    ["hero_subtitle", "In onze barbershop in het mooie centrum van Volendam kunnen mannen van jong tot oud terecht voor het knippen en stylen van hun haar. Ook voor uw baard en snor bent u bij ons aan het juiste adres."],
    ["welcome_title", "Welkom bij Barbershop Mo&Ma"],
    ["welcome_text", "In onze barbershop in het mooie centrum van Volendam kunnen mannen van jong tot oud terecht voor het knippen en stylen van hun haar. Ook voor uw baard en snor bent u bij ons aan het juiste adres."],
    ["opening_hours_title", "Openingstijden"],
    ["opening_ma", "10:00 - 18:00"],
    ["opening_di_vr", "09:00 - 18:00"],
    ["opening_za", "08:00 - 17:00"],
    ["opening_zo", "Gesloten"],
        ["opening_afspraak", "Ma, Di, Vr, Za: uitsluitend op afspraak"],
    ["opening_inloop", "Wo, Do: Inloop"],
    ["booking_weeks_ahead", "8"],
    ["maintenance_mode", "0"],
    ["noshow_block_threshold", "2"],
    ["rebook_enabled", "0"],
    ["rebook_weeks", "4"],
    ["review_enabled", "0"],
    ["review_google_url", ""],
    ["review_delay_hours", "2"],
    ["review_interval_days", "90"],
    ["break_enabled", "0"],
    ["break_start", "12:30"],
    ["break_end", "13:00"],
    ["quality_text", "Bij Mo&Ma staan kwaliteit en service voorop. Alle behandelingen worden uitgevoerd met professionele producten."],
    ["about_title", "Over Ons"],
    ["about_text", "Welkom bij Barbershop Mo & Ma, dé plek in Volendam voor de beste herenkapsels en baardverzorging. Wij, Mo en Ma, zijn gepassioneerde barbiers met jarenlange ervaring in het vak. Onze missie is om elke klant een unieke en persoonlijke ervaring te bieden, waarbij kwaliteit en klanttevredenheid voorop staan.\n\nBij Barbershop Mo & Ma geloven we in het creëren van een vriendelijke sfeer waar iedereen zich welkom voelt en waar altijd een bakje koffie voor u klaar staat. Of je nu komt voor een klassieke scheerbeurt, een trendy kapsel of een uitgebreide baardbehandeling, wij zorgen ervoor dat je er altijd op je best uitziet.\n\nKom langs bij Barbershop Mo & Ma en ervaar zelf waarom wij de favoriete barbershop van Edam-Volendam zijn en laat ons je helpen om je look naar een hoger niveau te tillen."]
  ];
    for (const [section, content] of seedHomeContent) {
    db.run("INSERT OR IGNORE INTO home_content (section, content) VALUES (?, ?)", [section, content]);
  }

  // Migratie: oudere databases hadden alleen de waarde (zonder de dagen).
  // Zet deze om naar de volledige regel, zodat dagen + waarde samen beheerbaar zijn.
  db.run(
    "UPDATE home_content SET content = 'Ma, Di, Vr, Za: ' || content WHERE section = 'opening_afspraak' AND content NOT LIKE '%:%'",
    (err) => { if (err) console.error('Migratie opening_afspraak mislukt:', err); }
  );
  db.run(
    "UPDATE home_content SET content = 'Wo, Do: ' || content WHERE section = 'opening_inloop' AND content NOT LIKE '%:%'",
    (err) => { if (err) console.error('Migratie opening_inloop mislukt:', err); }
  );

  // Migratie: de oude gezamenlijke pauze (break_enabled/start/end) omzetten naar
  // een pauze per kapper. Gebeurt één keer; daarna wordt de oude pauze uitgezet.
  db.all("SELECT section, content FROM home_content WHERE section IN ('break_enabled','break_start','break_end','breaks_migrated')", (err, rows) => {
    if (err) return console.error('Pauze-migratie mislukt:', err);
    const cfg = {};
    (rows || []).forEach(r => { cfg[r.section] = r.content; });
    if (cfg.breaks_migrated === '1') return;
    const enabled = cfg.break_enabled === '1' || cfg.break_enabled === 'true';
    const finish = () => {
      db.run("INSERT OR REPLACE INTO home_content (section, content) VALUES ('breaks_migrated', '1')");
      db.run("UPDATE home_content SET content = '0' WHERE section = 'break_enabled'");
    };
    if (!enabled || !cfg.break_start || !cfg.break_end) return finish();
    db.all('SELECT name FROM barbers', (err2, barbers) => {
      if (err2) return console.error('Pauze-migratie mislukt:', err2);
      const insert = db.prepare('INSERT INTO barber_breaks (barber_name, start_time, end_time) VALUES (?, ?, ?)');
      (barbers || []).forEach(b => insert.run(b.name, cfg.break_start, cfg.break_end));
      insert.finalize(() => {
        finish();
        console.log('✅ Gezamenlijke pauze omgezet naar pauze per kapper');
      });
    });
  });

  // Maak alleen een admin aan als er nog GEEN enkele admin bestaat (nieuwe database).
  // Een bestaand account wordt NIET overschreven, zodat een gewijzigde gebruikersnaam/wachtwoord behouden blijft.
  // (Niet op de naam 'admin' controleren: na het wijzigen van de gebruikersnaam zou er anders
  //  bij een herstart een tweede account 'admin' met het standaardwachtwoord bijkomen.)
  // Startwachtwoord voor een nieuwe database: ADMIN_PASSWORD (env), anders de oude standaard.
  db.get('SELECT COUNT(*) as count FROM admin', (err, row) => {
    if (err) {
      console.error('❌ Error checking admin:', err);
      return;
    }
    if (row.count === 0) {
      const initialPassword = process.env.ADMIN_PASSWORD || 'Barber123!';
      const adminPasswordHash = bcrypt.hashSync(initialPassword, 10);
      db.run('INSERT INTO admin (username, passwordHash, role) VALUES (?, ?, ?)',
        ['admin', adminPasswordHash, 'admin'],
        (err) => {
          if (err) {
            console.error('❌ Error creating admin user:', err);
          } else {
            console.log('✅ Admin user created (username: admin) - wijzig het wachtwoord direct na inloggen');
          }
        }
      );
    } else {
      console.log('ℹ️  Admin user exists');
    }
  });

  console.log('✅ Database initialization complete');
});

module.exports = db;
