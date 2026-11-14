/**
 * Email Configuratie voor Mo&Ma Barbershop
 * 
 * LOKAAL: gelogd naar console
 * LIVE (Render): SendGrid API via HTTPS (poort 443)
 * 
 * Render Environment:
 *   SENDGRID_API_KEY = SG.xxxxx
 *   EMAIL_FROM = momakapsalon@gmail.com
 */

const https = require('https');

const SENDGRID_API_KEY = process.env.SENDGRID_API_KEY || '';
const EMAIL_FROM = process.env.EMAIL_FROM || 'momakapsalon@gmail.com';

const SHOP_ADDRESS = 'W. J. Tuijnstraat 14A, 1131 ZJ Volendam';
const SHOP_PHONE = '06-85171198';
const SHOP_WEBSITE = process.env.APP_URL || 'https://barbershopmoma.nl';

function createTransporter() {
  if (!SENDGRID_API_KEY) {
    console.warn('Geen SENDGRID_API_KEY - emails naar console');
    return {
      sendMail: async ({ to, subject }) => {
        console.log('[MOCK] To: ' + to + ' | Subject: ' + subject);
        return { messageId: 'mock-' + Date.now(), accepted: [to] };
      },
      verify: async () => true,
    };
  }

  return {
    sendMail: async ({ to, subject, html }) => {
      return new Promise((resolve, reject) => {
        const data = JSON.stringify({
          personalizations: [{ to: [{ email: to }] }],
          from: { email: EMAIL_FROM.trim() },
          subject: subject,
          content: [{ type: 'text/html', value: html }],
        });

        const options = {
          hostname: 'api.sendgrid.com',
          path: '/v3/mail/send',
          method: 'POST',
          headers: {
            Authorization: 'Bearer ' + SENDGRID_API_KEY,
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(data),
          },
          timeout: 15000,
        };

        const req = https.request(options, (res) => {
          let body = '';
          res.on('data', (c) => (body += c));
          res.on('end', () => {
            if (res.statusCode >= 200 && res.statusCode < 300) {
              resolve({ messageId: 'sg-' + Date.now(), accepted: [to] });
            } else {
              reject(new Error('SendGrid error ' + res.statusCode + ': ' + body));
            }
          });
        });

        req.on('error', (e) => reject(e));
        req.on('timeout', () => { req.destroy(); reject(new Error('Timeout')); });
        req.write(data);
        req.end();
      });
    },
    verify: async () => {
      return new Promise((resolve, reject) => {
        const req = https.get('https://api.sendgrid.com/v3/scopes', {
          headers: { Authorization: 'Bearer ' + SENDGRID_API_KEY },
        }, (r) => r.statusCode < 300 ? resolve(true) : reject(new Error('Status ' + r.statusCode)));
        req.on('error', reject);
        req.end();
      });
    },
  };
}

function confirmationHTML({ name, service, barber, date, time, price, notes, cancelLink }) {
  return '<!DOCTYPE html><html><head><meta charset="UTF-8"><style>'
    + 'body{font-family:Helvetica,Arial,sans-serif;background:#f4f4f4;margin:0;padding:0}'
    + '.c{max-width:600px;margin:0 auto;background:#fff}'
    + '.h{background:linear-gradient(135deg,#6b0f1a,#8b1523);padding:30px;text-align:center}'
    + '.h h1{color:#d4af37;margin:0;font-size:28px}'
    + '.h p{color:#fff;margin:5px 0 0;font-size:14px}'
    + '.b{padding:40px 30px}'
    + '.b h2{color:#1a1a1a;font-size:22px;text-align:center;margin:0 0 10px}'
    + '.st{color:#666;text-align:center;margin:0 0 30px;font-size:16px}'
    + '.d{background:#faf9f7;border-radius:12px;padding:25px;margin-bottom:25px}'
    + '.dr{display:flex;justify-content:space-between;padding:10px 0;border-bottom:1px solid #e8e5e0}'
    + '.dr:last-child{border:none}'
    + '.dl{color:#888;font-size:14px}'
    + '.dv{color:#1a1a1a;font-weight:600;font-size:14px;text-align:right}'
    + '.dv.p{color:#6b0f1a;font-size:18px}'
    + '.ib{background:#fff3cd;border:1px solid #ffc107;border-radius:8px;padding:15px;margin-bottom:25px}'
    + '.ib p{margin:5px 0;color:#856404;font-size:13px}'
    + '.btn{display:block;background:#6b0f1a;color:#fff;text-decoration:none;padding:14px;border-radius:8px;text-align:center;font-weight:600;margin:25px 0}'
    + '.cancel-btn{display:block;background:#dc3545;color:#fff;text-decoration:none;padding:12px;border-radius:8px;text-align:center;font-weight:600;margin:15px 0;font-size:14px}'
    + '.f{background:#f8f8f8;padding:25px 30px;text-align:center;font-size:12px;color:#999}'
    + '</style></head><body><div class="c">'
    + '<div class="h"><h1>Mo&amp;Ma</h1><p>Kapsalon &amp; Barbershop</p></div>'
    + '<div class="b">'
    + '<p style="text-align:center;font-size:48px;margin:0 0 10px;">&#10004;</p>'
    + '<h2>Afspraak Bevestigd!</h2>'
    + '<p class="st">Bedankt ' + name + '!</p>'
    + '<div class="d">'
    + '<div class="dr"><span class="dl">Behandeling</span><span class="dv">' + service + '</span></div>'
    + '<div class="dr"><span class="dl">Kapper</span><span class="dv">' + barber + '</span></div>'
    + '<div class="dr"><span class="dl">Datum</span><span class="dv">' + date + '</span></div>'
    + '<div class="dr"><span class="dl">Tijd</span><span class="dv">' + time + '</span></div>'
    + '<div class="dr"><span class="dl">Prijs</span><span class="dv p">' + (price || 'Zie website') + '</span></div>'
    + (notes ? '<div class="dr"><span class="dl">Notities</span><span class="dv">' + notes + '</span></div>' : '')
    + '</div>'
    + '<div class="ib">'
    + '<p>&#128205; ' + SHOP_ADDRESS + '</p>'
    + '<p>&#128222; <a href="tel:' + SHOP_PHONE + '" style="color:#856404;">' + SHOP_PHONE + '</a></p>'
    + '<p>&#9200; Ma-Za 08:00-18:00</p>'
    + '</div>'
    + '<p style="text-align:center;color:#888;font-size:14px;">Afspraak wijzigen? Bel <a href="tel:' + SHOP_PHONE + '" style="color:#6b0f1a;">' + SHOP_PHONE + '</a></p>'
    + (cancelLink ? '<a href="' + cancelLink + '" class="cancel-btn">&#10060; Afspraak annuleren</a>' : '')
    + '<a href="' + SHOP_WEBSITE + '" class="btn">Bezoek website</a>'
    + '</div>'
    + '<div class="f"><p><strong>Mo&amp;Ma Kapsalon</strong></p><p>' + SHOP_ADDRESS + ' &middot; ' + SHOP_PHONE + '</p><p><a href="' + SHOP_WEBSITE + '">' + SHOP_WEBSITE + '</a></p></div>'
    + '</div></body></html>';
}

function reminderHTML({ name, service, barber, date, time, cancelLink }) {
  return '<!DOCTYPE html><html><head><meta charset="UTF-8"><style>'
    + 'body{font-family:Helvetica,Arial,sans-serif;background:#f4f4f4;margin:0;padding:0}'
    + '.c{max-width:600px;margin:0 auto;background:#fff}'
    + '.h{background:linear-gradient(135deg,#6b0f1a,#8b1523);padding:30px;text-align:center}'
    + '.h h1{color:#d4af37;margin:0;font-size:28px}'
    + '.h p{color:#fff;margin:5px 0 0;font-size:14px}'
    + '.b{padding:40px 30px}'
    + '.b h2{color:#1a1a1a;font-size:22px;text-align:center;margin:0 0 10px}'
    + '.st{color:#666;text-align:center;margin:0 0 30px;font-size:16px}'
    + '.d{background:#faf9f7;border-radius:12px;padding:25px;margin-bottom:25px}'
    + '.dr{display:flex;justify-content:space-between;padding:10px 0;border-bottom:1px solid #e8e5e0}'
    + '.dr:last-child{border:none}'
    + '.dl{color:#888;font-size:14px}'
    + '.dv{color:#1a1a1a;font-weight:600;font-size:14px;text-align:right}'
    + '.ib{background:#e3f2fd;border:1px solid #90caf9;border-radius:8px;padding:15px;margin-bottom:25px}'
    + '.ib p{margin:5px 0;color:#1565c0;font-size:13px}'
    + '.cancel-btn{display:block;background:#dc3545;color:#fff;text-decoration:none;padding:12px;border-radius:8px;text-align:center;font-weight:600;margin:15px 0;font-size:14px}'
    + '.btn{display:block;background:#d4af37;color:#1a1a1a;text-decoration:none;padding:14px;border-radius:8px;text-align:center;font-weight:600;margin:25px 0}'
    + '.f{background:#f8f8f8;padding:25px 30px;text-align:center;font-size:12px;color:#999}'
    + '</style></head><body><div class="c">'
    + '<div class="h"><h1>Mo&amp;Ma</h1><p>Kapsalon &amp; Barbershop</p></div>'
    + '<div class="b">'
    + '<p style="text-align:center;font-size:48px;margin:0 0 10px;">&#9200;</p>'
    + '<h2>Morgen afspraak!</h2>'
    + '<p class="st">Hallo ' + name + ', herinnering!</p>'
    + '<div class="d">'
    + '<div class="dr"><span class="dl">Behandeling</span><span class="dv">' + service + '</span></div>'
    + '<div class="dr"><span class="dl">Kapper</span><span class="dv">' + barber + '</span></div>'
    + '<div class="dr"><span class="dl">Datum</span><span class="dv">' + date + '</span></div>'
    + '<div class="dr"><span class="dl">Tijd</span><span class="dv">' + time + '</span></div>'
    + '</div>'
    + '<div class="ib"><p>&#128205; ' + SHOP_ADDRESS + '</p><p>&#128222; ' + SHOP_PHONE + '</p></div>'
    + (cancelLink ? '<a href="' + cancelLink + '" class="cancel-btn">&#10060; Afspraak annuleren</a>' : '')
    + '<a href="' + SHOP_WEBSITE + '" class="btn">Website</a>'
    + '</div>'
    + '<div class="f"><p><strong>Mo&amp;Ma Kapsalon</strong></p><p>' + SHOP_ADDRESS + ' &middot; ' + SHOP_PHONE + '</p></div>'
    + '</div></body></html>';
}

async function sendConfirmationEmail({ email, name, service, barber, date, time, price, notes, cancelLink }) {
  if (!email) { console.log('Geen email'); return { success: false }; }
  try {
    const t = createTransporter();
    const info = await t.sendMail({
      to: email,
      subject: 'Afspraak bevestigd - Mo&Ma Kapsalon - ' + date + ' om ' + time,
      html: confirmationHTML({ name, service, barber, date, time, price, notes, cancelLink }),
    });
    console.log('Mail naar ' + email + ' (' + info.messageId + ')');
    return { success: true, messageId: info.messageId };
  } catch (e) {
    console.error('Fout: ' + e.message);
    return { success: false, error: e.message };
  }
}

async function sendReminderEmail({ email, name, service, barber, date, time, cancelLink }) {
  if (!email) return { success: false };
  try {
    const t = createTransporter();
    const info = await t.sendMail({
      to: email,
      subject: 'Herinnering: morgen ' + time + ' bij Mo&Ma Kapsalon!',
      html: reminderHTML({ name, service, barber, date, time, cancelLink }),
    });
    console.log('Reminder naar ' + email + ' (' + info.messageId + ')');
    return { success: true, messageId: info.messageId };
  } catch (e) {
    console.error('Fout: ' + e.message);
    return { success: false, error: e.message };
  }
}

// HTML-tekens escapen (namen worden door klanten zelf ingevuld)
function esc(s) {
  return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function rebookHTML({ name, weeks, bookingLink, unsubscribeLink }) {
  return '<!DOCTYPE html><html><head><meta charset="UTF-8"><style>'
    + 'body{font-family:Helvetica,Arial,sans-serif;background:#f4f4f4;margin:0;padding:0}'
    + '.c{max-width:600px;margin:0 auto;background:#fff}'
    + '.h{background:linear-gradient(135deg,#6b0f1a,#8b1523);padding:30px;text-align:center}'
    + '.h h1{color:#d4af37;margin:0;font-size:28px}'
    + '.h p{color:#fff;margin:5px 0 0;font-size:14px}'
    + '.b{padding:40px 30px;color:#333;font-size:16px;line-height:1.6}'
    + '.b h2{color:#1a1a1a;font-size:22px;text-align:center;margin:0 0 20px}'
    + '.btn{display:block;background:#6b0f1a;color:#fff !important;text-decoration:none;padding:16px;border-radius:8px;text-align:center;font-weight:600;margin:30px 0;font-size:16px}'
    + '.ib{background:#faf9f7;border-radius:8px;padding:15px;margin-top:20px;font-size:14px;color:#555}'
    + '.f{background:#f8f8f8;padding:25px 30px;text-align:center;font-size:12px;color:#999}'
    + '.f a{color:#999}'
    + '</style></head><body><div class="c">'
    + '<div class="h"><h1>Mo&amp;Ma</h1><p>Barbershop Volendam</p></div>'
    + '<div class="b">'
    + '<p style="text-align:center;font-size:48px;margin:0 0 10px;">&#9986;&#65039;</p>'
    + '<h2>Tijd voor een nieuwe knipbeurt?</h2>'
    + '<p>Hallo ' + esc(name) + ',</p>'
    + '<p>Je bent alweer ' + weeks + ' weken geleden bij ons geweest. Wil je er weer strak bij lopen? '
    + 'Plan eenvoudig online je volgende afspraak, wij staan klaar voor je!</p>'
    + '<a href="' + bookingLink + '" class="btn">Maak een afspraak</a>'
    + '<div class="ib"><p style="margin:0">&#128205; ' + SHOP_ADDRESS + '<br>&#128222; ' + SHOP_PHONE + '</p></div>'
    + '</div>'
    + '<div class="f"><p><strong>Mo&amp;Ma Barbershop</strong></p><p>' + SHOP_ADDRESS + ' &middot; ' + SHOP_PHONE + '</p>'
    + '<p>Je ontvangt deze e-mail omdat je eerder bij ons een afspraak hebt gemaakt.<br>'
    + '<a href="' + unsubscribeLink + '">Geen herinneringen meer ontvangen? Afmelden</a></p></div>'
    + '</div></body></html>';
}

// Herinnering "maak een nieuwe afspraak" na X weken zonder afspraak
async function sendRebookEmail({ email, name, weeks, bookingLink, unsubscribeLink }) {
  if (!email) return { success: false };
  try {
    const t = createTransporter();
    const info = await t.sendMail({
      to: email,
      subject: 'Tijd voor een nieuwe afspraak bij Mo&Ma?',
      html: rebookHTML({ name, weeks, bookingLink, unsubscribeLink }),
    });
    console.log('Herinnering nieuwe afspraak naar ' + email + ' (' + info.messageId + ')');
    return { success: true, messageId: info.messageId };
  } catch (e) {
    console.error('Fout herinnering nieuwe afspraak: ' + e.message);
    return { success: false, error: e.message };
  }
}

function reviewRequestHTML({ name, reviewUrl, unsubscribeLink }) {
  return '<!DOCTYPE html><html><head><meta charset="UTF-8"><style>'
    + 'body{font-family:Helvetica,Arial,sans-serif;background:#f4f4f4;margin:0;padding:0}'
    + '.c{max-width:600px;margin:0 auto;background:#fff}'
    + '.h{background:linear-gradient(135deg,#6b0f1a,#8b1523);padding:30px;text-align:center}'
    + '.h h1{color:#d4af37;margin:0;font-size:28px}'
    + '.h p{color:#fff;margin:5px 0 0;font-size:14px}'
    + '.b{padding:40px 30px;color:#333;font-size:16px;line-height:1.6}'
    + '.b h2{color:#1a1a1a;font-size:22px;text-align:center;margin:0 0 20px}'
    + '.stars{text-align:center;font-size:32px;color:#d4af37;letter-spacing:4px;margin:10px 0 0}'
    + '.btn{display:block;background:#d4af37;color:#1a1a1a !important;text-decoration:none;padding:16px;border-radius:8px;text-align:center;font-weight:700;margin:20px 0 30px;font-size:16px}'
    + '.fb{background:#faf9f7;border-radius:8px;padding:18px;font-size:15px;color:#555}'
    + '.f{background:#f8f8f8;padding:25px 30px;text-align:center;font-size:12px;color:#999}'
    + '.f a{color:#999}'
    + '</style></head><body><div class="c">'
    + '<div class="h"><h1>Mo&amp;Ma</h1><p>Barbershop Volendam</p></div>'
    + '<div class="b">'
    + '<h2>Bedankt voor je bezoek!</h2>'
    + '<p>Hallo ' + esc(name) + ',</p>'
    + '<p>Fijn dat je bij ons was. We hopen dat je tevreden bent met het resultaat!</p>'
    + (reviewUrl
      ? '<p>Zou je ons willen helpen met een korte review op Google? Het kost je maar een minuutje en het helpt ons enorm.</p>'
        + '<p class="stars">&#9733;&#9733;&#9733;&#9733;&#9733;</p>'
        + '<a href="' + esc(reviewUrl) + '" class="btn">Laat een review achter op Google</a>'
      : '')
    + '<div class="fb"><strong>Tips of feedback?</strong><br>We horen graag wat je ervan vond en wat we nog beter kunnen doen. '
    + 'Antwoord gewoon op deze e-mail of bel ons op ' + SHOP_PHONE + '.</div>'
    + '</div>'
    + '<div class="f"><p><strong>Mo&amp;Ma Barbershop</strong></p><p>' + SHOP_ADDRESS + ' &middot; ' + SHOP_PHONE + '</p>'
    + '<p>Je ontvangt deze e-mail omdat je een afspraak bij ons had.<br>'
    + '<a href="' + unsubscribeLink + '">Geen e-mails meer ontvangen? Afmelden</a></p></div>'
    + '</div></body></html>';
}

// Na de afspraak: vraag om feedback en een Google-review
async function sendReviewRequestEmail({ email, name, reviewUrl, unsubscribeLink }) {
  if (!email) return { success: false };
  try {
    const t = createTransporter();
    const info = await t.sendMail({
      to: email,
      subject: 'Bedankt voor je bezoek aan Mo&Ma! Hoe vond je het?',
      html: reviewRequestHTML({ name, reviewUrl, unsubscribeLink }),
    });
    console.log('Reviewverzoek naar ' + email + ' (' + info.messageId + ')');
    return { success: true, messageId: info.messageId };
  } catch (e) {
    console.error('Fout reviewverzoek: ' + e.message);
    return { success: false, error: e.message };
  }
}

async function verifyEmailConfig() {
  if (!SENDGRID_API_KEY) { console.warn('Geen key'); return false; }
  try {
    await createTransporter().verify();
    console.log('SendGrid OK');
    return true;
  } catch (e) {
    console.error('Fout: ' + e.message);
    return false;
  }
}

module.exports = { sendConfirmationEmail, sendReminderEmail, sendRebookEmail, sendReviewRequestEmail, verifyEmailConfig };
