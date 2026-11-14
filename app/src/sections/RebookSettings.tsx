import { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Loader2, Mail, Save } from 'lucide-react';
import { toast } from 'sonner';

const API_URL = import.meta.env.VITE_API_URL || '/api';

interface Preview {
  enabled: boolean;
  weeks: number;
  due: { name: string; email: string; lastVisit: string }[];
  sentTotal: number;
  optOuts: number;
}

// Automatische mail aan klanten die X weken geen afspraak hebben
export function RebookSettings() {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [weeks, setWeeks] = useState('4');
  const [saving, setSaving] = useState(false);
  const token = localStorage.getItem('token');
  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

  const load = async () => {
    try {
      const res = await fetch(`${API_URL}/admin/rebook/preview`, { headers });
      const data = await res.json();
      if (data.success) {
        setPreview(data.data);
        setEnabled(data.data.enabled);
        setWeeks(String(data.data.weeks));
      }
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => { load(); }, []);

  const save = async () => {
    const w = Math.min(52, Math.max(1, parseInt(weeks, 10) || 4));
    setSaving(true);
    try {
      const put = (section: string, content: string) => fetch(`${API_URL}/admin/home-content`, {
        method: 'PUT', headers, body: JSON.stringify({ section, content }),
      }).then(r => { if (!r.ok) throw new Error(); });
      await put('rebook_weeks', String(w));
      await put('rebook_enabled', enabled ? '1' : '0');
      toast.success(enabled ? `Aan: klanten krijgen na ${w} weken zonder afspraak een herinnering` : 'Herinneringen staan uit');
      await load();
    } catch {
      toast.error('Opslaan mislukt');
    } finally {
      setSaving(false);
    }
  };

  const fmtDate = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString('nl-NL', { day: 'numeric', month: 'long' });

  return (
    <Card className="border-0 shadow-lg">
      <CardHeader className="bg-gradient-to-r from-[#6b0f1a] to-[#8b1523]">
        <CardTitle className="text-white flex items-center gap-2"><Mail className="h-5 w-5" />Herinnering nieuwe afspraak</CardTitle>
      </CardHeader>
      <CardContent className="p-4 sm:p-6 space-y-5">
        <p className="text-sm text-stone-600">
          Klanten met een e-mailadres krijgen automatisch een mail als hun laatste bezoek een aantal weken geleden is
          en ze nog geen nieuwe afspraak hebben. Elke klant krijgt hoogstens één herinnering per bezoek, met een knop om
          direct te boeken en een afmeldlink. De mails gaan elke dag om 10:00 de deur uit.
        </p>

        {!preview ? (
          <div className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin text-stone-500" /></div>
        ) : (<>
          <div className="flex flex-wrap items-end gap-4">
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} className="h-4 w-4" />
              <span className="font-medium">Herinneringen versturen</span>
            </label>
            <div>
              <Label className="text-xs">Na hoeveel weken zonder afspraak?</Label>
              <Input type="number" min={1} max={52} value={weeks} onChange={(e) => setWeeks(e.target.value)} className="mt-1 w-28" />
            </div>
            <Button onClick={save} disabled={saving} className="bg-[#6b0f1a]">
              {saving ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Save className="h-4 w-4 mr-2" />}Opslaan
            </Button>
          </div>

          <div className={'rounded-md px-3 py-2 text-sm ' + (preview.enabled ? 'bg-green-50 text-green-800 border border-green-200' : 'bg-stone-100 text-stone-600')}>
            {preview.enabled ? `Staat AAN (na ${preview.weeks} weken).` : 'Staat UIT: er worden geen herinneringen verstuurd.'}
            {' '}Totaal verstuurd: {preview.sentTotal} · Afgemeld: {preview.optOuts}
          </div>

          <div>
            <p className="font-semibold text-sm mb-2">
              {preview.enabled ? 'Krijgen bij de volgende ronde (10:00) een herinnering:' : 'Zouden een herinnering krijgen als je het aanzet:'} {preview.due.length}
            </p>
            {preview.due.length === 0 ? (
              <p className="text-sm text-stone-400">Op dit moment niemand.</p>
            ) : (
              <div className="max-h-56 overflow-y-auto rounded-md border divide-y">
                {preview.due.map(c => (
                  <div key={c.email + c.name} className="flex flex-wrap justify-between gap-2 px-3 py-2 text-sm">
                    <span><span className="font-medium">{c.name}</span> <span className="text-stone-500 break-all">{c.email}</span></span>
                    <span className="text-stone-500">laatste bezoek {fmtDate(c.lastVisit)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>)}
      </CardContent>
    </Card>
  );
}
