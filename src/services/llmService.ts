import type { LlmSettings } from '../types';

/** Optional external LLM call. The key never leaves the browser except to the endpoint the user configures. */
export async function askLlm(settings: LlmSettings, question: string, snapshot: unknown): Promise<string> {
  const system =
    'أنت محلل أسواق مساعد داخل تطبيق بوصلة السوق Pro للبورصة المصرية. أجب بالعربية المصرية المبسطة، واعتمد فقط على بيانات اللقطة المرفقة، ولا تقدّم نصيحة مالية مرخصة. اذكر الأرقام والأسباب باختصار.';
  const context = JSON.stringify(snapshot);
  if (settings.provider === 'gemini') {
    const model = settings.model || 'gemini-1.5-flash';
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(settings.apiKey)}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: `${system}\n\nبيانات التطبيق:\n${context}\n\nالسؤال: ${question}` }] }] }),
    });
    if (!res.ok) throw new Error(`Gemini ${res.status}`);
    const j = await res.json();
    return j?.candidates?.[0]?.content?.parts?.[0]?.text ?? 'لم يصل رد من النموذج.';
  }
  const base = (settings.baseUrl || 'https://api.openai.com/v1').replace(/\/$/, '');
  const res = await fetch(`${base}/chat/completions`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${settings.apiKey}` },
    body: JSON.stringify({
      model: settings.model || 'gpt-4o-mini', temperature: 0.3,
      messages: [{ role: 'system', content: system }, { role: 'user', content: `بيانات التطبيق (JSON):\n${context}\n\nالسؤال: ${question}` }],
    }),
  });
  if (!res.ok) throw new Error(`LLM ${res.status}`);
  const j = await res.json();
  return j?.choices?.[0]?.message?.content ?? 'لم يصل رد من النموذج.';
}
