"""Агент циклической смены текущего задания."""

from __future__ import annotations

from sc_client.models import ScAddr

from ..domain import TutorStore, tutor_outputs
from .base import JsonActionAgent


class ChangeTaskAgent(JsonActionAgent):
    def __init__(self, store: TutorStore) -> None:
        super().__init__("action_change_task")
        self._store = store

    def handle(self, action: ScAddr) -> dict:
        task = self._store.change_task()
        return tutor_outputs(
            task,
            attempts=[item.as_text() for item in self._store.attempts(task)],
            messages=[item.as_text() for item in self._store.messages(task)],
            clear_editors=True,
        )
