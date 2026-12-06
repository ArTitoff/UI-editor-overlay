"""sc-модуль учебного Python-интерфейса."""

from __future__ import annotations

from sc_kpm import ScModule

from ..domain import TutorStore
from ..ollama import OllamaTutorAssistant
from ..runner import SolutionRunner
from .ask_assistant import AskAssistantAgent
from .change_task import ChangeTaskAgent
from .check_solution import CheckSolutionAgent


class PythonTutorModule(ScModule):
    def __init__(
        self,
        store: TutorStore,
        runner: SolutionRunner | None = None,
        assistant: OllamaTutorAssistant | None = None,
    ) -> None:
        assistant = assistant or OllamaTutorAssistant()
        super().__init__(
            CheckSolutionAgent(store, runner),
            AskAssistantAgent(store, assistant),
            ChangeTaskAgent(store),
        )
        self._assistant = assistant

    def close(self) -> None:
        self._assistant.close()
