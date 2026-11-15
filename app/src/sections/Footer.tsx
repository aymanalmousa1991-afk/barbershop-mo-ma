import { Instagram, Facebook, MessageCircle, MapPin, Phone, Mail } from 'lucide-react';
import { useHomeContent } from '@/hooks/useHomeContent';

interface FooterProps {
  onNavigate: (page: string) => void;
}

const socials = [
  { href: 'https://www.instagram.com/barbershopmo_ma/', label: 'Instagram', Icon: Instagram },
  {
    href: 'https://www.facebook.com/people/Barbershop-Mo-Ma/100023827575021/?mibextid=wwXIfr&rdid=tOPPgZTp2hP5Yo7q&share_url=https%3A%2F%2Fwww.facebook.com%2Fshare%2F14iDtCwZp1P%2F%3Fmibextid%3DwwXIfr',
    label: 'Facebook',
    Icon: Facebook,
  },
  { href: 'https://wa.me/31685171198', label: 'WhatsApp', Icon: MessageCircle },
];

const links = [
  { id: 'home', label: 'Home' },
  { id: 'about', label: 'Over ons' },
  { id: 'services', label: 'Tarieven' },
  { id: 'photos', label: "Foto's" },
  { id: 'booking', label: 'Afspraak maken' },
  { id: 'contact', label: 'Contact' },
];

export function Footer({ onNavigate }: FooterProps) {
  const { content } = useHomeContent();
  const hours = [
    ['Maandag', content.opening_ma || '10:00 - 18:00'],
    ['Di t/m vr', content.opening_di_vr || '09:00 - 18:00'],
    ['Zaterdag', content.opening_za || '08:00 - 17:00'],
    ['Zondag', content.opening_zo || 'Gesloten'],
  ];
  const heading = 'text-white font-semibold mb-4 logo-font text-lg';
  const linkClass = 'hover:text-[#d4af37] transition-colors focus-visible:outline-none focus-visible:text-[#d4af37] focus-visible:underline';

  return (
    <footer className="w-full bg-[#1a1a1a] text-stone-400">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-4">
          {/* Merk + socials */}
          <div>
            <button
              onClick={() => onNavigate('home')}
              className="flex items-center gap-1 hover:opacity-90 transition-opacity"
              aria-label="Barbershop Mo&Ma – naar de homepagina"
            >
              <span className="logo-font text-xl text-white">Barbershop</span>
              <span className="logo-font text-2xl text-white">Mo</span>
              <span className="logo-font-italic text-lg text-[#d4af37]">&</span>
              <span className="logo-font text-2xl text-white">Ma</span>
            </button>
            <p className="mt-3 text-sm leading-relaxed">Dé mannenkapper van Edam-Volendam voor knippen, stylen en baardverzorging.</p>
            <div className="flex gap-3 mt-5">
              {socials.map(({ href, label, Icon }) => (
                <a
                  key={label}
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`${label} (opent in nieuw venster)`}
                  className="w-11 h-11 bg-[#6b0f1a] rounded-full flex items-center justify-center hover:bg-[#8b1523] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4af37]"
                >
                  <Icon className="h-5 w-5 text-white" aria-hidden="true" />
                </a>
              ))}
            </div>
          </div>

          {/* Menu */}
          <nav aria-label="Footer">
            <h2 className={heading}>Menu</h2>
            <ul className="space-y-2 text-sm">
              {links.map(l => (
                <li key={l.id}>
                  <button onClick={() => onNavigate(l.id)} className={linkClass + ' py-1'}>{l.label}</button>
                </li>
              ))}
            </ul>
          </nav>

          {/* Contact */}
          <div>
            <h2 className={heading}>Contact</h2>
            <ul className="space-y-3 text-sm">
              <li className="flex gap-3">
                <MapPin className="h-5 w-5 text-[#d4af37] flex-shrink-0" aria-hidden="true" />
                <span>W. J. Tuijnstraat 14A<br />1131 ZJ Volendam</span>
              </li>
              <li className="flex gap-3">
                <Phone className="h-5 w-5 text-[#d4af37] flex-shrink-0" aria-hidden="true" />
                <a href="tel:0685171198" className={linkClass}>06-85171198</a>
              </li>
              <li className="flex gap-3">
                <Mail className="h-5 w-5 text-[#d4af37] flex-shrink-0" aria-hidden="true" />
                <a href="mailto:info@barbershopmo-ma.nl" className={linkClass + ' break-all'}>info@barbershopmo-ma.nl</a>
              </li>
            </ul>
          </div>

          {/* Openingstijden */}
          <div>
            <h2 className={heading}>{content.opening_hours_title || 'Openingstijden'}</h2>
            <dl className="space-y-2 text-sm">
              {hours.map(([day, time]) => (
                <div key={day} className="flex justify-between gap-4">
                  <dt>{day}</dt>
                  <dd className="text-stone-200 tabular-nums">{time}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-4 text-xs leading-relaxed">
              {content.opening_afspraak || 'Ma, Di, Vr, Za: uitsluitend op afspraak'}<br />
              {content.opening_inloop || 'Wo, Do: Inloop'}
            </p>
          </div>
        </div>
      </div>

      {/* Onderbalk */}
      <div className="border-t border-stone-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
          <div className="flex flex-col sm:flex-row justify-between items-center gap-2 text-xs">
            <p>&copy; {new Date().getFullYear()} Barbershop Mo&amp;Ma. Alle rechten voorbehouden.</p>
            <div className="flex items-center gap-4">
              <button onClick={() => onNavigate('privacy')} className={linkClass}>Privacybeleid</button>
              <span>KvK: 83317619</span>
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
}
