"""Запуск агентов рядом с локальной sc-machine."""

from __future__ import annotations

import logging
import os

from sc_kpm import ScServer

from .agents.module import PythonTutorModule
from .store import ScTutorStore


def main() -> None:
    logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO"))
    ws_url = os.getenv("SC_WS_URL", "ws://127.0.0.1:8090/ws_json")
    server = ScServer(ws_url)
    module: PythonTutorModule | None = None
    with server.connect():
        try:
            module = PythonTutorModule(ScTutorStore())
            server.add_modules(module)
            with server.register_modules():
                logging.info("Агенты проверки, ассистента и смены задания зарегистрированы")
                server.serve()
        finally:
            if module is not None:
                module.close()


if __name__ == "__main__":
    main()
