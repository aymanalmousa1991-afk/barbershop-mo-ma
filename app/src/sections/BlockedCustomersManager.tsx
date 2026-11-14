import { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Loader2, UserX, Save, Plus, Unlock } from 'lucide-react';
import { toast } from 'sonner';

const API_URL = import.meta.env.VITE_API_URL || '/api';

interface BlockedCustomer {
  id: number;
  name: string;
  phone: string;
  email: string;
  reason: string;
  created_at: string;
  no_show_count: number;
}

// Klanten die niet online mogen boeken (bijv. na herhaaldelijk niet verschijnen)
export function BlockedCustomersManager() {
  const [blocked, setBlocked] = useState<BlockedCustomer[]>([]);
  const [threshold, setThreshold] = useState('2');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ name: '', phone: '', email: '' });
  const token = localStorage.getItem('token');
  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

  const load = async () => {
    try {
      const [bRes, cRes] = await Promise.all([
        fetch(`${API_URL}/admin/blocked`, { headers }),
        fetch(`${API_URL}/home-content`),
      ]);
      const bData = await bRes.json();
      const cData = await cRes.json();
      if (bData.success) setBlocked(bData.data || []);
      if (cData.success) setThreshold(cData.data?.noshow_block_threshold || '2');
    } catch (err) {
      console.error(err);
      toast.error('Laden mislukt');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const saveThreshold = async () => {
    const value = Math.max(1, Math.min(20, parseInt(threshold, 10) || 2));
    setBusy(true);
    try {
      const res = await fetch(`${API_URL}/admin/home-content`, {
        method: 'PUT', headers, body: JSON.stringify({ section: 'noshow_block_threshold', content: String(value) }),
      });
      if (!res.ok) throw new Error();
      setThreshold(String(value));
      toast.success(`Opgeslagen: blokkeren na ${value}x niet verschijnen`);
    } catch {
      toast.error('Opslaan mislukt');
    } finally {
      setBusy(false);
    }
  };

  const addBlocked = async () => {
    if (!form.phone.trim() && !form.email.trim()) { toast.error('Vul een telefoonnummer of e-mailadres in'); return; }
    setBusy(true);
    try {
      const res = await fetch(`${API_URL}/admin/blocked`, { method: 'POST', headers, body: JSON.stringify(form) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) throw new Error(data.error || 'Blokkeren mislukt');
      toast.success('Klant geblokkeerd voor online boeken');
      setForm({ name: '', phone: '', email: '' });
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Blokkeren mislukt');
    } finally {
      setBusy(false);
    }
  };

  const unblock = async (b: BlockedCustomer) => {
    if (!confirm(`${b.name || b.phone || b.email} deblokkeren? De klant kan dan weer online boeken.`)) return;
    setBusy(true);
    try {
      const res = await fetch(`${API_URL}/admin/blocked/${b.id}`, { method: 'DELETE', headers });
      if (!res.ok) throw new Error();
      toast.success('Klant gedeblokkeerd');
      await load();
    } catch {
      toast.error('Deblokkeren mislukt');
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return <div className="flex justify-center py-20"><Loader2 className="h-6 w-6 animate-spin text-stone-500" /></div>;
  }

  return (
    <div className="space-y-6">
      <Card className="border-0 shadow-lg">
        <CardHeader className="bg-gradient-to-r from-[#6b0f1a] to-[#8b1523]">
          <CardTitle className="text-white flex items-center gap-2"><UserX className="h-5 w-5" />Niet verschenen (no-show)</CardTitle>
        </CardHeader>
        <CardContent className="p-6 space-y-4">
          <p className="text-sm text-stone-600">
            Markeer in de agenda een afspraak als <strong>"Niet verschenen"</strong> (klik op de afspraak). Komt een klant vaker niet opdagen,
            dan wordt hij automatisch geblokkeerd voor online boeken. Hij ziet dan: <em>"Er is iets misgegaan. Neem alstublieft telefonisch contact met ons op."</em>
            Een klant wordt herkend aan zijn naam plus telefoonnummer of e-mailadres (zo krijgen gezinsleden met hetzelfde nummer niet elkaars blokkade). Blokkeer je hieronder handmatig zonder naam, dan geldt het voor iedereen met dat nummer of e-mailadres. Jullie kunnen zelf altijd nog een afspraak voor hen maken.
          </p>
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <Label>Blokkeren na hoeveel keer niet verschijnen?</Label>
              <Input type="number" min={1} max={20} value={threshold} onChange={(e) => setThreshold(e.target.value)} className="mt-1 w-28" />
            </div>
            <Button onClick={saveThreshold} disabled={busy} className="bg-[#6b0f1a]"><Save className="h-4 w-4 mr-2" />Opslaan</Button>
          </div>
        </CardContent>
      </Card>

      <Card className="border-0 shadow-lg">
        <CardHeader className="bg-gradient-to-r from-[#6b0f1a] to-[#8b1523]">
          <CardTitle className="text-white">Geblokkeerde klanten ({blocked.length})</CardTitle>
        </CardHeader>
        <CardContent className="p-4 sm:p-6 space-y-6">
          {blocked.length === 0 ? (
            <p className="text-sm text-stone-400">Er zijn geen geblokkeerde klanten.</p>
          ) : (
            <div className="space-y-2">
              {blocked.map(b => (
                <div key={b.id} className="flex flex-wrap items-center justify-between gap-3 rounded-md bg-stone-50 p-3">
                  <div className="text-sm min-w-0">
                    <p className="font-semibold text-[#1a1a1a]">{b.name || 'Onbekende naam'}</p>
                    <p className="text-stone-600 break-all">{[b.phone, b.email].filter(Boolean).join(' · ')}</p>
                    <p className="text-xs text-stone-400">
                      {b.reason}{b.no_show_count ? ` · ${b.no_show_count}x niet verschenen` : ''} · sinds {new Date(b.created_at.replace(' ', 'T') + 'Z').toLocaleDateString('nl-NL')}
                    </p>
                  </div>
                  <Button size="sm" variant="outline" disabled={busy} onClick={() => unblock(b)}><Unlock className="h-4 w-4 mr-1" />Deblokkeren</Button>
                </div>
              ))}
            </div>
          )}

          <div className="border-t pt-4">
            <p className="font-semibold text-sm mb-3">Klant handmatig blokkeren</p>
            <div className="grid sm:grid-cols-3 gap-3">
              <div><Label className="text-xs">Naam (leeg = iedereen met dit nr/e-mail)</Label><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="mt-1" /></div>
              <div><Label className="text-xs">Telefoon</Label><Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="06 12345678" className="mt-1" /></div>
              <div><Label className="text-xs">E-mail</Label><Input value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="naam@voorbeeld.nl" className="mt-1" /></div>
            </div>
            <Button onClick={addBlocked} disabled={busy} variant="outline" className="mt-3 border-[#6b0f1a] text-[#6b0f1a]"><Plus className="h-4 w-4 mr-1" />Blokkeren</Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
