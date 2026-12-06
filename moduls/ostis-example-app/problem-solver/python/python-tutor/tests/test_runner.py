from __future__ import annotations

from conftest import TASKS
from ostis_python_tutor.runner import ExecutionLimits, SolutionRunner


def test_valid_solution_passes_all_tests() -> None:
    result = SolutionRunner().check(
        TASKS[0], "a, b = map(int, input().split())\nprint(a + b)"
    )
    assert result.passed == result.total == 2
    assert all(test.passed for test in result.tests)


def test_wrong_solution_returns_actual_and_expected_values() -> None:
    result = SolutionRunner().check(
        TASKS[0], "a, b = map(int, input().split())\nprint(a - b)"
    )
    assert result.passed == 0
    assert result.tests[0].expected_output == "5"
    assert result.tests[0].actual_output == "-1"
    assert "не пройден" in result.tests[0].as_text(1)


def test_syntax_error_does_not_start_tests() -> None:
    result = SolutionRunner().check(TASKS[0], "print(")
    assert result.total == 1
    assert result.tests[0].identifier == "syntax"
    assert "Синтаксическая ошибка" in (result.tests[0].error or "")


def test_infinite_loop_is_stopped_by_timeout() -> None:
    result = SolutionRunner(
        ExecutionLimits(timeout_seconds=0.2, cpu_seconds=1)
    ).check(TASKS[1], "while True:\n    pass")
    assert result.total == 1
    assert not result.tests[0].passed
    assert "Превышен лимит" in (result.tests[0].error or "")


def test_process_gets_temporary_working_directory_and_minimal_environment(monkeypatch) -> None:
    monkeypatch.setenv("COURSE_SECRET", "must-not-leak")
    source = "import os\nprint(os.getcwd())\nprint(os.getenv('COURSE_SECRET', 'absent'))"
    result = SolutionRunner().check(TASKS[1], source)
    assert result.total == 1
    assert result.tests[0].actual_output.splitlines()[0].startswith(
        "/tmp/ostis-python-solution-"
    ) or "/ostis-python-solution-" in result.tests[0].actual_output
    assert result.tests[0].actual_output.splitlines()[1] == "absent"
