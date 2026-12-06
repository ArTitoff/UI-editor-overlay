from __future__ import annotations

from ostis_python_tutor.agents import ask_assistant, check_solution
from ostis_python_tutor.agents.ask_assistant import AskAssistantAgent
from ostis_python_tutor.agents.change_task import ChangeTaskAgent
from ostis_python_tutor.agents.check_solution import CheckSolutionAgent
from ostis_python_tutor.ollama import OllamaUnavailable
from sc_client.models import ScAddr


class FakeAssistant:
    model = "qwen-test"

    def __init__(self) -> None:
        self.calls = []

    def answer(self, task, question, source, history) -> str:
        self.calls.append((task.identifier, question, source, list(history)))
        return "Используйте сложение"


class UnavailableAssistant(FakeAssistant):
    def answer(self, task, question, source, history) -> str:
        raise OllamaUnavailable("Ollama недоступна")


def _arguments(monkeypatch, module, values: list[str]) -> None:
    addresses = [ScAddr(index + 1) for index in range(len(values))]
    contents = dict(zip(addresses, values))
    monkeypatch.setattr(module, "get_action_arguments", lambda action, count: addresses)
    monkeypatch.setattr(module, "get_link_content_data", lambda addr: contents[addr])


def test_check_agent_updates_different_outputs_and_attempt_history(store, monkeypatch) -> None:
    _arguments(
        monkeypatch,
        check_solution,
        ["a, b = map(int, input().split())\nprint(a + b)"],
    )
    payload = CheckSolutionAgent(store).handle(ScAddr(0))
    outputs = payload["outputs"]
    assert payload["passed"] == payload["total"] == 2
    assert outputs["txt_check_summary"] == "Пройдено 2 из 2"
    assert len(outputs["list_results"]) == 2
    assert outputs["list_results"][0] != outputs["list_results"][1]
    assert len(outputs["list_history"]) == 1
    assert "пройдено 2 из 2" in outputs["list_history"][0]
    assert outputs["txt_title"] == "Упражнение: сумма двух чисел"


def test_empty_solution_is_an_error_and_does_not_create_attempt(store, monkeypatch) -> None:
    _arguments(monkeypatch, check_solution, ["  "])
    payload = CheckSolutionAgent(store).handle(ScAddr(0))
    assert payload["status"] == "error"
    assert payload["error"] == "Пустое решение"
    assert store.attempts(store.current_task()) == []


def test_change_task_updates_condition_and_clears_editors(store) -> None:
    payload = ChangeTaskAgent(store).handle(ScAddr(0))
    outputs = payload["outputs"]
    assert outputs["txt_title"] == "Упражнение: максимум трёх чисел"
    assert "наибольшее" in outputs["txt_task"]
    assert outputs["area_code"] == ""
    assert outputs["area_question"] == ""
    assert outputs["list_results"] == []
    assert payload["status"] == "success"


def test_assistant_stores_user_and_model_messages(store, monkeypatch) -> None:
    assistant = FakeAssistant()
    _arguments(monkeypatch, ask_assistant, ["print(2 - 3)", "Почему ответ неверный?"])
    payload = AskAssistantAgent(store, assistant).handle(ScAddr(0))
    messages = store.messages(store.current_task())
    assert [item.role for item in messages] == ["user", "assistant"]
    assert messages[1].model == "qwen-test"
    assert assistant.calls[0][2] == "print(2 - 3)"
    assert len(payload["outputs"]["scroll_dialog"]) == 2
    assert payload["status"] == "success"


def test_unavailable_assistant_is_visible_and_persisted(store, monkeypatch) -> None:
    _arguments(monkeypatch, ask_assistant, ["print(2)", "Помоги"])
    payload = AskAssistantAgent(store, UnavailableAssistant()).handle(ScAddr(0))
    assert payload["status"] == "error"
    assert "недоступна" in payload["error"]
    messages = store.messages(store.current_task())
    assert len(messages) == 2
    assert "недоступна" in messages[-1].content
    assert len(payload["outputs"]["scroll_dialog"]) == 2


def test_empty_question_does_not_call_model(store, monkeypatch) -> None:
    assistant = FakeAssistant()
    _arguments(monkeypatch, ask_assistant, ["print(2)", "  "])
    payload = AskAssistantAgent(store, assistant).handle(ScAddr(0))
    assert payload["status"] == "error"
    assert assistant.calls == []
    assert store.messages(store.current_task()) == []
