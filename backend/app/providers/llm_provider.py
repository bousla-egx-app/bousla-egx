from __future__ import annotations

import httpx


class LlmError(RuntimeError):
    pass


class LlmProvider:
    """OpenAI-compatible chat API or Gemini. The key lives on the server only."""

    def __init__(self, provider: str, api_key: str, model: str = "", base_url: str = "https://api.openai.com/v1",
                 client: httpx.Client | None = None):
        self.provider = provider.lower()
        self.api_key = api_key
        self.model = model or ("gemini-1.5-flash" if self.provider == "gemini" else "gpt-4o-mini")
        self.base_url = base_url.rstrip("/")
        self.client = client or httpx.Client(timeout=40)

    def complete(self, system: str, user: str, json_mode: bool = False) -> str:
        try:
            if self.provider == "gemini":
                body: dict = {"contents": [{"role": "user", "parts": [{"text": f"{system}\n\n{user}"}]}]}
                if json_mode:
                    body["generationConfig"] = {"responseMimeType": "application/json"}
                r = self.client.post(
                    f"https://generativelanguage.googleapis.com/v1beta/models/{self.model}:generateContent",
                    headers={"x-goog-api-key": self.api_key}, json=body)
                r.raise_for_status()
                return r.json()["candidates"][0]["content"]["parts"][0]["text"]
            body = {"model": self.model, "temperature": 0.2,
                    "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}]}
            if json_mode:
                body["response_format"] = {"type": "json_object"}
            r = self.client.post(f"{self.base_url}/chat/completions", headers={"Authorization": f"Bearer {self.api_key}"}, json=body)
            r.raise_for_status()
            return r.json()["choices"][0]["message"]["content"]
        except Exception as e:  # noqa: BLE001
            raise LlmError(f"{type(e).__name__}: {str(e)[:200]}") from e


def build_llm(settings) -> LlmProvider | None:
    if not settings.llm_enabled:
        return None
    return LlmProvider(settings.llm_provider, settings.llm_api_key, settings.llm_model, settings.llm_base_url)
