import { useEffect, useState } from 'react';
import { KeyRound } from 'lucide-react';
import { useApp } from '../store';
import { Field, Modal } from './ui';
import type { LlmSettings } from '../types';

export default function SettingsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { llm, setLlm, notify } = useApp();
  const [f, setF] = useState<LlmSettings>(llm);
  useEffect(() => { if (open) setF(llm); }, [open, llm]);
  return (
    <Modal open={open} onClose={onClose} title="إعدادات المساعد الذكي (اختياري)">
      <div className="grid gap-3">
        <p className="text-sm text-slate-300">المساعد يعمل محليا بدون أي مفتاح. لو أضفت مفتاح API سيرسل التطبيق لقطة مختصرة من بياناتك إلى المزوّد الذي تختاره للتحليل المفتوح. المفتاح يُحفظ في متصفحك فقط (localStorage).</p>
        <Field label="المزوّد">
          <select className="input" value={f.provider} onChange={(e) => setF({ ...f, provider: e.target.value as LlmSettings['provider'] })}>
            <option value="none">بدون (المحرك المحلي)</option><option value="openai">OpenAI / متوافق مع OpenAI</option><option value="gemini">Google Gemini</option>
          </select>
        </Field>
        {f.provider !== 'none' && (
          <>
            <Field label="مفتاح API"><input className="input num" type="password" autoComplete="off" value={f.apiKey} onChange={(e) => setF({ ...f, apiKey: e.target.value })} placeholder="sk-... أو AIza..." /></Field>
            {f.provider === 'openai' && <Field label="Base URL"><input className="input num" value={f.baseUrl} onChange={(e) => setF({ ...f, baseUrl: e.target.value })} /></Field>}
            <Field label="اسم النموذج" hint={f.provider === 'gemini' ? 'مثال: gemini-1.5-flash' : 'مثال: gpt-4o-mini'}><input className="input num" value={f.model} onChange={(e) => setF({ ...f, model: e.target.value })} /></Field>
          </>
        )}
        <div className="flex gap-2">
          <button className="btn btn-primary" onClick={() => { setLlm(f); notify('تم حفظ الإعدادات'); onClose(); }}><KeyRound size={14} /> حفظ</button>
          <button className="btn" onClick={() => { setLlm({ ...f, provider: 'none', apiKey: '' }); notify('تم مسح المفتاح'); onClose(); }}>مسح المفتاح</button>
        </div>
      </div>
    </Modal>
  );
}
