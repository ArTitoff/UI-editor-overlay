"""Независимый агент вопроса к локальной Ollama/Qwen."""

from __future__ import annotations

from sc_client.models import ScAddr
from sc_kpm.utils import get_link_content_data
from sc_kpm.utils.action_utils import get_action_arguments

from ..domain import TutorStore
from ..ollama import OllamaTutorAssistant, OllamaUnavailable
from .base import JsonActionAgent


class AskAssistantAgent(JsonActionAgent):
    def __init__(self, store: TutorStore, assistant: OllamaTutorAssistant) -> None:
        super().__init__("action_ask_assistant")
        self._store = store
        self._assistant = assistant

    def handle(self, action: ScAddr) -> dict:
        # Порядок аргументов задаётся отсортированными input_target:
        # rrel_1 = area_code, rrel_2 = area_question.
        args = get_action_arguments(action, 2)
        source = str(get_link_content_data(args[0])) if args else ""
        question = str(get_link_content_data(args[1])).strip() if len(args) > 1 else ""
        task = self._store.current_task()
        history = self._store.messages(task)
        if not question:
            payload = {
                "status": "success",
                "outputs": {
                    "scroll_dialog": [item.as_text() for item in history],
                },
            }
            payload.update(status="error", error="Введите вопрос ассистенту")
            return payload

        self._store.append_message(task, "user", question)
        try:
            answer = self._assistant.answer(task, question, source, history)
            self._store.append_message(task, "assistant", answer, self._assistant.model)
            error = None
        except OllamaUnavailable as exc:
            answer = str(exc)
            self._store.append_message(task, "assistant", answer, self._assistant.model)
            error = answer

        payload = {
            "status": "success",
            "outputs": {
                "scroll_dialog": [
                    item.as_text() for item in self._store.messages(task)
                ],
            },
        }
        payload["answer"] = answer
        if error:
            payload.update(status="error", error=error)
        return payload
