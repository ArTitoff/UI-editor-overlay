"""Хранение учебных данных в sc-memory отдельно от модели интерфейса."""

from __future__ import annotations

import json
import uuid
from datetime import datetime, timezone
from typing import Any

from sc_client.client import delete_elements, search_by_template
from sc_client.constants import sc_type
from sc_client.models import ScAddr, ScTemplate
from sc_kpm import ScKeynodes
from sc_kpm.utils import (
    generate_binary_relation,
    generate_connector,
    generate_link,
    generate_node,
    get_element_system_identifier,
    get_link_content_data,
)

from .domain import Attempt, CheckResult, Message, Task, TestCase, TestResult


class ScTutorStore:
    SESSION = "python_tutor_session"

    def current_task(self) -> Task:
        session = self._session()
        current = self._related(session, "nrel_python_current_task")
        tasks = self._task_nodes()
        if current is None or current.value not in {item.value for item in tasks}:
            if not tasks:
                raise RuntimeError("В базе знаний нет заданий Python")
            current = tasks[0]
            self._set_current(current)
        return self._read_task(current)

    def change_task(self) -> Task:
        tasks = self._task_nodes()
        if not tasks:
            raise RuntimeError("В базе знаний нет заданий Python")
        current = self.current_task()
        identifiers = [get_element_system_identifier(item) or "" for item in tasks]
        try:
            index = identifiers.index(current.identifier)
        except ValueError:
            index = -1
        selected = tasks[(index + 1) % len(tasks)]
        self._set_current(selected)
        return self._read_task(selected)

    def record_attempt(self, task: Task, code: str, result: CheckResult) -> Attempt:
        task_node = self._task_node(task.identifier)
        identifier = f"python_attempt_{uuid.uuid4().hex}"
        attempt = generate_node(sc_type.CONST_NODE)
        self._set_system_identifier(attempt, identifier)
        self._classify(attempt, "concept_python_attempt")
        self._link_value(attempt, "nrel_python_attempt_code", code)
        self._link_value(attempt, "nrel_python_attempt_passed", str(result.passed))
        self._link_value(attempt, "nrel_python_attempt_total", str(result.total))
        created_at = self._now()
        self._link_value(attempt, "nrel_python_attempt_created_at", created_at)
        rows = [self._test_result_dict(item) for item in result.tests]
        self._link_value(
            attempt,
            "nrel_python_attempt_results",
            json.dumps(rows, ensure_ascii=False),
        )
        self._relate(task_node, attempt, "nrel_python_task_attempt")
        return Attempt(
            identifier=identifier,
            task_identifier=task.identifier,
            code=code,
            passed=result.passed,
            total=result.total,
            created_at=created_at,
            results=tuple(rows),
        )

    def attempts(self, task: Task, limit: int = 20) -> list[Attempt]:
        task_node = self._task_node(task.identifier)
        nodes = self._related_all(task_node, "nrel_python_task_attempt")
        result = [self._read_attempt(item, task.identifier) for item in nodes]
        result.sort(key=lambda item: (item.created_at, item.identifier))
        return result[-limit:]

    def append_message(
        self, task: Task, role: str, content: str, model: str = ""
    ) -> Message:
        if role not in {"user", "assistant"}:
            raise ValueError(f"Неизвестная роль сообщения: {role}")
        task_node = self._task_node(task.identifier)
        identifier = f"python_message_{uuid.uuid4().hex}"
        message = generate_node(sc_type.CONST_NODE)
        self._set_system_identifier(message, identifier)
        self._classify(message, "concept_python_message")
        created_at = self._now()
        self._link_value(message, "nrel_python_message_role", role)
        self._link_value(message, "nrel_python_message_content", content)
        self._link_value(message, "nrel_python_message_created_at", created_at)
        if model:
            self._link_value(message, "nrel_python_message_model", model)
        self._relate(task_node, message, "nrel_python_task_message")
        return Message(identifier, task.identifier, role, content, created_at, model)

    def messages(self, task: Task, limit: int = 30) -> list[Message]:
        task_node = self._task_node(task.identifier)
        nodes = self._related_all(task_node, "nrel_python_task_message")
        result = [self._read_message(item, task.identifier) for item in nodes]
        result.sort(key=lambda item: (item.created_at, item.identifier))
        return result[-limit:]

    def _session(self) -> ScAddr:
        return ScKeynodes.resolve(self.SESSION, sc_type.CONST_NODE)

    def _task_nodes(self) -> list[ScAddr]:
        nodes = self._related_all(self._session(), "nrel_python_tutor_task")

        def order(node: ScAddr) -> tuple[int, str]:
            raw = self._value(node, "nrel_python_task_order") or "0"
            try:
                number = int(raw)
            except ValueError:
                number = 0
            return number, get_element_system_identifier(node) or ""

        return sorted(nodes, key=order)

    def _read_task(self, node: ScAddr) -> Task:
        identifier = get_element_system_identifier(node)
        if not identifier:
            raise RuntimeError("У задания отсутствует системный идентификатор")
        tests = []
        for test_node in self._related_all(node, "nrel_python_task_test"):
            test_id = get_element_system_identifier(test_node) or f"test_{len(tests) + 1}"
            tests.append(
                TestCase(
                    identifier=test_id,
                    input_data=self._value(test_node, "nrel_python_test_input") or "",
                    expected_output=self._value(test_node, "nrel_python_test_expected")
                    or "",
                )
            )
        tests.sort(key=lambda item: item.identifier)
        if not tests:
            raise RuntimeError(f"У задания {identifier} нет тестов")
        return Task(
            identifier=identifier,
            title=self._value(node, "nrel_python_task_title") or identifier,
            condition=self._value(node, "nrel_python_task_condition") or "",
            tests=tuple(tests),
        )

    def _read_attempt(self, node: ScAddr, task_identifier: str) -> Attempt:
        raw_results = self._value(node, "nrel_python_attempt_results") or "[]"
        try:
            results = json.loads(raw_results)
            if not isinstance(results, list):
                results = []
        except json.JSONDecodeError:
            results = []
        return Attempt(
            identifier=get_element_system_identifier(node) or f"attempt_{node.value}",
            task_identifier=task_identifier,
            code=self._value(node, "nrel_python_attempt_code") or "",
            passed=self._int_value(node, "nrel_python_attempt_passed"),
            total=self._int_value(node, "nrel_python_attempt_total"),
            created_at=self._value(node, "nrel_python_attempt_created_at") or "",
            results=tuple(item for item in results if isinstance(item, dict)),
        )

    def _read_message(self, node: ScAddr, task_identifier: str) -> Message:
        return Message(
            identifier=get_element_system_identifier(node) or f"message_{node.value}",
            task_identifier=task_identifier,
            role=self._value(node, "nrel_python_message_role") or "assistant",
            content=self._value(node, "nrel_python_message_content") or "",
            created_at=self._value(node, "nrel_python_message_created_at") or "",
            model=self._value(node, "nrel_python_message_model") or "",
        )

    def _set_current(self, task: ScAddr) -> None:
        session = self._session()
        template = ScTemplate()
        template.quintuple(
            session,
            sc_type.VAR_COMMON_ARC >> "_arc",
            sc_type.VAR_NODE,
            sc_type.VAR_PERM_POS_ARC,
            self._keynode("nrel_python_current_task", sc_type.CONST_NODE_NON_ROLE),
        )
        old_arcs = [row.get("_arc") for row in search_by_template(template)]
        if old_arcs:
            delete_elements(*old_arcs)
        self._relate(session, task, "nrel_python_current_task")

    def _task_node(self, identifier: str) -> ScAddr:
        node = ScKeynodes[identifier]
        if not node.is_valid():
            raise RuntimeError(f"Задание не найдено: {identifier}")
        return node

    def _related(self, source: ScAddr, relation: str) -> ScAddr | None:
        rows = self._related_all(source, relation)
        return rows[0] if rows else None

    def _related_all(self, source: ScAddr, relation: str) -> list[ScAddr]:
        template = ScTemplate()
        template.quintuple(
            source,
            sc_type.VAR_COMMON_ARC,
            sc_type.VAR_NODE >> "_target",
            sc_type.VAR_PERM_POS_ARC,
            self._keynode(relation, sc_type.CONST_NODE_NON_ROLE),
        )
        unique = {row.get("_target").value: row.get("_target") for row in search_by_template(template)}
        return list(unique.values())

    def _value(self, source: ScAddr, relation: str) -> str | None:
        template = ScTemplate()
        template.quintuple(
            source,
            sc_type.VAR_COMMON_ARC,
            sc_type.VAR_NODE_LINK >> "_link",
            sc_type.VAR_PERM_POS_ARC,
            self._keynode(relation, sc_type.CONST_NODE_NON_ROLE),
        )
        rows = search_by_template(template)
        return str(get_link_content_data(rows[0].get("_link"))) if rows else None

    def _int_value(self, source: ScAddr, relation: str) -> int:
        try:
            return int(self._value(source, relation) or 0)
        except ValueError:
            return 0

    @staticmethod
    def _keynode(identifier: str, node_type) -> ScAddr:
        return ScKeynodes.resolve(identifier, node_type)

    def _classify(self, node: ScAddr, class_identifier: str) -> None:
        generate_connector(
            sc_type.CONST_PERM_POS_ARC,
            self._keynode(class_identifier, sc_type.CONST_NODE_CLASS),
            node,
        )

    def _link_value(self, source: ScAddr, relation: str, value: str) -> None:
        link = generate_link(value)
        generate_binary_relation(
            sc_type.CONST_COMMON_ARC,
            source,
            link,
            self._keynode(relation, sc_type.CONST_NODE_NON_ROLE),
        )

    def _relate(self, source: ScAddr, target: ScAddr, relation: str) -> None:
        generate_binary_relation(
            sc_type.CONST_COMMON_ARC,
            source,
            target,
            self._keynode(relation, sc_type.CONST_NODE_NON_ROLE),
        )

    @staticmethod
    def _set_system_identifier(node: ScAddr, identifier: str) -> None:
        link = generate_link(identifier)
        generate_binary_relation(
            sc_type.CONST_COMMON_ARC,
            node,
            link,
            ScKeynodes["nrel_system_identifier"],
        )

    @staticmethod
    def _now() -> str:
        return datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")

    @staticmethod
    def _test_result_dict(result: TestResult) -> dict[str, Any]:
        return {
            "identifier": result.identifier,
            "passed": result.passed,
            "input": result.input_data,
            "expected": result.expected_output,
            "actual": result.actual_output,
            "error": result.error,
        }
