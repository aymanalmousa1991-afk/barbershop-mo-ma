import { Calendar, Phone, Wrench } from 'lucide-react';

// Zolang deze site gesloten is, boeken klanten via de bestaande website
const BOOKING_URL = 'https://www.barbershopmo-ma.nl/maak-afspraak';

// Wat klanten zien zolang de website tijdelijk gesloten is (Admin > Instellingen > Boekingen)
export function MaintenancePage() {
  return (
    <main className="min-h-screen bg-[#1a1a1a] text-white flex items-center justify-center px-4 py-12">
      <div className="max-w-lg text-center">
        <p className="text-3xl sm:text-4xl mb-8">
          <span className="logo-font">Barbershop Mo</span>
          <span className="logo-font-italic text-[#d4af37]">&amp;</span>
          <span className="logo-font">Ma</span>
        </p>
        <div className="w-16 h-16 mx-auto mb-6 rounded-full bg-[#6b0f1a] flex items-center justify-center">
          <Wrench className="h-7 w-7 text-[#d4af37]" aria-hidden="true" />
        </div>
        <h1 className="text-2xl sm:text-3xl font-bold mb-4 logo-font [text-wrap:balance]">We werken aan onze nieuwe website</h1>
        <p className="text-stone-300 leading-relaxed mb-8">
          Een afspraak maken kan gewoon via onze website www.barbershopmo-ma.nl. Heb je een vraag? Bel ons gerust.
        </p>
        <div className="flex flex-col sm:flex-row justify-center gap-3">
          <a
            href={BOOKING_URL}
            className="inline-flex items-center justify-center gap-2 min-h-[48px] px-8 rounded-lg bg-[#d4af37] hover:bg-[#b8941f] text-[#1a1a1a] font-semibold transition-colors"
          >
            <Calendar className="h-5 w-5" aria-hidden="true" />
            Maak een afspraak
          </a>
          <a
            href="tel:0685171198"
            className="inline-flex items-center justify-center gap-2 min-h-[48px] px-8 rounded-lg border border-white/30 hover:bg-white/10 text-white font-semibold transition-colors"
          >
            <Phone className="h-5 w-5" aria-hidden="true" />
            Bel 06-85171198
          </a>
        </div>
        <p className="text-sm text-stone-400 mt-8">W. J. Tuijnstraat 14A, 1131 ZJ Volendam</p>
      </div>
    </main>
  );
}
