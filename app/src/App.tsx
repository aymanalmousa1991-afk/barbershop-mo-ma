import { useState } from 'react';
import { AuthProvider, useAuth } from '@/hooks/useAuth';
import { Navbar } from '@/sections/Navbar';
import { Hero } from '@/sections/Hero';
import { Services } from '@/sections/Services';
import { Booking } from '@/sections/Booking';
import { AdminLogin } from '@/sections/AdminLogin';
import { AdminDashboard } from '@/sections/AdminDashboard';
import { Footer } from '@/sections/Footer';
import { AboutPage } from '@/sections/AboutPage';
import { PhotoGallery } from '@/sections/PhotoGallery';
import { CancelAppointment } from '@/sections/CancelAppointment';
import { PrivacyPage } from '@/sections/PrivacyPage';
import { ContactPage } from '@/sections/ContactPage';
import { MaintenancePage } from '@/sections/MaintenancePage';
import { CookieConsent } from '@/components/CookieConsent';
import { useHomeContent } from '@/hooks/useHomeContent';
import { Toaster } from '@/components/ui/sonner';

function AppContent() {
  const [currentPage, setCurrentPage] = useState(() => {
    // Check URL parameter voor directe navigatie
    const params = new URLSearchParams(window.location.search);
    const page = params.get('page');
    // Check of we op /annuleren zijn (via window.location)
    if (window.location.pathname.startsWith('/annuleren')) {
      return 'cancel';
    }
    return page || 'home';
  });
    const { isAuthenticated } = useAuth();
  const { content, loading } = useHomeContent();

  const handleNavigate = (page: string) => {
    setCurrentPage(page);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const renderPage = () => {
    switch (currentPage) {
      case 'home':
        // Tarieven staan op een eigen pagina ('services'), niet op de homepagina
        return <Hero onNavigate={handleNavigate} />;
      case 'about':
        return <AboutPage onNavigate={handleNavigate} />;
      case 'photos':
        return <PhotoGallery />;
      case 'services':
        return <Services onNavigate={handleNavigate} />;
            case 'booking':
        return <Booking onNavigate={handleNavigate} />;
      case 'cancel':
        return <CancelAppointment />;
            case 'privacy':
        return <PrivacyPage onNavigate={handleNavigate} />;
      case 'contact':
        return <ContactPage onNavigate={handleNavigate} />;
      case 'admin':
      case 'admin-dashboard':
        if (isAuthenticated) {
          return <AdminDashboard onNavigate={handleNavigate} />;
        }
        return <AdminLogin onNavigate={handleNavigate} />;
      default:
        return <Hero onNavigate={handleNavigate} />;
    }
  };

  // Website tijdelijk gesloten: klanten zien alleen de onderhoudspagina. De admin en de annuleerlink uit
  // bevestigingsmails blijven bereikbaar; een ingelogde admin ziet de hele site.
  const alwaysOpen = isAuthenticated || ['admin', 'admin-dashboard', 'cancel'].includes(currentPage);
  if (!alwaysOpen) {
    // Wacht op de instelling, zodat klanten de site niet even te zien krijgen
    if (loading) return <div className="min-h-screen bg-[#faf9f7]" aria-busy="true" />;
    if (content.maintenance_mode === '1') return <MaintenancePage />;
  }

  const showFooter = !['admin', 'admin-dashboard', 'photos'].includes(currentPage);
  return (
    <div className="min-h-screen bg-[#faf9f7] flex flex-col">
      <Navbar onNavigate={handleNavigate} currentPage={currentPage} />
      <main className="flex-1">
        {renderPage()}
      </main>
      {showFooter && <Footer onNavigate={handleNavigate} />}
      <CookieConsent onNavigate={handleNavigate} />
      <Toaster />
    </div>
  );
}

function App() {
  return (
    <AuthProvider>
      <AppContent />
    </AuthProvider>
  );
}

export default App;

