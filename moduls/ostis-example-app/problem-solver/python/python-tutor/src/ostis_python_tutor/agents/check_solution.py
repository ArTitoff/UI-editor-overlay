"""Агент проверки решения текущего задания."""

from __future__ import annotations

from sc_client.models import ScAddr
from sc_kpm.utils import get_link_content_data
from sc_kpm.utils.action_utils import get_action_arguments

from ..domain import TutorStore, tutor_outputs
from ..runner import SolutionRunner
from .base import JsonActionAgent


class CheckSolutionAgent(JsonActionAgent):
    def __init__(self, store: TutorStore, runner: SolutionRunner | None = None) -> None:
        super().__init__("action_check_solution")
        self._store = store
        self._runner = runner or SolutionRunner()

    def handle(self, action: ScAddr) -> dict:
        args = get_action_arguments(action, 1)
        source = str(get_link_content_data(args[0])) if args else ""
        task = self._store.current_task()
        attempts = [item.as_text() for item in self._store.attempts(task)]
        if not source.strip():
            payload = tutor_outputs(
                task,
                summary="Введите решение перед проверкой",
                attempts=attempts,
                messages=[item.as_text() for item in self._store.messages(task)],
            )
            payload.update(status="error", error="Пустое решение")
            return payload

        result = self._runner.check(task, source)
        self._store.record_attempt(task, source, result)
        summary = f"Пройдено {result.passed} из {result.total}"
        payload = tutor_outputs(
            task,
            summary=summary,
            results=[test.as_text(index) for index, test in enumerate(result.tests, 1)],
            attempts=[item.as_text() for item in self._store.attempts(task)],
            messages=[item.as_text() for item in self._store.messages(task)],
        )
        payload["passed"] = result.passed
        payload["total"] = result.total
        return payload
