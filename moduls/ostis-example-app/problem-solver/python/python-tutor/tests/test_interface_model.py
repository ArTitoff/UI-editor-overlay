from pathlib import Path
import re


INTERFACE_PATH = (
    Path(__file__).resolve().parents[4]
    / "knowledge-base"
    / "examples"
    / "subject_domain_of_python_tutor"
    / "python_tutor_interface.scs"
)


def property_value(source: str, component: str, property_name: str) -> str:
    match = re.search(
        rf"^{re.escape(component)}_{re.escape(property_name)}\s*<-\s*"
        rf"concept_ui_{re.escape(property_name)};\s*=>\s*nrel_ui_value:\s*"
        rf"\[([^\]]*)\];\s*->\s*{re.escape(component)};;$",
        source,
        re.MULTILINE,
    )
    assert match, f"Missing property {component}.{property_name}"
    return match.group(1)


def test_interface_has_twenty_unique_components_and_four_area_labels():
    source = INTERFACE_PATH.read_text(encoding="utf-8")
    components = re.findall(
        r"^python_education_interface => nrel_ui_has_component: ([a-z0-9_]+);;$",
        source,
        re.MULTILINE,
    )
    assert len(components) == 20
    assert len(set(components)) == 20

    labels = {
        "txt_task_label": ("wnd_task", "Условие задачи"),
        "txt_results_label": ("wnd_results", "Результаты проверки"),
        "txt_dialog_label": ("wnd_dialog", "Диалог с ассистентом"),
        "txt_history_label": ("wnd_history", "История попыток"),
    }
    for label, (window, value) in labels.items():
        assert label in components
        assert re.search(rf"^{label} <- concept_ui_text;;$", source, re.MULTILINE)
        assert f"{window} => nrel_ui_contains: {label};;" in source
        assert property_value(source, label, "text_value") == value
        assert property_value(source, label, "text_align") == "left"


def test_windows_do_not_use_their_own_text_as_area_labels():
    source = INTERFACE_PATH.read_text(encoding="utf-8")
    for window in ("wnd_task", "wnd_results", "wnd_dialog", "wnd_history"):
        assert property_value(source, window, "text_value") == ""


def test_labels_and_dynamic_content_do_not_overlap():
    source = INTERFACE_PATH.read_text(encoding="utf-8")
    ordered_pairs = (
        ("txt_task_label", "txt_task"),
        ("txt_results_label", "txt_check_summary"),
        ("txt_check_summary", "list_results"),
        ("txt_dialog_label", "scroll_dialog"),
        ("txt_history_label", "list_history"),
    )
    for upper, lower in ordered_pairs:
        upper_bottom = int(property_value(source, upper, "y")) + int(
            property_value(source, upper, "height")
        )
        assert upper_bottom <= int(property_value(source, lower, "y"))

    for window, content in (
        ("wnd_task", "txt_task"),
        ("wnd_results", "list_results"),
        ("wnd_dialog", "area_question"),
        ("wnd_history", "list_history"),
    ):
        window_bottom = int(property_value(source, window, "y")) + int(
            property_value(source, window, "height")
        )
        content_bottom = int(property_value(source, content, "y")) + int(
            property_value(source, content, "height")
        )
        assert content_bottom <= window_bottom
