"""Независимый клиент локальной Ollama для учебного ассистента."""

from __future__ import annotations

import os
from dataclasses import dataclass
from urllib.parse import urlparse

import httpx

from .domain import Message, Task


class OllamaUnavailable(RuntimeError):
    pass


@dataclass(frozen=True, slots=True)
class OllamaSettings:
    base_url: str = os.getenv("OLLAMA_BASE_URL", "http://127.0.0.1:11434")
    model: str = os.getenv("OLLAMA_MODEL", "qwen3.5:4b")
    timeout_seconds: float = 60.0

    def __post_init__(self) -> None:
        hostname = urlparse(self.base_url).hostname
        if hostname not in {"127.0.0.1", "localhost", "::1"}:
            raise ValueError("Учебный ассистент разрешает только локальный Ollama")


class OllamaTutorAssistant:
    def __init__(
        self,
        settings: OllamaSettings | None = None,
        http_client: httpx.Client | None = None,
    ) -> None:
        self.settings = settings or OllamaSettings()
        self.model = self.settings.model
        self._owns_client = http_client is None
        self._client = http_client or httpx.Client(
            timeout=httpx.Timeout(self.settings.timeout_seconds, connect=3.0)
        )

    def answer(
        self,
        task: Task,
        question: str,
        source: str,
        history: list[Message],
    ) -> str:
        messages: list[dict[str, str]] = [
            {
                "role": "system",
                "content": (
                    "Ты ассистент по обучению Python. Отвечай по-русски, кратко и "
                    "конкретно. Объясняй ошибку и давай подсказку, не подменяй "
                    "самостоятельную работу учащегося готовым полным решением."
                ),
            },
            {
                "role": "user",
                "content": (
                    f"Задание: {task.title}\nУсловие: {task.condition}\n"
                    f"Текущий код учащегося:\n{source or '(код пока пуст)'}"
                ),
            },
        ]
        messages.extend(
            {"role": item.role, "content": item.content} for item in history[-10:]
        )
        messages.append({"role": "user", "content": question})
        payload = {
            "model": self.model,
            "stream": False,
            "think": False,
            "messages": messages,
            "options": {"temperature": 0.2, "num_predict": 600},
        }
        try:
            response = self._client.post(
                f"{self.settings.base_url.rstrip('/')}/api/chat", json=payload
            )
            response.raise_for_status()
            data = response.json()
        except (httpx.HTTPError, ValueError) as exc:
            raise OllamaUnavailable(f"Локальная Ollama недоступна: {exc}") from exc
        content = str((data.get("message") or {}).get("content") or "").strip()
        if not content:
            raise OllamaUnavailable("Ollama вернула пустой ответ")
        return content

    def close(self) -> None:
        if self._owns_client:
            self._client.close()
