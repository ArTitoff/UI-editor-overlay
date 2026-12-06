"""Типы предметной области, независимые от UI и sc-memory."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Protocol


@dataclass(frozen=True, slots=True)
class TestCase:
    identifier: str
    input_data: str
    expected_output: str


@dataclass(frozen=True, slots=True)
class Task:
    identifier: str
    title: str
    condition: str
    tests: tuple[TestCase, ...]


@dataclass(frozen=True, slots=True)
class TestResult:
    identifier: str
    passed: bool
    input_data: str
    expected_output: str
    actual_output: str = ""
    error: str | None = None

    def as_text(self, index: int) -> str:
        status = "пройден" if self.passed else "не пройден"
        text = (
            f"Тест {index}: {status}; ожидалось: {self.expected_output!r}; "
            f"получено: {self.actual_output!r}"
        )
        if self.error:
            text += f"; {self.error}"
        return text


@dataclass(slots=True)
class CheckResult:
    tests: list[TestResult]

    @property
    def passed(self) -> int:
        return sum(test.passed for test in self.tests)

    @property
    def total(self) -> int:
        return len(self.tests)


@dataclass(frozen=True, slots=True)
class Attempt:
    identifier: str
    task_identifier: str
    code: str
    passed: int
    total: int
    created_at: str
    results: tuple[dict[str, Any], ...] = field(default_factory=tuple)

    def as_text(self) -> str:
        return (
            f"{self.created_at}: {self.task_identifier}; "
            f"пройдено {self.passed} из {self.total}"
        )


@dataclass(frozen=True, slots=True)
class Message:
    identifier: str
    task_identifier: str
    role: str
    content: str
    created_at: str
    model: str = ""

    def as_text(self) -> str:
        speaker = "Вы" if self.role == "user" else "Ассистент"
        return f"{speaker}: {self.content}"


class TutorStore(Protocol):
    """Операции хранилища; UI-модель в этот контракт не входит."""

    def current_task(self) -> Task: ...

    def change_task(self) -> Task: ...

    def record_attempt(self, task: Task, code: str, result: CheckResult) -> Attempt: ...

    def attempts(self, task: Task, limit: int = 20) -> list[Attempt]: ...

    def append_message(
        self, task: Task, role: str, content: str, model: str = ""
    ) -> Message: ...

    def messages(self, task: Task, limit: int = 30) -> list[Message]: ...


def tutor_outputs(
    task: Task,
    *,
    summary: str = "Решение ещё не проверялось",
    results: list[str] | None = None,
    attempts: list[str] | None = None,
    messages: list[str] | None = None,
    clear_editors: bool = False,
) -> dict[str, Any]:
    """Единый контракт generated runtime: ключи совпадают с nrel_ui_id."""

    outputs: dict[str, Any] = {
        "txt_title": task.title,
        "txt_task": task.condition,
        "txt_check_summary": summary,
        "list_results": results or [],
        "list_history": attempts or [],
        "scroll_dialog": messages or [],
    }
    if clear_editors:
        outputs["area_code"] = ""
        outputs["area_question"] = ""
    return {"status": "success", "outputs": outputs}
