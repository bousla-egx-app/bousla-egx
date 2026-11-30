import { useEffect, useState, type ReactNode } from 'react';
import { Loader2, Lock } from 'lucide-react';
import { api, setAccessCode } from '../services/apiService';

type State = 'checking' | 'open' | 'locked' | 'offline';

/** Private single-user mode. If the server has an access code, nothing loads until the right one is typed (once per device). */
export default function Gate({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>('checking');
  const [code, setCode] = useState('');
  const [bad, setBad] = useState(false);
  const [busy, setBusy] = useState(false);

  const check = async () => {
    try {
      const r = await api.authCheck();
      setState(!r.required || r.ok ? 'open' : 'locked');
      return !r.required || r.ok;
    } catch {
      // Server unreachable: keep the old behaviour (the app shows its own offline state) unless a code is needed and unknown.
      setState('offline');
      return false;
    }
  };

  useEffect(() => {
    void check();
    const h = () => setState('locked');
    window.addEventListener('bousla-locked', h);
    return () => window.removeEventListener('bousla-locked', h);
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setBad(false);
    setAccessCode(code.trim());
    const ok = await check();
    if (!ok) { setBad(true); setAccessCode(''); }
    setBusy(false);
  };

  if (state === 'open') return <>{children}</>;
  // Server unreachable: show the app's own offline view (saved data). A locked server answers 401 later and re-locks.
  if (state === 'offline') return <>{children}</>;
  if (state === 'checking') return (
    <div className="grid min-h-screen place-items-center text-slate-300" dir="rtl"><Loader2 className="animate-spin" /></div>
  );
  return (
    <div className="grid min-h-screen place-items-center p-6" dir="rtl">
      <form onSubmit={submit} className="card w-full max-w-sm space-y-3 p-6 text-center">
        <Lock className="mx-auto text-emerald-400" />
        <h1 className="text-lg font-extrabold">بوصلة السوق Pro</h1>
        <p className="text-xs text-slate-400">تطبيق خاص. اكتب كود الدخول مرة واحدة وسيتذكره هذا الجهاز.</p>
        <input autoFocus type="password" className="input text-center" value={code} onChange={(e) => setCode(e.target.value)} placeholder="كود الدخول" autoComplete="current-password" />
        {bad && <p className="text-xs text-rose-300" role="alert">الكود غير صحيح</p>}
        <button className="btn w-full" disabled={busy || !code.trim()}>{busy ? 'جاري التحقق...' : 'دخول'}</button>
      </form>
    </div>
  );
}
