"""Ограниченный запуск учебных решений в отдельном процессе ОС.

Это защитный контур прототипа, а не production-grade sandbox: изоляция сети и
системных вызовов должна добавляться контейнером или отдельным worker-ом.
"""

from __future__ import annotations

import ast
import os
import resource
import signal
import subprocess
import sys
import tempfile
from dataclasses import dataclass
from pathlib import Path

from .domain import CheckResult, Task, TestResult


@dataclass(frozen=True, slots=True)
class ExecutionLimits:
    timeout_seconds: float = 2.0
    cpu_seconds: int = 2
    memory_bytes: int = 64 * 1024 * 1024
    output_bytes: int = 64 * 1024
    max_source_bytes: int = 100 * 1024


class SolutionRunner:
    def __init__(self, limits: ExecutionLimits | None = None) -> None:
        self.limits = limits or ExecutionLimits()

    def check(self, task: Task, source: str) -> CheckResult:
        if len(source.encode("utf-8")) > self.limits.max_source_bytes:
            return CheckResult(
                [
                    TestResult(
                        identifier="source",
                        passed=False,
                        input_data="",
                        expected_output="",
                        error="Превышен допустимый размер исходного кода",
                    )
                ]
            )
        try:
            ast.parse(source)
        except SyntaxError as exc:
            return CheckResult(
                [
                    TestResult(
                        identifier="syntax",
                        passed=False,
                        input_data="",
                        expected_output="",
                        error=f"Синтаксическая ошибка: строка {exc.lineno}: {exc.msg}",
                    )
                ]
            )
        return CheckResult([self._run_test(test, source) for test in task.tests])

    def _run_test(self, test, source: str) -> TestResult:
        with tempfile.TemporaryDirectory(prefix="ostis-python-solution-") as directory:
            workdir = Path(directory)
            script = workdir / "solution.py"
            script.write_text(source, encoding="utf-8")
            with (workdir / "stdout.txt").open("w+b") as stdout, (
                workdir / "stderr.txt"
            ).open("w+b") as stderr:
                process = subprocess.Popen(
                    [sys.executable, "-I", "-S", str(script)],
                    stdin=subprocess.PIPE,
                    stdout=stdout,
                    stderr=stderr,
                    cwd=workdir,
                    env={
                        "PATH": "/usr/local/bin:/usr/bin:/bin",
                        "LANG": "C.UTF-8",
                        "PYTHONIOENCODING": "utf-8",
                    },
                    start_new_session=True,
                    preexec_fn=self._apply_limits,
                )
                try:
                    process.communicate(
                        test.input_data.encode("utf-8"), timeout=self.limits.timeout_seconds
                    )
                except subprocess.TimeoutExpired:
                    os.killpg(process.pid, signal.SIGKILL)
                    process.communicate()
                    return TestResult(
                        identifier=test.identifier,
                        passed=False,
                        input_data=test.input_data,
                        expected_output=test.expected_output,
                        error=f"Превышен лимит {self.limits.timeout_seconds:g} с",
                    )

                stdout.seek(0)
                stderr.seek(0)
                actual = stdout.read(self.limits.output_bytes + 1).decode(
                    "utf-8", errors="replace"
                )
                error_output = stderr.read(self.limits.output_bytes + 1).decode(
                    "utf-8", errors="replace"
                )

        actual = actual.rstrip("\r\n")
        expected = test.expected_output.rstrip("\r\n")
        if process.returncode != 0:
            detail = error_output.strip().splitlines()
            message = detail[-1] if detail else f"Код завершения: {process.returncode}"
            return TestResult(
                identifier=test.identifier,
                passed=False,
                input_data=test.input_data,
                expected_output=test.expected_output,
                actual_output=actual,
                error=message,
            )
        return TestResult(
            identifier=test.identifier,
            passed=actual == expected,
            input_data=test.input_data,
            expected_output=test.expected_output,
            actual_output=actual,
        )

    def _apply_limits(self) -> None:
        limits = self.limits
        resource.setrlimit(resource.RLIMIT_CPU, (limits.cpu_seconds, limits.cpu_seconds + 1))
        resource.setrlimit(resource.RLIMIT_AS, (limits.memory_bytes, limits.memory_bytes))
        resource.setrlimit(resource.RLIMIT_FSIZE, (limits.output_bytes, limits.output_bytes))
        resource.setrlimit(resource.RLIMIT_NOFILE, (32, 32))
