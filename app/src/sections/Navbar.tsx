import { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Menu, X, Phone, Clock, MapPin } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useHomeContent } from '@/hooks/useHomeContent';

interface NavbarProps {
  onNavigate: (page: string) => void;
  currentPage: string;
}

export function Navbar({ onNavigate, currentPage }: NavbarProps) {
  const { isAuthenticated } = useAuth();
  const { content } = useHomeContent();
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  // Openingstijden van vandaag (uit de beheerbare teksten, zelfde bron als de rest van de site)
  const todayHours = (() => {
    const day = new Date().getDay(); // 0 = zondag
    const hours = day === 0 ? (content.opening_zo || 'Gesloten')
      : day === 1 ? (content.opening_ma || '10:00 - 18:00')
      : day === 6 ? (content.opening_za || '08:00 - 17:00')
      : (content.opening_di_vr || '09:00 - 18:00');
    return /gesloten/i.test(hours) ? 'Vandaag gesloten' : `Vandaag open: ${hours}`;
  })();
  const [isScrolled, setIsScrolled] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 50);
    };
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const navItems = [
    { id: 'home', label: 'Home' },
    { id: 'about', label: 'Over Ons' },
    { id: 'services', label: 'Tarieven' },
    { id: 'photos', label: "Foto's" },
    { id: 'booking', label: 'Afspraak' },
    { id: 'contact', label: 'Contact' },
    ...(isAuthenticated ? [{ id: 'admin', label: 'Admin' }] : []),
  ];

  return (
    <>
      {/* Top Bar */}
      <div className="bg-[#6b0f1a] text-white py-2 text-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex justify-between items-center gap-3">
          <div className="flex items-center gap-6 min-w-0">
            <span className="flex items-center gap-2 min-w-0">
              <MapPin className="h-4 w-4 text-[#d4af37] flex-shrink-0" aria-hidden="true" />
              <span className="truncate">W. J. Tuijnstraat 14A, Volendam</span>
            </span>
            <a href="tel:0685171198" className="hidden sm:flex items-center gap-2 hover:text-[#d4af37] transition-colors">
              <Phone className="h-4 w-4 text-[#d4af37]" aria-hidden="true" />
              06-85171198
            </a>
          </div>
          {/* Mobiel: telefoon direct aantikbaar; desktop: openingstijden van vandaag */}
          <a href="tel:0685171198" className="sm:hidden flex items-center gap-1.5 font-medium flex-shrink-0" aria-label="Bel 06-85171198">
            <Phone className="h-4 w-4 text-[#d4af37]" aria-hidden="true" />
            Bel ons
          </a>
          <div className="hidden sm:flex items-center gap-2 flex-shrink-0">
            <Clock className="h-4 w-4 text-[#d4af37]" aria-hidden="true" />
            <span>{todayHours}</span>
          </div>
        </div>
      </div>

      {/* Main Navigation */}
      <nav 
        className={`sticky top-0 z-50 w-full transition-all duration-300 ${
          isScrolled 
            ? 'bg-white/95 backdrop-blur-md shadow-lg' 
            : 'bg-white'
        }`}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-20">
            {/* Logo */}
            <button 
              onClick={() => onNavigate('home')}
              className="flex items-center gap-1 hover:opacity-90 transition-opacity"
            >
              <span className="logo-font text-2xl sm:text-3xl text-[#6b0f1a]">Barbershop</span>
              <span className="logo-font text-2xl sm:text-3xl text-[#6b0f1a] ml-1">Mo</span>
              <span className="logo-font-italic text-xl sm:text-2xl text-[#d4af37]">&</span>
              <span className="logo-font text-2xl sm:text-3xl text-[#6b0f1a]">Ma</span>
            </button>

            {/* Desktop Navigation */}
            <div className="hidden md:flex items-center gap-8">
              {navItems.map((item) => (
                <button
                  key={item.id}
                  onClick={() => onNavigate(item.id)}
                  className={`relative text-sm font-medium tracking-wide uppercase transition-colors ${
                    currentPage === item.id
                      ? 'text-[#6b0f1a]'
                      : 'text-stone-600 hover:text-[#6b0f1a]'
                  }`}
                >
                  {item.label}
                  {currentPage === item.id && (
                    <span className="absolute -bottom-1 left-0 w-full h-0.5 bg-[#d4af37]" />
                  )}
                </button>
              ))}
              <Button
                onClick={() => onNavigate('booking')}
                className="bg-[#6b0f1a] hover:bg-[#8b1523] text-white px-6 btn-shine"
              >
                Maak Afspraak
              </Button>
            </div>

            {/* Mobile Menu Button */}
            <Button
              variant="ghost"
              size="icon"
              className="md:hidden h-11 w-11"
              onClick={() => setIsMenuOpen(!isMenuOpen)}
              aria-label={isMenuOpen ? 'Menu sluiten' : 'Menu openen'}
              aria-expanded={isMenuOpen}
            >
              {isMenuOpen ? (
                <X className="h-6 w-6 text-[#6b0f1a]" />
              ) : (
                <Menu className="h-6 w-6 text-[#6b0f1a]" />
              )}
            </Button>
          </div>

          {/* Mobile Navigation */}
          {isMenuOpen && (
            <div className="md:hidden py-4 border-t border-stone-200 bg-white">
              <div className="flex flex-col gap-2">
                {navItems.map((item) => (
                  <button
                    key={item.id}
                    onClick={() => {
                      onNavigate(item.id);
                      setIsMenuOpen(false);
                    }}
                    className={`px-4 py-3 text-sm font-medium text-left transition-colors ${
                      currentPage === item.id
                        ? 'bg-[#6b0f1a]/10 text-[#6b0f1a]'
                        : 'text-stone-600 hover:bg-stone-100'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
                <Button
                  onClick={() => {
                    onNavigate('booking');
                    setIsMenuOpen(false);
                  }}
                  className="mt-2 bg-[#6b0f1a] hover:bg-[#8b1523] text-white"
                >
                  Maak Afspraak
                </Button>
              </div>
            </div>
          )}
        </div>
      </nav>
    </>
  );
}
