from __future__ import annotations

import httpx
import pytest
from conftest import TASKS
from ostis_python_tutor.ollama import (
    OllamaSettings,
    OllamaTutorAssistant,
    OllamaUnavailable,
)


def test_ollama_client_calls_local_chat_directly() -> None:
    requests = []

    def handler(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        assert request.url == "http://127.0.0.1:11434/api/chat"
        payload = __import__("json").loads(request.content)
        assert payload["model"] == "qwen-test"
        assert payload["stream"] is False
        assert payload["think"] is False
        return httpx.Response(
            200, json={"message": {"role": "assistant", "content": "Подсказка"}}
        )

    client = httpx.Client(transport=httpx.MockTransport(handler))
    assistant = OllamaTutorAssistant(
        OllamaSettings(model="qwen-test"), http_client=client
    )
    answer = assistant.answer(TASKS[0], "Что исправить?", "print(2 - 3)", [])
    assert answer == "Подсказка"
    assert len(requests) == 1
    assert b"action_answer_ui_development_question" not in requests[0].content


def test_ollama_http_error_becomes_domain_error() -> None:
    client = httpx.Client(
        transport=httpx.MockTransport(lambda request: httpx.Response(503))
    )
    assistant = OllamaTutorAssistant(http_client=client)
    with pytest.raises(OllamaUnavailable, match="недоступна"):
        assistant.answer(TASKS[0], "Вопрос", "", [])


def test_remote_ollama_endpoint_is_rejected() -> None:
    with pytest.raises(ValueError, match="только локальный"):
        OllamaSettings(base_url="http://0.0.0.0:11434")
