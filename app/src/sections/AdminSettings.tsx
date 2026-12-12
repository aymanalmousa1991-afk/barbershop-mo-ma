import { useState, useEffect } from 'react';
import { localDateStr } from '@/lib/utils';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Loader2, Plus, X, Save, Trash2, Calendar, Coffee } from 'lucide-react';
import { toast } from 'sonner';
import { BarberManagement } from './BarberManagement';
import { SERVICE_CATEGORIES, categoryTitle, groupByCategory } from '@/lib/serviceCategories';
import { BlockedCustomersManager } from './BlockedCustomersManager';
import { RebookSettings } from './RebookSettings';
import { ReviewSettings } from './ReviewSettings';

const API_URL = import.meta.env.VITE_API_URL || '/api';

interface Service {
  key: string;
  name: string;
  duration: number;
  price: number;
  description: string;
  is_active: number;
  category?: string;
  sort_order?: number;
}

interface BarberAbsence {
  id?: number;
  barber_name: string;
  date: string;
  end_date?: string | null; // leeg = één dag
  start_time: string | null;
  end_time: string | null;
  reason: string;
  is_full_day: number;
}


export function AdminSettings() {
  const [services, setServices] = useState<Service[]>([]);
  const [absences, setAbsences] = useState<BarberAbsence[]>([]);
  const [barberList, setBarberList] = useState<{ name: string; display_name: string }[]>([]);
  const barberLabel = (name: string) => barberList.find(b => b.name === name)?.display_name || name;
  const [loading, setLoading] = useState(true);
  const [editingService, setEditingService] = useState<Service | null>(null);
  const [showServiceDialog, setShowServiceDialog] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [newAbsence, setNewAbsence] = useState<BarberAbsence>({
    barber_name: '',
    date: localDateStr(),
    end_date: localDateStr(),
    start_time: '09:00',
    end_time: '17:00',
    reason: '',
    is_full_day: 0,
  });

  const token = localStorage.getItem('token');

  const loadData = async () => {
    setLoading(true);
    try {
      const [svcRes, absRes, barRes] = await Promise.all([
        fetch(`${API_URL}/admin/services`, { headers: { Authorization: `Bearer ${token}` } }),
        fetch(`${API_URL}/admin/absences`, { headers: { Authorization: `Bearer ${token}` } }),
        fetch(`${API_URL}/admin/barbers`, { headers: { Authorization: `Bearer ${token}` } }),
      ]);
      const svc = await svcRes.json();
      const abs = await absRes.json();
      const bar = await barRes.json();
      if (svc.success) setServices(svc.data);
      if (abs.success) setAbsences(abs.data);
      if (bar.success) {
        const active = (bar.data || []).filter((b: any) => b.is_active);
        setBarberList(active);
        // Standaard de eerste kapper selecteren
        setNewAbsence(prev => (prev.barber_name ? prev : { ...prev, barber_name: active[0]?.name || '' }));
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadData(); }, []);

  // === SERVICES ===

        const saveService = async (service: Service) => {
    if (!service.name.trim()) { toast.error('Vul een naam in'); return; }
    if (!service.category) { toast.error('Kies een categorie'); return; }
    if (!service.duration || service.duration < 5) { toast.error('Vul een duur van minimaal 5 minuten in'); return; }
    setIsSaving(true);
    try {
      // Check of deze service al bestaat in de opgehaalde lijst
      const isExisting = services.some(s => s.key === service.key);
      if (isExisting) {
        const res = await fetch(`${API_URL}/admin/services/${service.key}`, {
          method: 'PUT',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(service),
        });
        if (!res.ok) {
          const err = await res.json();
          throw new Error(err.error || 'Update mislukt');
        }
      } else {
        const res = await fetch(`${API_URL}/admin/services`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(service),
        });
        if (!res.ok) {
          const err = await res.json();
          throw new Error(err.error || 'Aanmaken mislukt');
        }
      }
      await loadData();
      setShowServiceDialog(false);
      setEditingService(null);
      toast.success('Dienst opgeslagen!');
    } catch (err) {
      console.error(err);
      toast.error('Fout bij opslaan: ' + (err instanceof Error ? err.message : 'Onbekende fout'));
    } finally {
      setIsSaving(false);
    }
  };

  const deleteService = async (key: string) => {
    if (!confirm('Weet je zeker dat je deze dienst wilt verwijderen?')) return;
    await fetch(`${API_URL}/admin/services/${key}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
    await loadData();
  };

  // === ABSENCES ===

  const saveAbsence = async () => {
    const a = newAbsence;
    const endDate = a.end_date || a.date;
    if (!a.barber_name) { toast.error('Kies een kapper'); return; }
    if (endDate < a.date) { toast.error('De einddatum moet op of na de begindatum liggen'); return; }
    if (!a.is_full_day && endDate === a.date && (a.end_time || '') <= (a.start_time || '')) {
      toast.error('De eindtijd moet na de begintijd liggen'); return;
    }
    setIsSaving(true);
    try {
      const res = await fetch(`${API_URL}/admin/absences`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...a, end_date: endDate }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) throw new Error(data.error || 'Opslaan mislukt');
      toast.success(`Afwezigheid van ${barberLabel(a.barber_name)} opgeslagen`);
      await loadData();
      setNewAbsence({
        barber_name: newAbsence.barber_name,
        date: localDateStr(),
        end_date: localDateStr(),
        start_time: '09:00',
        end_time: '17:00',
        reason: '',
        is_full_day: 0,
      });
    } catch (err) {
      console.error(err);
      toast.error(err instanceof Error ? err.message : 'Opslaan mislukt');
    } finally {
      setIsSaving(false);
    }
  };

  const deleteAbsence = async (id: number) => {
    if (!confirm('Weet je zeker dat je deze afwezigheid wilt verwijderen?')) return;
    await fetch(`${API_URL}/admin/absences/${id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
    await loadData();
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-6 w-6 animate-spin text-stone-500" />
      </div>
    );
  }

  return (
    <div>
      <h1 className="text-3xl font-bold text-[#1a1a1a] logo-font mb-8">Instellingen</h1>

      <Tabs defaultValue="home">
        <TabsList className="bg-stone-100 mb-6 w-full justify-start overflow-x-auto flex-nowrap h-auto gap-1 p-1">
            <TabsTrigger value="home" className="data-[state=active]:bg-[#6b0f1a] data-[state=active]:text-white text-xs sm:text-sm whitespace-nowrap px-2 sm:px-3">
              Home Teksten
            </TabsTrigger>
            <TabsTrigger value="services" className="data-[state=active]:bg-[#6b0f1a] data-[state=active]:text-white text-xs sm:text-sm whitespace-nowrap px-2 sm:px-3">
              Diensten
            </TabsTrigger>
                      <TabsTrigger value="absences" className="data-[state=active]:bg-[#6b0f1a] data-[state=active]:text-white text-xs sm:text-sm whitespace-nowrap px-2 sm:px-3">
              Afwezigheid
            </TabsTrigger>
            <TabsTrigger value="booking" className="data-[state=active]:bg-[#6b0f1a] data-[state=active]:text-white text-xs sm:text-sm whitespace-nowrap px-2 sm:px-3">
              Boekingen
            </TabsTrigger>
                                          <TabsTrigger value="barbers" className="data-[state=active]:bg-[#6b0f1a] data-[state=active]:text-white text-xs sm:text-sm whitespace-nowrap px-2 sm:px-3">
              Kappers
            </TabsTrigger>
            <TabsTrigger value="blocked" className="data-[state=active]:bg-[#6b0f1a] data-[state=active]:text-white text-xs sm:text-sm whitespace-nowrap px-2 sm:px-3">
              Geblokkeerd
            </TabsTrigger>
          </TabsList>

        {/* HOME CONTENT TAB */}
        <TabsContent value="home">
          <HomeContentEditor />
        </TabsContent>

        {/* SERVICES TAB */}
        <TabsContent value="services">
          <Card className="border-0 shadow-lg">
            <CardHeader className="flex flex-row items-center justify-between bg-gradient-to-r from-[#6b0f1a] to-[#8b1523]">
              <CardTitle className="text-white flex items-center gap-2">
                <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6V4m0 2a2 2 0 100 4m0-4a2 2 0 110 4m-6 8a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4m6 6v10m6-2a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4" /></svg>
                Diensten
              </CardTitle>
              <Button size="sm" onClick={() => { setEditingService({ key: '', name: '', duration: 30, price: 0, description: '', is_active: 1, category: '' }); setShowServiceDialog(true); }}
                className="bg-[#d4af37] text-[#1a1a1a] hover:bg-[#b8941f]">
                <Plus className="h-4 w-4 mr-1" />Nieuwe dienst
              </Button>
            </CardHeader>
            <CardContent className="p-6">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-left text-stone-500">
                      <th className="pb-3 pr-4">Categorie</th>
                      <th className="pb-3 pr-4">Naam</th>
                      <th className="pb-3 pr-4">Duur (min)</th>
                      <th className="pb-3 pr-4">Prijs (&euro;)</th>
                      <th className="pb-3 pr-4">Actief</th>
                      <th className="pb-3 pr-4"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {groupByCategory(services).flatMap(g => g.services).map((s) => (
                      <tr key={s.key} className="border-b border-stone-100 hover:bg-stone-50">
                        <td className="py-3 pr-4 text-stone-500 whitespace-nowrap">{categoryTitle(s.category)}</td>
                        <td className="py-3 pr-4 font-medium">{s.name}</td>
                        <td className="py-3 pr-4">{s.duration}</td>
                        <td className="py-3 pr-4">&euro; {s.price}</td>
                        <td className="py-3 pr-4">{s.is_active ? 'Actief' : 'Inactief'}</td>
                        <td className="py-3">
                          <div className="flex gap-2">
                            <Button variant="outline" size="sm" onClick={() => { setEditingService(s); setShowServiceDialog(true); }}>
                              <Save className="h-3.5 w-3.5 mr-1" />Bewerk
                            </Button>
                            <Button variant="destructive" size="sm" onClick={() => deleteService(s.key)}>
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {services.length === 0 && (
                <div className="text-center py-8 text-stone-500">Nog geen diensten toegevoegd.</div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ABSENCES TAB */}
        <TabsContent value="absences">
          <div className="grid md:grid-cols-2 gap-6">
            {/* Nieuwe afwezigheid: van (datum + tijd) tot (datum + tijd), of hele dagen */}
            <Card className="border-0 shadow-lg">
              <CardHeader className="bg-gradient-to-r from-[#6b0f1a] to-[#8b1523]">
                <CardTitle className="text-white">Nieuwe Afwezigheid</CardTitle>
              </CardHeader>
              <CardContent className="p-6 space-y-4">
                <div>
                  <Label>Kapper</Label>
                  <select className="w-full mt-1 p-2 border rounded bg-white" value={newAbsence.barber_name}
                    onChange={(e) => setNewAbsence({ ...newAbsence, barber_name: e.target.value })}>
                    {barberList.map(b => <option key={b.name} value={b.name}>{b.display_name}</option>)}
                  </select>
                </div>
                <div className="flex items-center gap-2">
                  <input type="checkbox" id="fullDay" checked={newAbsence.is_full_day === 1}
                    onChange={(e) => setNewAbsence({ ...newAbsence, is_full_day: e.target.checked ? 1 : 0 })} />
                  <Label htmlFor="fullDay">Hele dag(en) afwezig</Label>
                </div>
                <div>
                  <Label>Van</Label>
                  <div className="flex gap-2 mt-1">
                    <Input type="date" value={newAbsence.date} className="flex-1"
                      onChange={(e) => {
                        const date = e.target.value;
                        // Einddatum schuift mee als die anders vóór de begindatum zou liggen
                        const end = !newAbsence.end_date || newAbsence.end_date < date ? date : newAbsence.end_date;
                        setNewAbsence({ ...newAbsence, date, end_date: end });
                      }} />
                    {newAbsence.is_full_day !== 1 && (
                      <Input type="time" step={300} value={newAbsence.start_time || '09:00'} className="w-28"
                        onChange={(e) => setNewAbsence({ ...newAbsence, start_time: e.target.value })} />
                    )}
                  </div>
                </div>
                <div>
                  <Label>Tot en met</Label>
                  <div className="flex gap-2 mt-1">
                    <Input type="date" value={newAbsence.end_date || newAbsence.date} min={newAbsence.date} className="flex-1"
                      onChange={(e) => setNewAbsence({ ...newAbsence, end_date: e.target.value })} />
                    {newAbsence.is_full_day !== 1 && (
                      <Input type="time" step={300} value={newAbsence.end_time || '17:00'} className="w-28"
                        onChange={(e) => setNewAbsence({ ...newAbsence, end_time: e.target.value })} />
                    )}
                  </div>
                  <p className="text-xs text-stone-400 mt-1">
                    {newAbsence.is_full_day === 1
                      ? 'Bijv. vakantie: hele dagen van de begin- t/m de einddatum.'
                      : 'Bijv. maandag 14:00 tot woensdag 12:00: de dagen ertussen zijn helemaal geblokkeerd.'}
                  </p>
                </div>
                <div>
                  <Label>Reden (optioneel)</Label>
                  <Input value={newAbsence.reason}
                    onChange={(e) => setNewAbsence({ ...newAbsence, reason: e.target.value })} placeholder="vakantie, ziek, etc." />
                </div>
                <Button onClick={saveAbsence} disabled={isSaving} className="w-full bg-[#6b0f1a]">
                  {isSaving ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Opslaan...</> : 'Toevoegen'}
                </Button>
              </CardContent>
            </Card>

            {/* Overzicht: lopende en komende afwezigheden */}
            <Card className="border-0 shadow-lg">
              <CardHeader className="bg-gradient-to-r from-[#6b0f1a] to-[#8b1523]">
                <CardTitle className="text-white">Geplande Afwezigheid</CardTitle>
              </CardHeader>
              <CardContent className="p-6">
                {(() => {
                  const today = localDateStr();
                  const upcoming = absences
                    .filter(a => (a.end_date || a.date) >= today)
                    .sort((a, b) => a.date.localeCompare(b.date) || (a.start_time || '').localeCompare(b.start_time || ''));
                  const fmtDay = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString('nl-NL', { weekday: 'short', day: 'numeric', month: 'short' });
                  if (upcoming.length === 0) {
                    return (
                      <div className="text-center py-8 text-stone-500">
                        <Calendar className="h-8 w-8 mx-auto mb-2 opacity-50" />
                        Geen afwezigheden gepland
                      </div>
                    );
                  }
                  return (
                    <div className="space-y-3 max-h-96 overflow-y-auto">
                      {upcoming.map((abs) => {
                        const end = abs.end_date || abs.date;
                        const multiDay = end !== abs.date;
                        const when = abs.is_full_day
                          ? (multiDay ? `${fmtDay(abs.date)} t/m ${fmtDay(end)} · hele dagen` : `${fmtDay(abs.date)} · hele dag`)
                          : (multiDay ? `${fmtDay(abs.date)} ${abs.start_time} t/m ${fmtDay(end)} ${abs.end_time}` : `${fmtDay(abs.date)} · ${abs.start_time} – ${abs.end_time}`);
                        return (
                          <div key={abs.id} className="flex items-center justify-between gap-2 bg-stone-50 rounded-lg p-3">
                            <div className="min-w-0">
                              <p className="font-medium text-sm">{barberLabel(abs.barber_name)}</p>
                              <p className="text-xs text-stone-600">{when}</p>
                              {abs.reason && <p className="text-xs text-stone-500 italic">{abs.reason}</p>}
                            </div>
                            <Button variant="ghost" size="sm" onClick={() => deleteAbsence(abs.id!)} className="text-red-500 hover:text-red-700" title="Verwijderen">
                              <X className="h-4 w-4" />
                            </Button>
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

                        {/* BOOKING SETTINGS TAB */}
        <TabsContent value="booking">
          <BookingSettings />
        </TabsContent>

                                {/* BARBERS TAB */}
        <TabsContent value="barbers">
          <BarberManagement />
        </TabsContent>

        {/* GEBLOKKEERDE KLANTEN (no-shows) */}
        <TabsContent value="blocked">
          <BlockedCustomersManager />
        </TabsContent>
      </Tabs>

      {/* Service Dialog */}
      <Dialog open={showServiceDialog} onOpenChange={setShowServiceDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingService?.key ? 'Dienst Bewerken' : 'Nieuwe Dienst'}</DialogTitle>
          </DialogHeader>
          {editingService && (
            <div className="space-y-4 py-4">
              <div>
                <Label>Naam</Label>
                <Input value={editingService.name} onChange={(e) => setEditingService({ ...editingService, name: e.target.value })} placeholder="Knippen + Stylen" />
              </div>
              <div>
                <Label>Categorie</Label>
                <select
                  className="w-full mt-1 p-2 border rounded bg-white"
                  value={editingService.category || ''}
                  onChange={(e) => setEditingService({ ...editingService, category: e.target.value })}
                >
                  <option value="" disabled>Kies een categorie…</option>
                  {SERVICE_CATEGORIES.map(c => <option key={c.key} value={c.key}>{c.title}</option>)}
                </select>
                <p className="text-xs text-stone-400 mt-1">Bepaalt onder welk kopje de dienst op de tarievenpagina en bij online boeken staat.</p>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label>Duur (minuten)</Label>
                  <Input type="number" value={editingService.duration} onChange={(e) => setEditingService({ ...editingService, duration: parseInt(e.target.value) || 0 })} />
                </div>
                <div>
                  <Label>Prijs (&euro;)</Label>
                  <Input type="number" step="0.01" value={editingService.price} onChange={(e) => setEditingService({ ...editingService, price: parseFloat(e.target.value) || 0 })} />
                </div>
              </div>
              <div>
                <Label>Beschrijving</Label>
                <textarea className="w-full mt-1 p-2 border rounded" rows={3} value={editingService.description || ''}
                  onChange={(e) => setEditingService({ ...editingService, description: e.target.value })} />
              </div>
              <div className="flex items-center gap-2">
                <input type="checkbox" id="isActive" checked={editingService.is_active === 1}
                  onChange={(e) => setEditingService({ ...editingService, is_active: e.target.checked ? 1 : 0 })} />
                <Label htmlFor="isActive">Actief (zichtbaar in boekingssysteem)</Label>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowServiceDialog(false)}>Annuleren</Button>
            <Button onClick={() => editingService && saveService(editingService)} disabled={isSaving} className="bg-[#6b0f1a]">
              {isSaving ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Opslaan...</> : 'Opslaan'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
{/* HomeContentEditor component */}
function HomeContentEditor() {
  const [content, setContent] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);
  const [heroUploading, setHeroUploading] = useState(false);
  const [heroPreview, setHeroPreview] = useState<string | null>(null);
  const token = localStorage.getItem('token');

  useEffect(() => {
    fetchContent();
  }, []);

    const fetchContent = async () => {
    try {
      const [contentRes, heroRes] = await Promise.all([
        fetch(`${API_URL}/home-content`),
        fetch(`${API_URL}/hero-image`),
      ]);
      const data = await contentRes.json();
      if (data.success) setContent(data.data || {});
            const heroData = await heroRes.json();
            if (heroData.success && heroData.data?.url) {
              const ts = heroData.data.updated_at ? `?t=${Date.parse(heroData.data.updated_at)}` : `?t=${Date.now()}`;
              const baseUrl = API_URL.replace('/api', '');
              const fullUrl = heroData.data.url.startsWith('/') ? `${baseUrl}${heroData.data.url}` : heroData.data.url;
              setHeroPreview(`${fullUrl}${ts}`);
            }
            const heroData2 = await heroRes.json();
            if (heroData2.success && heroData2.data?.url) {
              const ts = heroData2.data.updated_at ? `?t=${Date.parse(heroData2.data.updated_at)}` : `?t=${Date.now()}`;
              const baseUrl = API_URL.replace('/api', '');
              const fullUrl = heroData2.data.url.startsWith('/') ? `${baseUrl}${heroData2.data.url}` : heroData2.data.url;
              setHeroPreview(`${fullUrl}${ts}`);
            }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

        const saveSection = async (section: string) => {
    setSaving(section);
    try {
      const res = await fetch(`${API_URL}/admin/home-content`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ section, content: content[section] || '' }),
      });
      const data = await res.json();
      if (data.success) {
        toast.success('Opgeslagen!');
      } else {
        toast.error('Fout bij opslaan');
      }
      await fetchContent();
    } catch (err) {
      console.error(err);
      toast.error('Fout bij opslaan');
    } finally {
      setSaving(null);
    }
  };

  const handleHeroUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setHeroUploading(true);
    try {
      const formData = new FormData();
      formData.append('hero', file);
      const res = await fetch(`${API_URL}/admin/upload-hero`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });
      const data = await res.json();
            if (data.success) {
        const ts = data.data.updated_at ? `?t=${Date.parse(data.data.updated_at)}` : `?t=${Date.now()}`;
        setHeroPreview(`${data.data.url}${ts}`);
        toast.success('Hero foto bijgewerkt!');
      } else {
        toast.error(data.error || 'Upload mislukt');
      }
    } catch (err) {
      console.error(err);
      toast.error('Upload mislukt');
    } finally {
      setHeroUploading(false);
    }
  };

  if (loading) {
    return <div className="flex justify-center py-20"><Loader2 className="h-6 w-6 animate-spin text-stone-500" /></div>;
  }

    const sections = [
    { key: 'hero_title', label: 'Hero Titel', type: 'text', default: 'Jouw Stijl, Ons Vakmanschap' },
    { key: 'hero_subtitle', label: 'Hero Ondertitel', type: 'textarea', default: 'Welkom bij Barbershop Mo&Ma. Ontdek de beste barbershop in Volendam voor herenkapsels, baarden, bartrimmen en meer.' },
    { key: 'opening_hours_title', label: 'Openingstijden Titel', type: 'text', default: 'Openingstijden' },
    { key: 'opening_ma', label: 'Openingstijden Maandag', type: 'text', default: '10:00 - 18:00' },
    { key: 'opening_di_vr', label: 'Openingstijden Di-Vrij', type: 'text', default: '09:00 - 18:00' },
    { key: 'opening_za', label: 'Openingstijden Zaterdag', type: 'text', default: '08:00 - 17:00' },
    { key: 'opening_zo', label: 'Openingstijden Zondag', type: 'text', default: 'Gesloten' },
        { key: 'opening_afspraak', label: 'Op afspraak (dagen + tekst)', type: 'text', default: 'Ma, Di, Vr, Za: uitsluitend op afspraak' },
    { key: 'opening_inloop', label: 'Inloop (dagen + tekst)', type: 'text', default: 'Wo, Do: Inloop' },
    { key: 'welcome_text', label: 'Welkomsttekst Home', type: 'textarea', default: 'Welkom bij Barbershop Mo&Ma, d� mannenkapper van Edam-Volendam.' },
  ];

    return (
    <div className="space-y-6">
      {/* Hero Foto Upload */}
      <Card className="border-0 shadow-lg">
        <CardHeader className="bg-gradient-to-r from-[#6b0f1a] to-[#8b1523]">
          <CardTitle className="text-white flex items-center gap-2">
            <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg>
            Hero / Banner Foto
          </CardTitle>
        </CardHeader>
        <CardContent className="p-6">
          <div className="space-y-4">
            {heroPreview && (
              <div className="relative rounded-lg overflow-hidden border border-stone-200">
                <img src={heroPreview} alt="Huidige hero" className="w-full h-48 object-cover" />
                <p className="text-xs text-stone-500 mt-1">Huidige hero afbeelding</p>
              </div>
            )}
            <div className="flex items-center gap-4">
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleHeroUpload}
                className="block w-full text-sm text-stone-500 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-semibold file:bg-[#6b0f1a] file:text-white hover:file:bg-[#8b1523]"
              />
              {heroUploading && <Loader2 className="h-5 w-5 animate-spin text-[#6b0f1a]" />}
            </div>
            <p className="text-xs text-stone-400">Aangeraden formaat: 1920x1080px of groter. JPG, PNG of WebP (max 10MB)</p>
          </div>
        </CardContent>
      </Card>


      {/* Home Teksten */}
      <Card className="border-0 shadow-lg">
        <CardHeader className="bg-gradient-to-r from-[#6b0f1a] to-[#8b1523]">
          <CardTitle className="text-white flex items-center gap-2">
            <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" /></svg>
            Home Pagina Teksten
          </CardTitle>
          <p className="text-white/60 text-xs mt-1">
            Pas de teksten op de home pagina aan. Wijzigingen worden direct opgeslagen.
          </p>
        </CardHeader>
        <CardContent className="p-6">
        <div className="space-y-6">
          {sections.map((section) => (
            <div key={section.key} className="border-b border-stone-100 pb-4">
              <Label className="font-semibold text-[#1a1a1a]">{section.label}</Label>
              {section.default && section.default !== (content[section.key] || "") && (
                <span className="ml-2 text-xs text-stone-400">(origineel: <em>{section.default}</em>)</span>
              )}
              {section.type === 'textarea' ? (
                <textarea
                  className="w-full mt-2 p-3 border rounded-lg text-sm min-h-[100px]"
                  value={content[section.key] || ''}
                  onChange={(e) => setContent({ ...content, [section.key]: e.target.value })}
                />
              ) : (
                <Input
                  className="mt-2"
                  value={content[section.key] || ''}
                  onChange={(e) => setContent({ ...content, [section.key]: e.target.value })}
                />
              )}
                            <Button
                        size="sm"
                        onClick={() => saveSection(section.key)}
                        disabled={saving === section.key}
                        className="mt-2 bg-[#6b0f1a]"
                      >
                        {saving === section.key ? <><Loader2 className="h-3 w-3 mr-1 animate-spin" />...</> : 'Opslaan'}
                      </Button>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          </div>
        );
      }

function BookingSettings() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [weeksAhead, setWeeksAhead] = useState('8');
  const [siteClosed, setSiteClosed] = useState(false);
  const token = localStorage.getItem('token');

  const loadSettings = async () => {
    try {
      const res = await fetch(`${API_URL}/home-content`);
      const data = await res.json();
      if (data.success) {
        const c = data.data || {};
        setWeeksAhead(c.booking_weeks_ahead || '8');
        setSiteClosed(c.maintenance_mode === '1');
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadSettings(); }, []);

  const saveSetting = async (section: string, content: string) => {
    const res = await fetch(`${API_URL}/admin/home-content`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ section, content }),
    });
    if (!res.ok) throw new Error('Opslaan mislukt');
  };

  // Website tijdelijk sluiten of weer openen voor klanten
  const toggleSite = async () => {
    const close = !siteClosed;
    if (!confirm(close
      ? 'Website sluiten? Klanten zien dan een onderhoudspagina en kunnen niet online boeken.'
      : 'Website weer openen? Klanten kunnen dan direct online boeken.')) return;
    setSaving(true);
    try {
      await saveSetting('maintenance_mode', close ? '1' : '0');
      setSiteClosed(close);
      toast.success(close ? 'Website is gesloten voor klanten' : 'Website is weer open');
    } catch (err) {
      console.error(err);
      toast.error('Opslaan mislukt');
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await saveSetting('booking_weeks_ahead', String(parseInt(weeksAhead, 10) || 8));
      toast.success('Boekingsinstellingen opgeslagen!');
      await loadSettings();
    } catch (err) {
      console.error(err);
      toast.error('Opslaan mislukt');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <div className="flex justify-center py-20"><Loader2 className="h-6 w-6 animate-spin text-stone-500" /></div>;
  }

  return (
    <div className="space-y-6">
      {/* Website open/gesloten */}
      <Card className={'border-2 shadow-lg ' + (siteClosed ? 'border-red-300 bg-red-50' : 'border-green-300 bg-green-50')}>
        <CardContent className="p-6 flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0 max-w-xl">
            <p className={'font-bold ' + (siteClosed ? 'text-red-800' : 'text-green-800')}>
              {siteClosed ? 'Website is GESLOTEN voor klanten' : 'Website is OPEN voor klanten'}
            </p>
            <p className="text-sm text-stone-700 mt-1">
              {siteClosed
                ? 'Klanten zien een onderhoudspagina en kunnen niet online boeken. Zolang je bent ingelogd, zie jij de site gewoon.'
                : 'Klanten kunnen de website bekijken en online boeken.'}
            </p>
          </div>
          <Button onClick={toggleSite} disabled={saving} variant={siteClosed ? 'default' : 'destructive'} className={siteClosed ? 'bg-green-700 hover:bg-green-800' : ''}>
            {siteClosed ? 'Website openen' : 'Website tijdelijk sluiten'}
          </Button>
        </CardContent>
      </Card>

      {/* Weken vooruit */}
      <Card className="border-0 shadow-lg">
        <CardHeader className="bg-gradient-to-r from-[#6b0f1a] to-[#8b1523]">
          <CardTitle className="text-white flex items-center gap-2">
            <Calendar className="h-5 w-5" />
            Hoe ver vooruit boeken
          </CardTitle>
        </CardHeader>
        <CardContent className="p-6 space-y-4">
          <p className="text-sm text-stone-600">
            Stel in hoeveel weken vooruit klanten een afspraak mogen maken.
          </p>
          <div>
            <Label>Aantal weken vooruit</Label>
            <Input
              type="number"
              min={1}
              max={52}
              value={weeksAhead}
              onChange={(e) => setWeeksAhead(e.target.value)}
              className="mt-1"
            />
            <p className="text-xs text-stone-400 mt-1">Bijv. 8 = klanten kunnen max. 8 weken vooruit plannen.</p>
          </div>
          <Button onClick={handleSave} disabled={saving} className="w-full bg-[#6b0f1a]">
            {saving ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Opslaan...</> : <><Save className="h-4 w-4 mr-2" />Opslaan</>}
          </Button>
        </CardContent>
      </Card>

      <div>
        <BarberBreaksManager />
      </div>

      <div>
        <RebookSettings />
      </div>

      <div>
        <ReviewSettings />
      </div>
    </div>
  );
}

// ========== PAUZES PER KAPPER ==========

interface BarberBreak {
  id: number;
  barber_name: string;
  start_time: string;
  end_time: string;
  days: string;
}

// Weekdagen zoals JS getDay(): 1=ma ... 6=za (zondag gesloten)
const WEEKDAYS = [
  { value: '1', label: 'Ma' },
  { value: '2', label: 'Di' },
  { value: '3', label: 'Wo' },
  { value: '4', label: 'Do' },
  { value: '5', label: 'Vr' },
  { value: '6', label: 'Za' },
];

function BarberBreaksManager() {
  const [barbers, setBarbers] = useState<{ name: string; display_name: string }[]>([]);
  const [breaks, setBreaks] = useState<BarberBreak[]>([]);
  // Niet-opgeslagen wijzigingen per pauze-id. Nieuwe (nog niet opgeslagen) pauzes hebben een negatief id.
  const [drafts, setDrafts] = useState<Record<number, BarberBreak>>({});
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const token = localStorage.getItem('token');
  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
  const hasUnsaved = Object.keys(drafts).length > 0;

  const loadBreaks = async () => {
    const res = await fetch(`${API_URL}/admin/breaks`, { headers });
    const data = await res.json();
    if (data.success) setBreaks(data.data || []);
  };

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch(`${API_URL}/admin/barbers`, { headers });
        const data = await res.json();
        if (data.success) setBarbers((data.data || []).filter((b: any) => b.is_active));
        await loadBreaks();
      } catch (err) {
        console.error(err);
        toast.error('Pauzes laden mislukt');
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  // Waarschuw bij het sluiten/verversen van de pagina als er nog niet-opgeslagen pauzes zijn
  useEffect(() => {
    if (!hasUnsaved) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [hasUnsaved]);

  const request = async (url: string, method: string, body?: object) => {
    const res = await fetch(url, { method, headers, body: body ? JSON.stringify(body) : undefined });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) throw new Error(data.error || 'Er ging iets mis');
    return data;
  };

  // Alleen de draft van deze pauze weghalen; wijzigingen aan andere pauzes blijven staan
  const dropDraft = (id: number) => setDrafts(prev => { const next = { ...prev }; delete next[id]; return next; });

  // Nieuwe pauze: eerst alleen lokaal, pas opgeslagen na "Opslaan"
  const addBreak = (barber_name: string) => {
    const id = -Date.now();
    setDrafts(prev => ({ ...prev, [id]: { id, barber_name, start_time: '', end_time: '', days: WEEKDAYS.map(d => d.value).join(',') } }));
  };

  const validate = (br: BarberBreak): string | null => {
    if (!br.start_time || !br.end_time) return 'Vul een begin- en eindtijd in';
    if (br.start_time >= br.end_time) return 'De eindtijd moet na de begintijd liggen';
    if (!br.days.split(',').filter(Boolean).length) return 'Kies minstens één dag';
    return null;
  };

  const saveBreak = async (br: BarberBreak) => {
    const problem = validate(br);
    if (problem) { toast.error(problem); return; }
    setBusyId(br.id);
    try {
      const body = { barber_name: br.barber_name, start_time: br.start_time, end_time: br.end_time, days: br.days.split(',').filter(Boolean) };
      if (br.id < 0) await request(`${API_URL}/admin/breaks`, 'POST', body);
      else await request(`${API_URL}/admin/breaks/${br.id}`, 'PUT', body);
      dropDraft(br.id);
      await loadBreaks();
      toast.success(`Pauze ${br.start_time}–${br.end_time} opgeslagen`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Opslaan mislukt');
    } finally {
      setBusyId(null);
    }
  };

  const deleteBreak = async (br: BarberBreak) => {
    if (br.id < 0) { dropDraft(br.id); return; } // nieuwe pauze die nog niet bestond
    if (!confirm(`Pauze ${br.start_time}–${br.end_time} verwijderen?`)) return;
    setBusyId(br.id);
    try {
      await request(`${API_URL}/admin/breaks/${br.id}`, 'DELETE');
      dropDraft(br.id);
      await loadBreaks();
      toast.success('Pauze verwijderd');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Verwijderen mislukt');
    } finally {
      setBusyId(null);
    }
  };

  const updateDraft = (br: BarberBreak, changes: Partial<BarberBreak>) => {
    setDrafts(prev => ({ ...prev, [br.id]: { ...(prev[br.id] || br), ...changes } }));
  };

  const toggleDay = (br: BarberBreak, day: string) => {
    const days = br.days.split(',').filter(Boolean);
    const next = days.includes(day) ? days.filter(d => d !== day) : [...days, day];
    updateDraft(br, { days: next.sort().join(',') });
  };

  return (
    <Card className="border-0 shadow-lg">
      <CardHeader className="bg-gradient-to-r from-[#6b0f1a] to-[#8b1523]">
        <CardTitle className="text-white flex items-center gap-2">
          <Coffee className="h-5 w-5" />
          Pauzes per kapper
        </CardTitle>
      </CardHeader>
      <CardContent className="p-4 sm:p-6 space-y-6">
        <p className="text-sm text-stone-600">
          Stel per kapper één of meer vaste pauzes in. Een pauze herhaalt zich elke week op de gekozen dagen.
          Klanten kunnen tijdens een pauze geen afspraak boeken; in de agenda zie je de pauze grijs.
        </p>

        {hasUnsaved && (
          <div className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800">
            Je hebt pauzes die nog <strong>niet zijn opgeslagen</strong>. Klik bij elke gele pauze op <strong>Opslaan</strong>, anders gelden ze niet.
          </div>
        )}

        {loading ? (
          <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin text-stone-500" /></div>
        ) : barbers.map(barber => {
          const saved = breaks.filter(b => b.barber_name === barber.name);
          const added = Object.values(drafts).filter(d => d.id < 0 && d.barber_name === barber.name);
          const rows = [...saved, ...added];
          return (
            <div key={barber.name} className="border rounded-lg p-3 sm:p-4">
              <div className="flex items-center justify-between gap-2 mb-3">
                <h3 className="font-bold text-[#6b0f1a]">{barber.display_name}</h3>
                <Button size="sm" variant="outline" onClick={() => addBreak(barber.name)}>
                  <Plus className="h-4 w-4 mr-1" />Pauze
                </Button>
              </div>

              {rows.length === 0 && <p className="text-sm text-stone-400">Geen pauzes ingesteld.</p>}

              <div className="space-y-3">
                {rows.map(original => {
                  const br = drafts[original.id] || original;
                  const isNew = original.id < 0;
                  const dirty = !!drafts[original.id];
                  const days = br.days.split(',');
                  const busy = busyId === original.id;
                  return (
                    <div key={original.id} className={'rounded-md p-3 space-y-3 ' + (dirty ? 'bg-amber-50 border border-amber-300' : 'bg-stone-50')}>
                      {dirty && (
                        <p className="text-xs font-semibold text-amber-700">
                          {isNew ? 'Nieuwe pauze – vul de tijden in en klik op Opslaan' : 'Gewijzigd – nog niet opgeslagen'}
                        </p>
                      )}
                      <div className="flex flex-wrap items-end gap-3">
                        <div>
                          <Label className="text-xs">Van</Label>
                          <Input type="time" step={300} value={br.start_time} onChange={(e) => updateDraft(original, { start_time: e.target.value })} className="mt-1 w-28" />
                        </div>
                        <div>
                          <Label className="text-xs">Tot</Label>
                          <Input type="time" step={300} value={br.end_time} onChange={(e) => updateDraft(original, { end_time: e.target.value })} className="mt-1 w-28" />
                        </div>
                        <div className="flex gap-2 ml-auto">
                          {dirty && !isNew && (
                            <Button size="sm" variant="ghost" onClick={() => dropDraft(original.id)} disabled={busy}>Annuleren</Button>
                          )}
                          {dirty && (
                            <Button size="sm" onClick={() => saveBreak(br)} disabled={busy} className="bg-[#6b0f1a]">
                              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <><Save className="h-4 w-4 mr-1" />Opslaan</>}
                            </Button>
                          )}
                          <Button size="sm" variant="ghost" onClick={() => deleteBreak(br)} disabled={busy} className="text-red-500 hover:text-red-700" title={isNew ? 'Annuleren' : 'Verwijderen'}>
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {WEEKDAYS.map(d => (
                          <button
                            key={d.value}
                            type="button"
                            onClick={() => toggleDay(br, d.value)}
                            className={'px-2.5 py-1 rounded text-xs font-medium border ' + (days.includes(d.value) ? 'bg-[#6b0f1a] text-white border-[#6b0f1a]' : 'bg-white text-stone-500 border-stone-300')}
                          >
                            {d.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
