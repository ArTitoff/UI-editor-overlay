"""Общий контракт sc-агентов учебного интерфейса."""

from __future__ import annotations

import json
import logging
from abc import abstractmethod
from typing import Any

from sc_client.models import ScAddr
from sc_kpm import ScAgentClassic, ScResult
from sc_kpm.utils import generate_link
from sc_kpm.utils.action_utils import (
    finish_action_with_status,
    generate_action_result,
    get_action_result,
)

logger = logging.getLogger(__name__)


class JsonActionAgent(ScAgentClassic):
    """Возвращает один sc-link с JSON-объектом `outputs` для generated runtime."""

    def on_event(self, cls: ScAddr, arc: ScAddr, action: ScAddr) -> ScResult:
        if get_action_result(action).is_valid():
            return ScResult.SKIP
        success = True
        try:
            payload = self.handle(action)
            success = not bool(payload.get("error"))
        except Exception as exc:  # ошибка должна быть видна в интерфейсе
            logger.exception("Ошибка действия %s", action.value)
            payload = {"status": "error", "error": str(exc), "outputs": {}}
            success = False
        result_link = generate_link(json.dumps(payload, ensure_ascii=False))
        generate_action_result(action, result_link)
        finish_action_with_status(action, success)
        return ScResult.OK

    @abstractmethod
    def handle(self, action: ScAddr) -> dict[str, Any]: ...
