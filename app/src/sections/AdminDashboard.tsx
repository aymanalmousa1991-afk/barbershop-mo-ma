import { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { 
  LogOut, Calendar, Calendar as CalendarIcon, Clock, Mail, Phone, FileText,
  Trash2, Loader2, AlertTriangle, CheckCircle, TrendingUp,
  Scissors, Users, User, ChevronLeft, ChevronRight,
    Settings, ArrowRight, KeyRound, Plus, ClipboardList, RefreshCw, MessageSquare, UserX
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { localDateStr } from '@/lib/utils';
import { toast } from 'sonner';
import { format, parseISO, isToday, isFuture } from 'date-fns';
import { nl } from 'date-fns/locale';
import type { Appointment } from '@/types';
import { AdminSettings } from './AdminSettings';
import { AdminPhotoManagement } from './AdminPhotoManagement';
import { AdminReports } from './AdminReports';
import { WaitlistManagement } from './WaitlistManagement';
import { PasswordChangeDialog } from './PasswordChangeDialog';

interface AdminDashboardProps {
  onNavigate: (page: string) => void;
}

const API_URL = import.meta.env.VITE_API_URL || '/api';

interface ServiceOption {
  key: string;
  name: string;
  duration: number;
}

const barberColors: Record<string, { bg: string; text: string; border: string; light: string }> = {
  'mo': { bg: 'bg-blue-600', text: 'text-blue-600', border: 'border-blue-600', light: 'bg-blue-50 border-blue-200' },
  'ma': { bg: 'bg-green-600', text: 'text-green-600', border: 'border-green-600', light: 'bg-green-50 border-green-200' },
  'third': { bg: 'bg-purple-600', text: 'text-purple-600', border: 'border-purple-600', light: 'bg-purple-50 border-purple-200' },
};

const defaultBarberColor = { bg: 'bg-stone-600', text: 'text-stone-600', border: 'border-stone-600', light: 'bg-stone-50 border-stone-200' };

// Vaste weergavevolgorde van kappers: Mo, Ma, Derde kapper
const barberOrder: string[] = ['mo', 'ma', 'third'];
function sortBarbers<T extends { key: string }>(list: T[]): T[] {
  return [...list].sort((a, b) => {
    const ia = barberOrder.indexOf(a.key?.toLowerCase());
    const ib = barberOrder.indexOf(b.key?.toLowerCase());
    // Onbekende kappers achteraan, op naam
    if (ia === -1 && ib === -1) return 0;
    if (ia === -1) return 1;
    if (ib === -1) return -1;
    return ia - ib;
  });
}

function getBarberColor(barberName: string) {
  return barberColors[barberName?.toLowerCase()] || defaultBarberColor;
}

// Haal de foutreden uit een mislukte API-response (of gebruik de fallback)
async function readApiError(response: Response, fallback: string): Promise<string> {
  const result = await response.json().catch(() => ({}));
  return result.error || fallback;
}

// Zet een gevangen fout om in een begrijpelijke Nederlandse melding
function toErrorMessage(err: unknown, fallback: string): string {
  // fetch gooit een TypeError als de server niet bereikbaar is
  if (err instanceof TypeError) return 'Geen verbinding met de server. Controleer je internet en probeer het opnieuw.';
  return err instanceof Error && err.message ? err.message : fallback;
}

// Agenda in kwartieren (08:00 - 17:45), zoals Salonized
const QUARTER = 15;
const ROW_HEIGHT = 28; // px per kwartier
const timeSlots = (() => {
  const slots: string[] = [];
  for (let h = 8; h < 18; h++) {
    for (let m = 0; m < 60; m += QUARTER) {
      slots.push(String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0'));
    }
  }
  return slots;
})();

// Geblokkeerde tijd van een behandeling: naar boven afgerond op een kwartier (gelijk aan de server)
const blockMinutes = (duration: number) => Math.ceil((duration > 0 ? duration : 30) / QUARTER) * QUARTER;

export function AdminDashboard({ onNavigate }: AdminDashboardProps) {
  const { logout, user } = useAuth();
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [stats, setStats] = useState({ total: 0, upcoming: 0, past: 0 });
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedDate, setSelectedDate] = useState(localDateStr());
  const [activeView, setActiveView] = useState<'agenda' | 'list'>('agenda');
  const [activeTab, setActiveTab] = useState('dashboard');
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [appointmentToDelete, setAppointmentToDelete] = useState<Appointment | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [moveDialogOpen, setMoveDialogOpen] = useState(false);
  const [appointmentToMove, setAppointmentToMove] = useState<Appointment | null>(null);
  const [moveTargetBarber, setMoveTargetBarber] = useState('');
  const [moveDate, setMoveDate] = useState('');
  const [moveTime, setMoveTime] = useState('');
  const [isMoving, setIsMoving] = useState(false);
    const [barbersAgenda, setBarbersAgenda] = useState<{key:string;name:string;color:{bg:string;text:string;border:string;light:string}}[]>([]);
  const [barberFilter, setBarberFilter] = useState<string>("");
  const [passwordDialogOpen, setPasswordDialogOpen] = useState(false);
  const [services, setServices] = useState<ServiceOption[]>([]);
  const [serviceMap, setServiceMap] = useState<Record<string, ServiceOption>>({});

  // Helper: laad diensten uit API
  const fetchServices = async () => {
    try {
      const res = await fetch(`${API_URL}/services`);
      const data = await res.json();
      if (data.success && data.data) {
        const mapped = data.data.map((s: any) => ({ key: s.key, name: s.name, duration: s.duration }));
        setServices(mapped);
        const map: Record<string, ServiceOption> = {};
        mapped.forEach((s: ServiceOption) => { map[s.key] = s; });
        setServiceMap(map);
      }
    } catch (err) {
      console.error('Error fetching services:', err);
    }
  };

  // Helper functie voor kapper weergave - gebruikt de dynamische barbersAgenda
  const getBarberDisplayName = (barberName: string) => {
    const barber = barbersAgenda.find(b => b.key === barberName?.toLowerCase());
    return barber?.name || barberName;
  };

  // Afspraak waarvan de details getoond worden (klik op een blok in de agenda)
  const [detailApt, setDetailApt] = useState<Appointment | null>(null);

  // Nieuwe afspraak toevoegen
  const [addDialogOpen, setAddDialogOpen] = useState(false);
  const [addBarber, setAddBarber] = useState('');
  const [addTime, setAddTime] = useState('');
  const [newAppointment, setNewAppointment] = useState({ name: '', email: '', phone: '', service: 'knippen-stylen', notes: '', sendConfirmation: true });
  const [isAdding, setIsAdding] = useState(false);

  // Pauzes per kapper (terugkerend per weekdag)
  const [barberBreaks, setBarberBreaks] = useState<{ barber_name: string; start_time: string; end_time: string; days: string }[]>([]);
  // Afwezigheid (eventueel over meerdere dagen): van (date, start_time) t/m (end_date, end_time)
  const [absences, setAbsences] = useState<{ barber_name: string; date: string; end_date?: string | null; start_time: string | null; end_time: string | null; is_full_day: number; reason: string }[]>([]);
  const fetchBreaks = async () => {
    try {
      const token = localStorage.getItem('token');
      const headers = { Authorization: 'Bearer ' + token };
      const [res, absRes] = await Promise.all([
        fetch(API_URL + '/admin/breaks', { headers }),
        fetch(API_URL + '/admin/absences', { headers }),
      ]);
      const data = await res.json();
      const absData = await absRes.json();
      if (data.success) setBarberBreaks(data.data || []);
      if (absData.success) setAbsences(absData.data || []);
    } catch (err) {
      console.error('Error fetching breaks:', err);
    }
  };

  const fetchBarbers = async () => {
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(API_URL + '/admin/barbers', { headers: { Authorization: 'Bearer ' + token } });
      const data = await res.json();
            if (data.success && data.data) {
        const mapped = data.data.filter((b: any) => b.is_active).map((b: any) => ({
          key: b.name,
          name: b.display_name,
          color: barberColors[b.name] || { bg: 'bg-stone-600', text: 'text-stone-600', border: 'border-stone-600', light: 'bg-stone-50 border-stone-200' },
        }));
        setBarbersAgenda(sortBarbers(mapped));
      }
    } catch (err) {
      console.error('Error fetching barbers:', err);
    }
  };

    const fetchData = async (silent = false) => {
    if (!silent) setIsLoading(true);
    setError(null);
    try {
      const token = localStorage.getItem('token');
      const [appointmentsRes, statsRes] = await Promise.all([
        fetch(`${API_URL}/appointments`, { headers: { 'Authorization': `Bearer ${token}` } }),
        fetch(`${API_URL}/stats`, { headers: { 'Authorization': `Bearer ${token}` } }),
      ]);
      if (!appointmentsRes.ok || !statsRes.ok) throw new Error('Failed to fetch data');
      const appointmentsResult = await appointmentsRes.json();
      const statsResult = await statsRes.json();
      setAppointments(appointmentsResult.data || appointmentsResult);
      setStats(statsResult.data?.stats || statsResult.stats);
    } catch (err) {
      console.error('Error fetching data:', err);
      if (!silent) setError('Kon gegevens niet laden.');
    } finally {
      if (!silent) setIsLoading(false);
    }
  };

  // Handmatig verversen (via de knop) — met korte spinner-feedback
  const [isRefreshing, setIsRefreshing] = useState(false);
  const handleRefresh = async () => {
    setIsRefreshing(true);
    await fetchData(true);
    setTimeout(() => setIsRefreshing(false), 400);
  };

  useEffect(() => { fetchData(); fetchBarbers(); fetchServices(); fetchBreaks(); }, []);

  // Pauzes kunnen in Instellingen gewijzigd zijn: herlaad bij terugkeer naar de agenda
  useEffect(() => { if (activeTab === 'dashboard') fetchBreaks(); }, [activeTab]);

  // Automatisch verversen: elke 30s stil op de achtergrond + bij terugkeren naar het tabblad
  useEffect(() => {
    const interval = setInterval(() => { fetchData(true); }, 30000);

    // 'focus' en 'visibilitychange' vuren vaak samen: ververs hoogstens eens per 10 seconden
    let lastRefresh = 0;
    const onVisible = () => {
      if (document.visibilityState !== 'visible' || Date.now() - lastRefresh < 10000) return;
      lastRefresh = Date.now();
      fetchData(true);
      fetchBreaks();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);

    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, []);

  // Afspraak markeren als (niet) verschenen; bij de drempel blokkeert de server de klant automatisch
  const [isMarkingNoShow, setIsMarkingNoShow] = useState(false);
  const handleNoShow = async (apt: Appointment, noShow: boolean) => {
    setIsMarkingNoShow(true);
    try {
      const token = localStorage.getItem('token');
      const response = await fetch(`${API_URL}/admin/appointments/${apt.id}/no-show`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ no_show: noShow }),
      });
      if (!response.ok) throw new Error(await readApiError(response, 'Opslaan mislukt'));
      const { data } = await response.json();
      if (!noShow) {
        toast.success('Markering "niet verschenen" ongedaan gemaakt');
      } else if (data.newlyBlocked) {
        toast.warning(`${apt.name} is ${data.noShowCount}x niet verschenen en is nu geblokkeerd voor online boeken`, {
          description: 'Deblokkeren kan via Instellingen → Geblokkeerd.',
        });
      } else if (data.blocked) {
        toast.success(`Gemarkeerd als niet verschenen (${data.noShowCount}x). Klant was al geblokkeerd.`);
      } else {
        toast.success(`Gemarkeerd als niet verschenen (${data.noShowCount}x van ${data.threshold})`);
      }
      setDetailApt({ ...apt, no_show: noShow ? 1 : 0 });
      await fetchData(true);
    } catch (err) {
      toast.error(toErrorMessage(err, 'Opslaan mislukt'));
    } finally {
      setIsMarkingNoShow(false);
    }
  };

  const handleDelete = async () => {
    if (!appointmentToDelete) return;
    setIsDeleting(true);
    try {
      const token = localStorage.getItem('token');
      const response = await fetch(`${API_URL}/appointments/${appointmentToDelete.id}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (!response.ok) throw new Error(await readApiError(response, 'Verwijderen mislukt'));
      await fetchData();
      setDeleteDialogOpen(false);
      setAppointmentToDelete(null);
      toast.success('Afspraak verwijderd');
    } catch (err) {
      console.error('Error deleting:', err);
      toast.error(toErrorMessage(err, 'Afspraak kon niet worden verwijderd'));
    } finally {
      setIsDeleting(false);
    }
  };

  const handleMove = async () => {
    if (!appointmentToMove || !moveTargetBarber) return;
    setIsMoving(true);
    try {
      const token = localStorage.getItem('token');
      const response = await fetch(`${API_URL}/appointments/${appointmentToMove.id}`, {
        method: 'PUT',
        headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: appointmentToMove.name,
          email: appointmentToMove.email,
          phone: appointmentToMove.phone,
          service: appointmentToMove.service,
          barber_name: moveTargetBarber,
          date: moveDate || appointmentToMove.date,
          time: moveTime || appointmentToMove.time,
          notes: appointmentToMove.notes,
        })
      });
      if (!response.ok) throw new Error(await readApiError(response, 'Verplaatsen mislukt'));
      await fetchData();
      setMoveDialogOpen(false);
      setAppointmentToMove(null);
      setMoveTargetBarber('');
      setMoveDate('');
      setMoveTime('');
      toast.success('Afspraak verplaatst');
    } catch (err) {
      console.error('Error moving:', err);
      toast.error(toErrorMessage(err, 'Afspraak kon niet worden verplaatst'));
    } finally {
      setIsMoving(false);
    }
  };

  const handleAddAppointment = async () => {
    if (!addBarber || !addTime || !newAppointment.name) return;
    // Admin mag in een pauze boeken (klanten niet), maar dan bewust: eerst bevestigen
    const toMinutes = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
    const start = toMinutes(addTime);
    const end = start + blockMinutes(serviceMap[newAppointment.service]?.duration || 30);
    const pause = breaksForDate.find(b => b.barber_name === addBarber && start < toMinutes(b.end_time) && end > toMinutes(b.start_time));
    if (pause && !confirm(`Deze afspraak valt in de pauze van ${getBarberDisplayName(addBarber)} (${pause.start_time}–${pause.end_time}). Toch inplannen?`)) return;
    const absent = absenceParts.find(a => a.barber_name === addBarber && start < a.endMin && end > a.startMin);
    if (absent && !confirm(`${getBarberDisplayName(addBarber)} is op dit moment afwezig${absent.reason ? ' (' + absent.reason + ')' : ''}. Toch inplannen?`)) return;
    setIsAdding(true);
    try {
      const token = localStorage.getItem('token');
      const response = await fetch(API_URL + '/admin/appointments', {
        method: 'POST',
        headers: { 'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newAppointment.name,
          email: newAppointment.email,
          phone: newAppointment.phone,
          service: newAppointment.service,
          barber_name: addBarber,
          date: selectedDate,
          time: addTime,
          notes: newAppointment.notes,
          send_confirmation: newAppointment.sendConfirmation,
        })
      });
      if (!response.ok) throw new Error(await readApiError(response, 'Fout bij toevoegen'));
      await fetchData();
      setAddDialogOpen(false);
      setAddBarber('');
      setAddTime('');
      setNewAppointment({ name: '', email: '', phone: '', service: 'knippen-stylen', notes: '', sendConfirmation: true });
      const added = await response.json().catch(() => ({}));
      toast.success(added.data?.confirmationSent ? 'Afspraak toegevoegd · bevestiging gemaild naar de klant' : 'Afspraak toegevoegd aan de agenda');
    } catch (err) {
      console.error('Error adding:', err);
      toast.error(toErrorMessage(err, 'Afspraak kon niet worden toegevoegd'));
    } finally {
      setIsAdding(false);
    }
  };

  const handleLogout = () => { logout(); onNavigate('home'); };

  const appointmentsForDate = appointments.filter(a => a.date === selectedDate);
  const selectedWeekday = String(new Date(selectedDate + 'T12:00:00').getDay());
  const breaksForDate = barberBreaks.filter(b => b.days.split(',').includes(selectedWeekday));
  // Pauze van deze kapper waar het 5-min slot in valt (of undefined)
  const breakAt = (barberName: string, slotMin: number) => breaksForDate.find(b => {
    if (b.barber_name !== barberName) return false;
    const [sh, sm] = b.start_time.split(':').map(Number);
    const [eh, em] = b.end_time.split(':').map(Number);
    return slotMin >= sh * 60 + sm && slotMin < eh * 60 + em;
  });
  // Afwezigheid op de geselecteerde dag (zelfde regels als server/slots.cjs absenceForDay)
  const absenceParts = absences.flatMap(a => {
    const last = a.end_date || a.date;
    if (selectedDate < a.date || selectedDate > last) return [];
    const toM = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
    const start = a.is_full_day || selectedDate !== a.date || !a.start_time ? 0 : toM(a.start_time);
    const end = a.is_full_day || selectedDate !== last || !a.end_time ? 24 * 60 : toM(a.end_time);
    return end > start ? [{ ...a, startMin: start, endMin: end }] : [];
  });
  // Afwezigheid van deze kapper waar het kwartier (deels) in valt (of undefined)
  const absenceAt = (barberName: string, slotMin: number) =>
    absenceParts.find(a => a.barber_name === barberName && slotMin < a.endMin && slotMin + QUARTER > a.startMin);
  const appointmentsByBarber = (barberName: string) =>
    appointmentsForDate.filter(a => a.barber_name?.toLowerCase() === barberName);

  const handlePrevDay = () => {
    const d = new Date(selectedDate + 'T12:00:00');
    d.setDate(d.getDate() - 1);
    setSelectedDate(localDateStr(d));
  };
  const handleNextDay = () => {
    const d = new Date(selectedDate + 'T12:00:00');
    d.setDate(d.getDate() + 1);
    setSelectedDate(localDateStr(d));
  };
  const handleToday = () => setSelectedDate(localDateStr());
  const isTodaySelected = selectedDate === localDateStr();

  if (isLoading) {
    return (
      <div className="w-full min-h-[calc(100vh-120px)] flex items-center justify-center">
        <div className="flex items-center gap-2 text-stone-500">
          <Loader2 className="h-6 w-6 animate-spin" />Laden...
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="w-full min-h-[calc(100vh-120px)] flex items-center justify-center">
        <div className="text-center">
          <p className="text-red-600 mb-4">{error}</p>
          <Button onClick={handleLogout} className="bg-[#6b0f1a]">Uitloggen</Button>
        </div>
      </div>
    );
  }

  return (
    <section className="w-full py-8 bg-[#faf9f7] min-h-[calc(100vh-120px)]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* TABS */}
        <Tabs value={activeTab} onValueChange={setActiveTab} className="mb-6">
                    <TabsList className="bg-stone-100 w-full justify-start overflow-x-auto flex-nowrap h-auto gap-1 p-1">
                      <TabsTrigger value="dashboard" className="data-[state=active]:bg-[#6b0f1a] data-[state=active]:text-white text-xs sm:text-sm whitespace-nowrap px-2 sm:px-3">
                        Dashboard
                      </TabsTrigger>
                      <TabsTrigger value="waitlist" className="data-[state=active]:bg-[#6b0f1a] data-[state=active]:text-white text-xs sm:text-sm whitespace-nowrap px-2 sm:px-3">
                        <ClipboardList className="h-4 w-4 sm:mr-1" /><span className="hidden sm:inline">Wachtlijst</span><span className="sm:hidden">Wacht</span>
                      </TabsTrigger>
                      <TabsTrigger value="photos" className="data-[state=active]:bg-[#6b0f1a] data-[state=active]:text-white text-xs sm:text-sm whitespace-nowrap px-2 sm:px-3">
                        <span className="hidden sm:inline">Foto beheer</span><span className="sm:hidden">Foto</span>
                      </TabsTrigger>
                      <TabsTrigger value="reports" className="data-[state=active]:bg-[#6b0f1a] data-[state=active]:text-white text-xs sm:text-sm whitespace-nowrap px-2 sm:px-3">
                        Rapport
                      </TabsTrigger>
                      <TabsTrigger value="settings" className="data-[state=active]:bg-[#6b0f1a] data-[state=active]:text-white text-xs sm:text-sm whitespace-nowrap px-2 sm:px-3">
                        <Settings className="h-4 w-4 sm:mr-1" /><span className="hidden sm:inline">Instellingen</span><span className="sm:hidden">Instel.</span>
                      </TabsTrigger>
                    </TabsList>

          <TabsContent value="dashboard">
            {/* Header */}
                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
              <div>
                <h1 className="text-2xl sm:text-3xl font-bold text-[#1a1a1a] logo-font">Dashboard</h1>
                <p className="text-stone-600">
                  Welkom terug, <span className="font-medium text-[#6b0f1a]">{user?.username}</span>
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                                <Button variant="outline" size="sm" onClick={() => setPasswordDialogOpen(true)} className="gap-2 border-[#6b0f1a] text-[#6b0f1a]">
                  <KeyRound className="h-4 w-4" /><span className="hidden sm:inline">Account</span>
                </Button>
                <Button variant={activeView === 'agenda' ? 'default' : 'outline'} size="sm" onClick={() => setActiveView('agenda')}
                  className={activeView === 'agenda' ? 'bg-[#6b0f1a]' : 'border-[#6b0f1a] text-[#6b0f1a]'}>
                  <Calendar className="h-4 w-4 sm:mr-1" />Agenda
                </Button>
                <Button variant={activeView === 'list' ? 'default' : 'outline'} size="sm" onClick={() => setActiveView('list')}
                  className={activeView === 'list' ? 'bg-[#6b0f1a]' : 'border-[#6b0f1a] text-[#6b0f1a]'}>
                  <Users className="h-4 w-4 sm:mr-1" />Lijst
                </Button>
                                <Button variant="outline" size="sm" onClick={handleLogout} className="gap-2 border-[#6b0f1a] text-[#6b0f1a] hover:bg-[#6b0f1a] hover:text-white">
                  <LogOut className="h-4 w-4" /><span className="hidden sm:inline">Uitloggen</span>
                </Button>
              </div>
            </div>

            {/* Stats */}
            <div className="grid sm:grid-cols-4 gap-4 mb-8">
              <Card className="border-0 shadow-lg">
                <CardContent className="p-6">
                  <div className="flex items-center justify-between">
                    <div><p className="text-sm text-stone-500">Totaal</p><p className="text-3xl font-bold text-[#1a1a1a]">{stats.total}</p></div>
                    <div className="w-12 h-12 bg-[#6b0f1a]/10 rounded-full flex items-center justify-center"><Calendar className="h-6 w-6 text-[#6b0f1a]" /></div>
                  </div>
                </CardContent>
              </Card>
              <Card className="border-0 shadow-lg">
                <CardContent className="p-6">
                  <div className="flex items-center justify-between">
                    <div><p className="text-sm text-stone-500">Aankomend</p><p className="text-3xl font-bold text-[#1a1a1a]">{stats.upcoming}</p></div>
                    <div className="w-12 h-12 bg-[#d4af37]/20 rounded-full flex items-center justify-center"><TrendingUp className="h-6 w-6 text-[#d4af37]" /></div>
                  </div>
                </CardContent>
              </Card>
              <Card className="border-0 shadow-lg">
                <CardContent className="p-6">
                  <div className="flex items-center justify-between">
                    <div><p className="text-sm text-stone-500">Vandaag</p><p className="text-3xl font-bold text-[#1a1a1a]">{appointments.filter(a => a.date === localDateStr()).length}</p></div>
                    <div className="w-12 h-12 bg-green-100 rounded-full flex items-center justify-center"><CheckCircle className="h-6 w-6 text-green-600" /></div>
                  </div>
                </CardContent>
              </Card>
              <Card className="border-0 shadow-lg">
                <CardContent className="p-6">
                  <div className="flex items-center justify-between">
                    <div><p className="text-sm text-stone-500">Verlopen</p><p className="text-3xl font-bold text-[#1a1a1a]">{stats.past}</p></div>
                    <div className="w-12 h-12 bg-stone-200 rounded-full flex items-center justify-center"><Clock className="h-6 w-6 text-stone-600" /></div>
                  </div>
                </CardContent>
              </Card>
            </div>

            {activeView === 'agenda' ? (
              <>
                                <div className="flex flex-col gap-3 mb-4 bg-white rounded-lg shadow-lg p-3 sm:p-4">
                  {/* Rij 1: acties + kapper-filter */}
                  <div className="flex flex-wrap items-center gap-2">
                    <Button variant="outline" size="sm" onClick={() => setAddDialogOpen(true)} className="gap-2 border-[#6b0f1a] text-[#6b0f1a] hover:bg-[#6b0f1a] hover:text-white">
                      <Plus className="h-4 w-4" />Nieuwe Afspraak
                    </Button>
                    <Button variant="outline" size="sm" onClick={handleRefresh} disabled={isRefreshing}
                      className="gap-2 border-[#6b0f1a] text-[#6b0f1a] hover:bg-[#6b0f1a] hover:text-white">
                      <RefreshCw className={'h-4 w-4 ' + (isRefreshing ? 'animate-spin' : '')} />Verversen
                    </Button>
                    <select className="p-2 border rounded text-sm bg-white flex-1 sm:flex-none min-w-[120px]" value={barberFilter} onChange={(e) => setBarberFilter(e.target.value)}>
                      <option value="">Alle kappers</option>
                      {barbersAgenda.map(b => <option key={b.key} value={b.key}>{b.name}</option>)}
                    </select>
                  </div>

                  {/* Rij 2: datum-navigatie */}
                  <div className="flex items-center justify-between gap-1 border-t border-stone-100 pt-3">
                    <Button variant="ghost" size="sm" onClick={handlePrevDay} className="text-[#6b0f1a] hover:bg-[#6b0f1a]/10 px-2 shrink-0">
                      <ChevronLeft className="h-5 w-5" /><span className="hidden sm:inline ml-1">Vorige</span>
                    </Button>

                    <div className="flex flex-col sm:flex-row items-center gap-1.5 sm:gap-3 min-w-0">
                      <span className="font-bold text-sm sm:text-lg text-[#1a1a1a] text-center capitalize whitespace-nowrap">
                        {format(parseISO(selectedDate), 'EEE d MMM yyyy', { locale: nl })}
                      </span>
                      <div className="flex items-center gap-1">
                        <CalendarIcon className="h-4 w-4 text-[#6b0f1a] shrink-0" />
                        <Input
                          type="date"
                          value={selectedDate}
                          onChange={(e) => e.target.value && setSelectedDate(e.target.value)}
                          className="h-9 w-[140px] sm:w-[160px]"
                          aria-label="Kies een datum"
                        />
                      </div>
                      {!isTodaySelected && (
                        <Button size="sm" onClick={handleToday} className="bg-[#d4af37] text-[#1a1a1a] hover:bg-[#b8941f]">
                          Vandaag
                        </Button>
                      )}
                    </div>

                    <Button variant="ghost" size="sm" onClick={handleNextDay} className="text-[#6b0f1a] hover:bg-[#6b0f1a]/10 px-2 shrink-0">
                      <span className="hidden sm:inline mr-1">Volgende</span><ChevronRight className="h-5 w-5" />
                    </Button>
                  </div>
                </div>

                <div className="overflow-x-auto bg-white rounded-lg shadow-lg">
                                    <table className="w-full min-w-[500px] table-fixed">
                    <thead>
                      <tr>
                        <th className="sticky left-0 z-10 px-2 py-2 text-xs font-medium text-stone-500 border-b bg-white text-left w-16">Tijd</th>
                        {barbersAgenda.filter((b: any) => !barberFilter || b.key === barberFilter).map(({ key, name, color }: any) => (
                          <th key={key} className={'px-2 py-2 text-center text-sm font-bold text-white border-b ' + color.bg}>{name}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {timeSlots.map((time) => {
                        const filteredBarbers = barbersAgenda.filter((b: any) => !barberFilter || b.key === barberFilter);
                        const [th, tm] = time.split(':').map(Number);
                        const slotMin = th * 60 + tm;
                        const isHour = tm === 0;
                        const toMin = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
                        const fmt = (min: number) => String(Math.floor(min / 60)).padStart(2, '0') + ':' + String(min % 60).padStart(2, '0');
                        // Rij (kwartier) waarin een afspraak begint en hoeveel rijen hij beslaat
                        const rowOf = (a: Appointment) => Math.floor(toMin(a.time) / QUARTER) * QUARTER;
                        const rowsOf = (a: Appointment) => {
                          const start = toMin(a.time);
                          const end = start + blockMinutes(serviceMap[a.service]?.duration || 30);
                          return Math.max(1, Math.ceil((end - rowOf(a)) / QUARTER));
                        };
                        return (
                          <tr key={time}>
                            <td className={'sticky left-0 z-10 px-2 text-xs bg-white whitespace-nowrap ' + (isHour ? 'border-t border-stone-300 font-bold text-stone-700' : 'border-t border-stone-100 text-stone-400')}
                                style={{ height: ROW_HEIGHT }}>
                              {time}
                            </td>
                            {filteredBarbers.map(({ key, color }: any) => {
                              const apts = appointmentsByBarber(key);
                              // Afspraak die in dit kwartier BEGINT
                              const apt = apts.find(a => rowOf(a) === slotMin);
                              // Valt dit kwartier binnen een eerder begonnen afspraak? (de rowSpan dekt het al)
                              const continuation = !apt && apts.some(a => slotMin > rowOf(a) && slotMin < rowOf(a) + rowsOf(a) * QUARTER);
                              if (apt) {
                                const dur = serviceMap[apt.service]?.duration || 30;
                                const endMin = toMin(apt.time) + dur;
                                const spanRows = rowsOf(apt);
                                // Gekleurd blok = echte duur; de rest van het geblokkeerde kwartier blijft wit,
                                // zodat de kapper ziet hoeveel minuten hij vrij heeft (bijv. 10:10–10:15)
                                const offsetPx = ((toMin(apt.time) - rowOf(apt)) / QUARTER) * ROW_HEIGHT;
                                const blockPx = Math.max(14, (dur / QUARTER) * ROW_HEIGHT - 2);
                                // Indeling op basis van de echte hoogte: kort = 1 regel, middel = 2 regels, groot = alles
                                const layout = blockPx < 30 ? 'compact' : blockPx < 52 ? 'medium' : 'full';
                                const serviceName = serviceMap[apt.service]?.name || apt.service;
                                // Waarschuwing als deze klant eerder niet verscheen
                                const pastNoShows = apt.no_show_history || 0;
                                const noteIcon = <>{apt.no_show ? <UserX className="h-3 w-3 flex-shrink-0 text-red-600" /> : null}{!apt.no_show && pastNoShows > 0 ? <AlertTriangle className="h-3 w-3 flex-shrink-0 text-red-600" /> : null}{apt.notes ? <MessageSquare className="h-3 w-3 flex-shrink-0 text-amber-600" /> : null}</>;
                                return (
                                  <td key={key} rowSpan={spanRows} className="align-top p-0 border-t border-stone-100 bg-white">
                                    {/* Vaste hoogte: inhoud mag de kwartierrijen niet oprekken */}
                                    <div className="relative" style={{ height: spanRows * ROW_HEIGHT - 1 }}>
                                    <div
                                      role="button"
                                      tabIndex={0}
                                      onClick={() => setDetailApt(apt)}
                                      onKeyDown={(e) => { if (e.key === 'Enter') setDetailApt(apt); }}
                                      title={`${apt.time}–${fmt(endMin)} (${dur} min) · ${apt.name} · ${serviceName}${pastNoShows ? ` · LET OP: eerder ${pastNoShows}x niet verschenen` : ''}${apt.notes ? ' · Opmerking: ' + apt.notes : ''}`}
                                      className={'group absolute left-0.5 right-0.5 overflow-hidden rounded-sm border-l-4 px-1 flex flex-col cursor-pointer hover:brightness-95 ' + (layout === 'compact' ? 'justify-center' : 'py-0.5') + ' ' + color.light + ' ' + color.border + (apt.no_show ? ' opacity-60 line-through' : '')}
                                      style={{ top: offsetPx + 1, height: blockPx }}
                                    >
                                      {layout === 'compact' && (
                                        <p className={'text-[11px] leading-tight truncate flex items-center gap-1 ' + color.text}>
                                          {noteIcon}
                                          <span className="font-semibold text-stone-600">{apt.time}</span>
                                          <span className="font-bold truncate">{apt.name}</span>
                                          <span className="text-stone-500 truncate">{serviceName}</span>
                                        </p>
                                      )}
                                      {layout === 'medium' && (<>
                                        <p className="text-[10px] font-semibold text-stone-600 leading-tight truncate">
                                          {apt.time}&nbsp;&ndash;&nbsp;{fmt(endMin)}
                                          <span className="font-normal text-stone-500"> &middot; {dur} min</span>
                                          {!apt.no_show && pastNoShows > 0 && <span className="font-bold text-red-600"> &middot; {pastNoShows}x no-show</span>}
                                        </p>
                                        <p className={'text-[11px] leading-tight truncate flex items-center gap-1 ' + color.text}>
                                          {noteIcon}
                                          <span className="font-bold truncate">{apt.name}</span>
                                          <span className="text-stone-500 truncate">{serviceName}</span>
                                        </p>
                                      </>)}
                                      {layout === 'full' && (<>
                                        <p className="text-[10px] font-semibold text-stone-600 leading-tight truncate">
                                          {apt.time}&nbsp;&ndash;&nbsp;{fmt(endMin)}
                                          <span className="font-normal text-stone-500"> &middot; {dur} min</span>
                                          {!apt.no_show && pastNoShows > 0 && <span className="font-bold text-red-600"> &middot; {pastNoShows}x no-show</span>}
                                        </p>
                                        <p className={'text-[11px] font-bold leading-tight truncate flex items-center gap-1 ' + color.text}>
                                          {noteIcon}
                                          <span className="truncate">{apt.name}</span>
                                        </p>
                                        <p className="text-[10px] text-stone-500 leading-tight truncate">{serviceName}</p>
                                        {apt.notes && <p className="text-[10px] italic text-amber-700 leading-tight truncate">{apt.notes}</p>}
                                      </>)}
                                      <div className="absolute top-0 right-0 flex gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity bg-white/80 rounded p-0.5">
                                        <button onClick={(e)=>{e.stopPropagation();setAppointmentToMove(apt);setMoveDate(apt.date);setMoveTime(apt.time);setMoveDialogOpen(true);}} className="text-blue-500 hover:text-blue-700 p-0.5" title="Verplaatsen"><ArrowRight className="h-3 w-3"/></button>
                                        <button onClick={(e)=>{e.stopPropagation();setAppointmentToDelete(apt);setDeleteDialogOpen(true);}} className="text-red-500 hover:text-red-700 p-0.5" title="Verwijderen"><Trash2 className="h-3 w-3"/></button>
                                      </div>
                                    </div>
                                    </div>
                                  </td>
                                );
                              }
                              // Vervolcellen hoeven niks te tonen (de rowSpan dekt ze al)
                              if (continuation) return null;
                              // Afwezig: gestreept vlak met label in het eerste kwartier van de dag
                              const absent = absenceAt(key, slotMin);
                              if (absent) {
                                const firstRow = Math.max(Math.floor(absent.startMin / QUARTER) * QUARTER, toMin(timeSlots[0])) === slotMin;
                                return (
                                  <td key={key} className={'px-1 ' + (isHour ? 'border-t border-stone-300' : 'border-t border-stone-200')}
                                      style={{ backgroundImage: 'repeating-linear-gradient(135deg, #e7e5e4 0 6px, #f5f5f4 6px 12px)' }}
                                      title={'Afwezig' + (absent.reason ? ': ' + absent.reason : '')}>
                                    <button onClick={()=>{setAddBarber(key);setAddTime(time);setAddDialogOpen(true);}} className="w-full text-left overflow-hidden" style={{ height: ROW_HEIGHT - 2 }}>
                                      {firstRow && <span className="text-[10px] font-semibold text-stone-600 leading-none">Afwezig{absent.reason ? ' · ' + absent.reason : ''}</span>}
                                    </button>
                                  </td>
                                );
                              }
                              const pause = breakAt(key, slotMin);
                              if (pause) {
                                // Label in het kwartier waarin de pauze begint
                                const pauseStartsHere = Math.floor(toMin(pause.start_time) / QUARTER) * QUARTER === slotMin;
                                return (
                                  <td key={key} className={'px-1 bg-stone-200/70 ' + (isHour ? 'border-t border-stone-300' : 'border-t border-stone-200')} title={'Pauze ' + pause.start_time + ' - ' + pause.end_time}>
                                    <button onClick={()=>{setAddBarber(key);setAddTime(time);setAddDialogOpen(true);}} className="w-full text-left overflow-hidden" style={{ height: ROW_HEIGHT - 2 }}>
                                      {pauseStartsHere && <span className="text-[10px] font-semibold text-stone-500 leading-none">Pauze {pause.start_time}&ndash;{pause.end_time}</span>}
                                    </button>
                                  </td>
                                );
                              }
                              return (
                                <td key={key} className={'px-1 ' + (isHour ? 'border-t border-stone-300' : 'border-t border-stone-100')}>
                                  <button onClick={()=>{setAddBarber(key);setAddTime(time);setAddDialogOpen(true);}} className="w-full flex items-center justify-center group hover:bg-stone-50" style={{ height: ROW_HEIGHT - 2 }}>
                                    <span className="text-stone-300 opacity-0 group-hover:opacity-100 text-xs leading-none">+ {time}</span>
                                  </button>
                                </td>
                              );
                            })}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div></>
            ) : (
              <Card className="border-0 shadow-lg">
                <CardHeader className="bg-gradient-to-r from-[#6b0f1a] to-[#8b1523]">
                  <CardTitle className="text-white flex items-center gap-2">
                    <Users className="h-5 w-5 text-[#d4af37]" />Alle Afspraken
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-6">
                  <Tabs defaultValue="all">
                    <TabsList className="mb-6 bg-stone-100">
                      <TabsTrigger value="today" className="data-[state=active]:bg-[#6b0f1a] data-[state=active]:text-white">Vandaag</TabsTrigger>
                      <TabsTrigger value="upcoming" className="data-[state=active]:bg-[#6b0f1a] data-[state=active]:text-white">Aankomend</TabsTrigger>
                      <TabsTrigger value="past" className="data-[state=active]:bg-[#6b0f1a] data-[state=active]:text-white">Verlopen</TabsTrigger>
                      <TabsTrigger value="all" className="data-[state=active]:bg-[#6b0f1a] data-[state=active]:text-white">Alles</TabsTrigger>
                    </TabsList>
                    <TabsContent value="all">
                      <div className="space-y-4">
                                                {appointments.map(a => <AppointmentListItem key={a.id} appointment={a} serviceMap={serviceMap} barbersAgenda={barbersAgenda} onDelete={() => { setAppointmentToDelete(a); setDeleteDialogOpen(true); }} onMove={() => { setAppointmentToMove(a); setMoveDialogOpen(true); }} />)}
                        {appointments.length === 0 && <EmptyState />}
                      </div>
                    </TabsContent>
                    <TabsContent value="today">
                      <div className="space-y-4">
                        {appointments.filter(a => a.date === localDateStr()).map(a => <AppointmentListItem key={a.id} appointment={a} serviceMap={serviceMap} barbersAgenda={barbersAgenda} onDelete={() => { setAppointmentToDelete(a); setDeleteDialogOpen(true); }} onMove={() => { setAppointmentToMove(a); setMoveDialogOpen(true); }} />)}
                        {appointments.filter(a => a.date === localDateStr()).length === 0 && <EmptyState text="Geen afspraken voor vandaag" />}
                      </div>
                    </TabsContent>
                    <TabsContent value="upcoming">
                      <div className="space-y-4">
                        {appointments.filter(a => a.date >= localDateStr()).map(a => <AppointmentListItem key={a.id} appointment={a} serviceMap={serviceMap} barbersAgenda={barbersAgenda} onDelete={() => { setAppointmentToDelete(a); setDeleteDialogOpen(true); }} onMove={() => { setAppointmentToMove(a); setMoveDialogOpen(true); }} />)}
                        {appointments.filter(a => a.date >= localDateStr()).length === 0 && <EmptyState text="Geen aankomende afspraken" />}
                      </div>
                    </TabsContent>
                    <TabsContent value="past">
                      <div className="space-y-4">
                        {appointments.filter(a => a.date < localDateStr()).map(a => <AppointmentListItem key={a.id} appointment={a} serviceMap={serviceMap} barbersAgenda={barbersAgenda} onDelete={() => { setAppointmentToDelete(a); setDeleteDialogOpen(true); }} onMove={() => { setAppointmentToMove(a); setMoveDialogOpen(true); }} />)}
                        {appointments.filter(a => a.date < localDateStr()).length === 0 && <EmptyState text="Geen verlopen afspraken" />}
                      </div>
                    </TabsContent>
                  </Tabs>
                </CardContent>
              </Card>
            )}
          </TabsContent>

                    <TabsContent value="waitlist">
            <WaitlistManagement />
          </TabsContent>

          <TabsContent value="photos">
            <AdminPhotoManagement />
          </TabsContent>
          <TabsContent value="reports">
            <AdminReports />
          </TabsContent>
          <TabsContent value="settings">
            <AdminSettings />
          </TabsContent>
        </Tabs>
      </div>

      {/* Delete Dialog */}
      <Dialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <div className="mx-auto w-12 h-12 bg-red-100 rounded-full flex items-center justify-center mb-4">
              <AlertTriangle className="h-6 w-6 text-red-600" />
            </div>
            <DialogTitle className="text-center">Afspraak Verwijderen</DialogTitle>
            <DialogDescription className="text-center">
              Weet je zeker dat je de afspraak van <strong>{appointmentToDelete?.name}</strong> op{' '}
              {appointmentToDelete && format(parseISO(appointmentToDelete.date), 'd MMMM', { locale: nl })} om {appointmentToDelete?.time} wilt verwijderen?
              <br /><br /><span className="text-red-600">Deze actie kan niet ongedaan worden gemaakt.</span>
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setDeleteDialogOpen(false)} disabled={isDeleting}>Annuleren</Button>
            <Button variant="destructive" onClick={handleDelete} disabled={isDeleting}>
              {isDeleting ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Verwijderen...</> : 'Verwijderen'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Move Dialog */}
      <Dialog open={moveDialogOpen} onOpenChange={(v) => { if (!v) { setMoveTargetBarber(''); setMoveDate(''); setMoveTime(''); } setMoveDialogOpen(v); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Afspraak Verplaatsen</DialogTitle>
            <DialogDescription>
              Verplaats de afspraak van <strong>{appointmentToMove?.name}</strong> naar een andere kapper, datum of tijd.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div>
              <Label>Huidig: <strong>{getBarberDisplayName(appointmentToMove?.barber_name || '')}</strong> &mdash; {appointmentToMove?.date} om {appointmentToMove?.time}</Label>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-1">
                                <Label>Kapper</Label>
                <select className="w-full mt-1 p-2 border rounded text-sm" value={moveTargetBarber} onChange={(e) => setMoveTargetBarber(e.target.value)}>
                  <option value="">Kies...</option>
                  {barbersAgenda.map(b => <option key={b.key} value={b.key}>{b.name}</option>)}
                </select>
              </div>
              <div>
                <Label>Datum</Label>
                <Input type="date" className="mt-1" value={moveDate} onChange={(e) => setMoveDate(e.target.value)} />
              </div>
              <div>
                <Label>Tijd</Label>
                <select className="w-full mt-1 p-2 border rounded text-sm" value={moveTime} onChange={(e) => setMoveTime(e.target.value)}>
                  <option value="">Kies...</option>
                  {timeSlots.map(t => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => { setMoveDialogOpen(false); setMoveTargetBarber(''); setMoveDate(''); setMoveTime(''); }}>Annuleren</Button>
            <Button onClick={handleMove} disabled={!moveTargetBarber || isMoving} className="bg-[#6b0f1a]">
              {isMoving ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Bezig...</> : 'Verplaatsen'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
            {/* Add Appointment Dialog */}
            <AddAppointmentDialog
        open={addDialogOpen}
        onOpenChange={setAddDialogOpen}
        barber={addBarber}
        setBarber={setAddBarber}
        date={selectedDate}
        setDate={setSelectedDate}
        time={addTime}
        setTime={setAddTime}
        formData={newAppointment}
        setFormData={setNewAppointment}
        onSave={handleAddAppointment}
        isAdding={isAdding}
        services={services}
        barbersList={barbersAgenda.map(b => ({ key: b.key, name: b.name }))}
      />

      {/* Password Change Dialog */}
      {passwordDialogOpen && <PasswordChangeDialog open={passwordDialogOpen} onClose={() => setPasswordDialogOpen(false)} />}

      {/* Details van een afspraak (klik op een blok in de agenda) */}
      <Dialog open={!!detailApt} onOpenChange={(open) => { if (!open) setDetailApt(null); }}>
        <DialogContent className="sm:max-w-md">
          {detailApt && (() => {
            const dur = serviceMap[detailApt.service]?.duration || 30;
            const [h, m] = detailApt.time.split(':').map(Number);
            const endMin = h * 60 + m + dur;
            const end = String(Math.floor(endMin / 60)).padStart(2, '0') + ':' + String(endMin % 60).padStart(2, '0');
            return (<>
              <DialogHeader>
                <DialogTitle className="text-xl">{detailApt.name}</DialogTitle>
                <DialogDescription>
                  {format(parseISO(detailApt.date), 'EEEE d MMMM yyyy', { locale: nl })} &middot; {detailApt.time} – {end} ({dur} min)
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-2 text-sm">
                <p className="flex items-center gap-2"><Scissors className="h-4 w-4 text-[#6b0f1a]" />{serviceMap[detailApt.service]?.name || detailApt.service}</p>
                <p className="flex items-center gap-2"><User className="h-4 w-4 text-[#6b0f1a]" />Kapper: {getBarberDisplayName(detailApt.barber_name || '')}</p>
                {detailApt.phone && <p className="flex items-center gap-2"><Phone className="h-4 w-4 text-[#6b0f1a]" /><a href={'tel:' + detailApt.phone} className="hover:underline">{detailApt.phone}</a></p>}
                {detailApt.email && <p className="flex items-center gap-2"><Mail className="h-4 w-4 text-[#6b0f1a]" /><a href={'mailto:' + detailApt.email} className="hover:underline">{detailApt.email}</a></p>}
                {detailApt.notes && (
                  <div className="rounded-md bg-amber-50 border border-amber-200 p-3">
                    <p className="flex items-center gap-2 font-semibold text-amber-800 mb-1"><MessageSquare className="h-4 w-4" />Opmerking van de klant</p>
                    <p className="text-amber-900 whitespace-pre-wrap">{detailApt.notes}</p>
                  </div>
                )}
                {!detailApt.no_show && (detailApt.no_show_history || 0) > 0 && (
                  <div className="rounded-md bg-red-50 border border-red-300 p-3">
                    <p className="flex items-center gap-2 font-semibold text-red-700">
                      <AlertTriangle className="h-4 w-4" />
                      Let op: deze klant is eerder {detailApt.no_show_history}x niet verschenen
                    </p>
                  </div>
                )}
                {detailApt.no_show ? (
                  <div className="rounded-md bg-red-50 border border-red-200 p-3 flex items-center justify-between gap-2">
                    <p className="flex items-center gap-2 font-semibold text-red-700"><UserX className="h-4 w-4" />Klant is niet verschenen</p>
                    <Button size="sm" variant="ghost" disabled={isMarkingNoShow} onClick={() => handleNoShow(detailApt, false)}>Ongedaan maken</Button>
                  </div>
                ) : (
                  <Button variant="outline" size="sm" disabled={isMarkingNoShow} onClick={() => handleNoShow(detailApt, true)} className="w-full border-red-300 text-red-700 hover:bg-red-50">
                    {isMarkingNoShow ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <UserX className="h-4 w-4 mr-1" />}Niet verschenen (no-show)
                  </Button>
                )}
              </div>
              <DialogFooter className="gap-2">
                <Button variant="outline" onClick={() => { const a = detailApt; setDetailApt(null); setAppointmentToMove(a); setMoveDate(a.date); setMoveTime(a.time); setMoveDialogOpen(true); }} className="border-blue-500 text-blue-600">
                  <ArrowRight className="h-4 w-4 mr-1" />Verplaatsen
                </Button>
                <Button variant="destructive" onClick={() => { const a = detailApt; setDetailApt(null); setAppointmentToDelete(a); setDeleteDialogOpen(true); }}>
                  <Trash2 className="h-4 w-4 mr-1" />Verwijderen
                </Button>
              </DialogFooter>
            </>);
          })()}
        </DialogContent>
      </Dialog>
    </section>
  );
}

function EmptyState({ text = "Geen afspraken gevonden" }: { text?: string }) {
  return (
    <div className="text-center py-12 text-stone-500">
      <Calendar className="h-12 w-12 mx-auto mb-4 opacity-50" />
      <p>{text}</p>
    </div>
  );
}


function AddAppointmentDialog({
  open, onOpenChange, barber, setBarber, date, setDate, time, setTime,
  formData, setFormData, onSave, isAdding, services, barbersList
}: {
  open: boolean; onOpenChange: (v: boolean) => void;
  barber: string; setBarber: (v: string) => void;
  date: string; setDate: (v: string) => void;
  time: string; setTime: (v: string) => void;
  formData: { name: string; email: string; phone: string; service: string; notes: string; sendConfirmation: boolean };
  setFormData: (v: any) => void;
  onSave: () => void; isAdding: boolean;
  services: ServiceOption[];
  barbersList: {key: string; name: string}[];
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Plus className="h-5 w-5 text-[#6b0f1a]" />Nieuwe Afspraak Toevoegen</DialogTitle>
          <DialogDescription>Voeg handmatig een afspraak toe voor de geselecteerde kapper en tijd.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-2">
          <div className="grid grid-cols-2 gap-4">
            <div>
                <Label>Kapper</Label>
        <select className="w-full mt-1 p-2 border rounded" value={barber} onChange={(e) => setBarber(e.target.value)}>
          <option value="">Kies kapper...</option>
          {barbersList.map(b => <option key={b.key} value={b.key}>{b.name}</option>)}
        </select>
            </div>
            <div>
              <Label>Datum</Label>
              <Input type="date" className="mt-1" value={date} onChange={(e) => setDate(e.target.value)} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
        <Label>Tijd</Label>
        <select className="w-full mt-1 p-2 border rounded" value={time} onChange={(e) => setTime(e.target.value)}>
          <option value="">Kies tijd...</option>
          {timeSlots.map(t => <option key={t} value={t}>{t}</option>)}
        </select>
            </div>
            <div>
              <Label>Behandeling</Label>
              <select className="w-full mt-1 p-2 border rounded" value={formData.service} onChange={(e) => setFormData({...formData, service: e.target.value})}>
                {services.map(s => <option key={s.key} value={s.key}>{s.name}</option>)}
              </select>
            </div>
          </div>
          <div>
            <Label>Naam *</Label>
            <Input value={formData.name} onChange={(e) => setFormData({...formData, name: e.target.value})} placeholder="Naam klant" required />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
        <Label>Email</Label>
        <Input value={formData.email} onChange={(e) => setFormData({...formData, email: e.target.value})} placeholder="email@voorbeeld.nl" />
            </div>
            <div>
        <Label>Telefoon</Label>
        <Input value={formData.phone} onChange={(e) => setFormData({...formData, phone: e.target.value})} placeholder="06 12345678" />
            </div>
          </div>
          {formData.email.trim() && (
            <label className="flex items-center gap-2 text-sm cursor-pointer select-none">
              <input type="checkbox" checked={formData.sendConfirmation} onChange={(e) => setFormData({...formData, sendConfirmation: e.target.checked})} />
              Bevestiging (met annuleerlink) mailen naar de klant
            </label>
          )}
          <div>
            <Label>Notities</Label>
            <Textarea value={formData.notes} onChange={(e) => setFormData({...formData, notes: e.target.value})} placeholder="Eventuele notities..." rows={2} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isAdding}>Annuleren</Button>
          <Button onClick={onSave} disabled={!barber || !date || !time || !formData.name || isAdding} className="bg-[#6b0f1a]">
            {isAdding ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Bezig...</> : "Toevoegen"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function AppointmentListItem({ appointment, onDelete, onMove, serviceMap, barbersAgenda }: { appointment: Appointment; onDelete: () => void; onMove: () => void; serviceMap: Record<string, ServiceOption>; barbersAgenda: {key:string;name:string}[]; }) {
  const color = getBarberColor(appointment.barber_name || '');
  const statusLabel = isToday(parseISO(appointment.date)) ? 'Vandaag' 
    : isFuture(parseISO(appointment.date)) ? 'Aankomend' : 'Verlopen';
  const barberName = barbersAgenda.find(b => b.key === appointment.barber_name?.toLowerCase())?.name || appointment.barber_name || '';

  return (
    <div className={`flex flex-col lg:flex-row lg:items-center justify-between p-4 rounded-lg transition-shadow ${color.light}`}>
      <div className="flex-1 space-y-2">
        <div className="flex items-center gap-3 flex-wrap">
          <h3 className="font-semibold text-[#1a1a1a]">{appointment.name}</h3>
                    <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${color.bg} text-white`}>
            {barberName}
          </span>
          <span className={`text-xs px-2 py-0.5 rounded-full ${
            statusLabel === 'Vandaag' ? 'bg-[#6b0f1a] text-white' 
            : statusLabel === 'Aankomend' ? 'bg-[#d4af37] text-[#1a1a1a]' : 'bg-stone-200 text-stone-600'
          }`}>{statusLabel}</span>
        </div>
        <div className="flex flex-wrap gap-4 text-sm text-stone-600">
          <span className="flex items-center gap-1"><Scissors className="h-4 w-4 text-[#6b0f1a]" />{serviceMap[appointment.service]?.name || appointment.service}</span>
          <span className="flex items-center gap-1"><Calendar className="h-4 w-4 text-[#6b0f1a]" />{format(parseISO(appointment.date), 'EEEE d MMMM', { locale: nl })}</span>
          <span className="flex items-center gap-1"><Clock className="h-4 w-4 text-[#6b0f1a]" />{appointment.time}</span>
        </div>
        <div className="flex flex-wrap gap-4 text-sm text-stone-500">
          <span className="flex items-center gap-1"><Mail className="h-4 w-4" />{appointment.email || '—'}</span>
          {appointment.phone && <span className="flex items-center gap-1"><Phone className="h-4 w-4" />{appointment.phone}</span>}
        </div>
        {appointment.notes && <p className="text-sm text-stone-500 flex items-start gap-1"><FileText className="h-4 w-4 mt-0.5 flex-shrink-0" />{appointment.notes}</p>}
        {appointment.no_show ? <p className="text-sm font-semibold text-red-600 flex items-center gap-1"><UserX className="h-4 w-4" />Niet verschenen</p> : null}
        {!appointment.no_show && (appointment.no_show_history || 0) > 0 ? <p className="text-sm font-semibold text-red-600 flex items-center gap-1"><AlertTriangle className="h-4 w-4" />Let op: eerder {appointment.no_show_history}x niet verschenen</p> : null}
      </div>
      <div className="mt-4 lg:mt-0 lg:ml-4 flex-shrink-0 flex gap-2">
        <Button variant="outline" size="sm" onClick={onMove} className="gap-2 border-blue-500 text-blue-600">
          <ArrowRight className="h-4 w-4" />Verplaatsen
        </Button>
        <Button variant="destructive" size="sm" onClick={onDelete} className="gap-2">
          <Trash2 className="h-4 w-4" />Verwijderen
        </Button>
      </div>
    </div>
  );
}
