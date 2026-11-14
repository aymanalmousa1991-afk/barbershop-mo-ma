import { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Loader2, Star, Save, Send } from 'lucide-react';
import { toast } from 'sonner';

const API_URL = import.meta.env.VITE_API_URL || '/api';

// Na de afspraak automatisch om feedback en een Google-review vragen
export function ReviewSettings() {
  const [loaded, setLoaded] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [googleUrl, setGoogleUrl] = useState('');
  const [delayHours, setDelayHours] = useState('2');
  const [intervalDays, setIntervalDays] = useState('90');
  const [sentTotal, setSentTotal] = useState(0);
  const [savedEnabled, setSavedEnabled] = useState(false);
  const [testEmail, setTestEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const token = localStorage.getItem('token');
  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

  const load = async () => {
    try {
      const res = await fetch(`${API_URL}/admin/reviews/status`, { headers });
      const data = await res.json();
      if (data.success) {
        setEnabled(data.data.enabled);
        setSavedEnabled(data.data.enabled);
        setGoogleUrl(data.data.googleUrl);
        setDelayHours(String(data.data.delayHours));
        setIntervalDays(String(data.data.intervalDays));
        setSentTotal(data.data.sentTotal);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoaded(true);
    }
  };

  useEffect(() => { load(); }, []);

  const validUrl = (u: string) => /^https:\/\/\S+$/.test(u.trim());

  const save = async () => {
    if (enabled && !validUrl(googleUrl)) { toast.error('Vul eerst een geldige Google-reviewlink in (begint met https://)'); return; }
    setBusy(true);
    try {
      const put = (section: string, content: string) => fetch(`${API_URL}/admin/home-content`, {
        method: 'PUT', headers, body: JSON.stringify({ section, content }),
      }).then(r => { if (!r.ok) throw new Error(); });
      await put('review_google_url', googleUrl.trim());
      await put('review_delay_hours', String(Math.min(48, Math.max(0, parseInt(delayHours, 10) || 2))));
      await put('review_interval_days', String(Math.min(365, Math.max(0, parseInt(intervalDays, 10) || 90))));
      await put('review_enabled', enabled ? '1' : '0');
      toast.success(enabled ? 'Aan: klanten krijgen na hun afspraak een reviewverzoek' : 'Reviewverzoeken staan uit');
      await load();
    } catch {
      toast.error('Opslaan mislukt');
    } finally {
      setBusy(false);
    }
  };

  const sendTest = async () => {
    if (!validUrl(googleUrl)) { toast.error('Vul eerst een geldige Google-reviewlink in'); return; }
    setBusy(true);
    try {
      const res = await fetch(`${API_URL}/admin/reviews/test`, {
        method: 'POST', headers, body: JSON.stringify({ email: testEmail, google_url: googleUrl }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) throw new Error(data.error || 'Versturen mislukt');
      toast.success(data.message);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Versturen mislukt');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="border-0 shadow-lg">
      <CardHeader className="bg-gradient-to-r from-[#6b0f1a] to-[#8b1523]">
        <CardTitle className="text-white flex items-center gap-2"><Star className="h-5 w-5" />Review- en feedbackverzoek na afspraak</CardTitle>
      </CardHeader>
      <CardContent className="p-4 sm:p-6 space-y-5">
        <p className="text-sm text-stone-600">
          Klanten krijgen na hun afspraak automatisch een bedankmail met een knop om een Google-review achter te laten.
          Feedback kunnen ze geven door simpelweg op de mail te antwoorden. Er wordt alleen tussen 09:00 en 21:00 verstuurd,
          niet naar no-shows en niet naar klanten die zich hebben afgemeld.
        </p>

        {!loaded ? (
          <div className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin text-stone-500" /></div>
        ) : (<>
          <div>
            <Label>Google-reviewlink</Label>
            <Input value={googleUrl} onChange={(e) => setGoogleUrl(e.target.value)} placeholder="https://g.page/r/.../review" className="mt-1" />
            <p className="text-xs text-stone-400 mt-1">
              Te vinden in jullie Google Bedrijfsprofiel: zoek op Google naar "Barbershop Mo&amp;Ma", klik op
              <strong> "Vraag om reviews"</strong> (of "Reviews ontvangen") en kopieer de link.
            </p>
          </div>

          <div className="flex flex-wrap items-end gap-4">
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} className="h-4 w-4" />
              <span className="font-medium">Reviewverzoeken versturen</span>
            </label>
            <div>
              <Label className="text-xs">Uren na de afspraak</Label>
              <Input type="number" min={0} max={48} value={delayHours} onChange={(e) => setDelayHours(e.target.value)} className="mt-1 w-24" />
            </div>
            <div>
              <Label className="text-xs">Max. eens per … dagen per klant</Label>
              <Input type="number" min={0} max={365} value={intervalDays} onChange={(e) => setIntervalDays(e.target.value)} className="mt-1 w-24" />
            </div>
            <Button onClick={save} disabled={busy} className="bg-[#6b0f1a]">
              {busy ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Save className="h-4 w-4 mr-2" />}Opslaan
            </Button>
          </div>

          <div className={'rounded-md px-3 py-2 text-sm ' + (savedEnabled ? 'bg-green-50 text-green-800 border border-green-200' : 'bg-stone-100 text-stone-600')}>
            {savedEnabled ? 'Staat AAN.' : 'Staat UIT: er worden geen reviewverzoeken verstuurd.'} Totaal verstuurd: {sentTotal}
          </div>

          <div className="border-t pt-4">
            <Label className="text-xs">Testmail sturen (bekijk eerst zelf hoe de mail eruitziet)</Label>
            <div className="flex flex-wrap gap-2 mt-1">
              <Input type="email" value={testEmail} onChange={(e) => setTestEmail(e.target.value)} placeholder="jouw@email.nl" className="flex-1 min-w-[200px]" />
              <Button variant="outline" onClick={sendTest} disabled={busy || !testEmail.trim()} className="border-[#6b0f1a] text-[#6b0f1a]">
                <Send className="h-4 w-4 mr-2" />Testmail sturen
              </Button>
            </div>
          </div>
        </>)}
      </CardContent>
    </Card>
  );
}
