from __future__ import annotations

import pytest

from ostis_python_tutor.domain import Attempt, CheckResult, Message, Task, TestCase
from sc_kpm import ScAgentClassic


@pytest.fixture(autouse=True)
def disable_sc_agent_registration(monkeypatch) -> None:
    """Unit-тесты вызывают предметный handle без подключения к sc-server."""
    monkeypatch.setattr(ScAgentClassic, "__init__", lambda self, *args: None)


TASKS = (
    Task(
        "python_task_sum",
        "Упражнение: сумма двух чисел",
        "Считайте два целых числа и выведите их сумму.",
        (
            TestCase("sum_1", "2 3\n", "5"),
            TestCase("sum_2", "-4 9\n", "5"),
        ),
    ),
    Task(
        "python_task_max",
        "Упражнение: максимум трёх чисел",
        "Считайте три целых числа и выведите наибольшее.",
        (TestCase("max_1", "2 7 3\n", "7"),),
    ),
)


class FakeStore:
    def __init__(self) -> None:
        self.index = 0
        self.attempt_rows: dict[str, list[Attempt]] = {task.identifier: [] for task in TASKS}
        self.message_rows: dict[str, list[Message]] = {task.identifier: [] for task in TASKS}

    def current_task(self) -> Task:
        return TASKS[self.index]

    def change_task(self) -> Task:
        self.index = (self.index + 1) % len(TASKS)
        return self.current_task()

    def record_attempt(self, task: Task, code: str, result: CheckResult) -> Attempt:
        attempt = Attempt(
            f"attempt_{len(self.attempt_rows[task.identifier]) + 1}",
            task.identifier,
            code,
            result.passed,
            result.total,
            "2026-01-01T12:00:00Z",
        )
        self.attempt_rows[task.identifier].append(attempt)
        return attempt

    def attempts(self, task: Task, limit: int = 20) -> list[Attempt]:
        return self.attempt_rows[task.identifier][-limit:]

    def append_message(self, task: Task, role: str, content: str, model: str = "") -> Message:
        message = Message(
            f"message_{len(self.message_rows[task.identifier]) + 1}",
            task.identifier,
            role,
            content,
            "2026-01-01T12:00:00Z",
            model,
        )
        self.message_rows[task.identifier].append(message)
        return message

    def messages(self, task: Task, limit: int = 30) -> list[Message]:
        return self.message_rows[task.identifier][-limit:]


@pytest.fixture
def store() -> FakeStore:
    return FakeStore()
