# Доработка модулей интерфейсов OSTIS

Курсовая работа по технологии OSTIS. Существующие модули платформы **дополнены, а не переписаны**: визуальный редактор интерфейсов, C++-транслятор семантической модели UI в HTML и учебный ИИ-модуль на Python с локальной моделью Qwen (Ollama).

## Что реализовано

- **ostis-ui-editor** — живой предпросмотр в той же вкладке (без новых вкладок), обновление по событию БЗ, сценарная панель с показом начала/успеха/ошибки проверки, управление активным интерфейсом.
- **ostis-ui (C++)** — надёжное завершение действия трансляции со всеми статусами (`successfully` / `unsuccessfully` / `with_error`), обработка пустых и плоских моделей, generated runtime: один клик обновляет несколько выходов и списки через DOM без перезагрузки страницы, серверная автотрансляция только активного интерфейса.
- **python-tutor** — sc-агенты `action_check_solution`, `action_ask_assistant`, `action_change_task`; исполнение кода ученика в ограниченном процессе; хранение заданий, попыток, результатов и диалога в sc-memory отдельно от UI-модели; прямое обращение к локальной Ollama.
- **База знаний** — предметная область учебного прототипа и UI-модель «ИИ-ассистент Python» (20 компонентов, отдельные подписи областей).

## Тестирование

| Уровень | Инструмент | Объём |
|---|---|---|
| Редактор (TypeScript) | Vitest | 37 тестов |
| Транслятор (C++) | GoogleTest | 7 тестов, включая поднятие тестовой БЗ |
| Учебный модуль (Python) | pytest | 17 тестов |

Плюс сценарная проверка в самом редакторе и визуальная проверка сгенерированного HTML.

## Совместимость

| Репозиторий | Ветка | Коммит |
|---|---|---|
| `ostis-example-app` | `0.10.0` | `48218b5b` |
| `ostis-ui-editor` | `main` | `6fbb2e64` |
| `ostis-ui` | `feature/SCS_to_HTML` | `cff70b12` |

Подробные команды установки, сборки и запуска — ниже.

---

# Установка и запуск

## 1. Что находится в проекте

Проект является **наложением (moduls) на три исходных репозитория**, а не самостоятельным дистрибутивом OSTIS. В нём находятся полные версии всех изменённых и новых файлов. Исходные репозитории нужны потому, что в наложение не копировались неизменённые файлы, sc-machine, sc-web и внешние зависимости.

```text
moduls/
├── ostis-example-app/
│   ├── knowledge-base/
│   │   ├── ui_editor_model/abstract_ui_model.scs
│   │   └── examples/subject_domain_of_python_tutor/
│   │       ├── python_tutor.scs
│   │       └── python_tutor_interface.scs
│   └── problem-solver/python/python-tutor/
│       ├── pyproject.toml
│       ├── src/ostis_python_tutor/
│       │   ├── agents/
│       │   │   ├── base.py
│       │   │   ├── check_solution.py
│       │   │   ├── ask_assistant.py
│       │   │   ├── change_task.py
│       │   │   └── module.py
│       │   ├── domain.py
│       │   ├── store.py
│       │   ├── runner.py
│       │   ├── ollama.py
│       │   └── main.py
│       └── tests/ (включая test_interface_model.py)
├── ostis-ui/
│   └── translators/HTMLTranslatorModule/
│       ├── agents/HTMLTranslatorAgent.cpp
│       ├── agents/AutoRepresentationAgent.*
│       ├── html-translator/HTMLTranslator.cpp
│       ├── utils/HTMLTagMapper.hpp
│       └── tests/ (агенты, generated runtime, SCs, ex_flat.scs и ex_empty.scs)
└── ostis-ui-editor/
    └── client/
        ├── package.json
        ├── package-lock.json
        └── src/
            ├── editor/ScenarioPanel.tsx
            ├── model/
            ├── sc/
            └── scenario/
```


Существующий `ostis-ui-llm-module` не изменялся и в наложение не включён. Он нужен только для прежнего чата редактора. Новый агент `action_ask_assistant` работает отдельно и напрямую обращается к локальной Ollama.

## 2. Совместимые исходные версии

Изменения подготовлены на следующих версиях:

| Репозиторий | Ветка | Исходный коммит |
|---|---|---|
| `ostis-example-app` | `0.10.0` | `48218b5b5dba2288b030368f77bd82c3c05d08b5` |
| `ostis-ui-editor` | `main` | `6fbb2e642d18872cc5b3c2dea706d43d813408a6` |
| `ostis-ui` | `feature/SCS_to_HTML` | `cff70b12aeed6db6ecf46e50f34adfa61a942518` |

Если репозитории уже есть, необязательно скачивать их заново. Сначала сохраните собственные локальные изменения. Для воспроизводимой установки с нуля:

```bash
git clone https://github.com/ostis-apps/ostis-example-app.git
git -C ostis-example-app checkout 48218b5b5dba2288b030368f77bd82c3c05d08b5
git -C ostis-example-app submodule update --init --recursive

git clone https://github.com/vodo4kin/ostis-ui-editor.git
git -C ostis-ui-editor checkout 6fbb2e642d18872cc5b3c2dea706d43d813408a6

git clone https://github.com/Glentas/ostis-ui.git
git -C ostis-ui checkout cff70b12aeed6db6ecf46e50f34adfa61a942518
```
Более подробно про установку [ostis-example-app](https://github.com/ostis-apps/ostis-example-app) (sc-machine). (**ВАЖНО! Используйте Native Installation**)
и [ostis-ui feature SC_to_HTML](https://github.com/Glentas/ostis-ui/tree/feature/SC_to_HTML)
## 3. Куда копировать файлы

Из каталога, в котором находится `moduls`, выполните, подставив свои пути:

```bash
cp -a moduls/ostis-example-app/. /путь/к/ostis-example-app/
cp -a moduls/ostis-ui-editor/. /путь/к/ostis-ui-editor/
cp -a moduls/ostis-ui/. /путь/к/ostis-ui/
```

Например, если все репозитории и распакованный проект лежат в одном каталоге:

```bash
cp -a moduls/ostis-example-app/. ../ostis-example-app/
cp -a moduls/ostis-ui-editor/. ../ostis-ui-editor/
cp -a moduls/ostis-ui/. ../ostis-ui/
```

В результате:

- редактор попадает в `ostis-ui-editor/client`;
- C++-транслятор и автотрансляция попадают в `ostis-ui/translators/HTMLTranslatorModule`;
- Python-агенты попадают в `ostis-example-app/problem-solver/python/python-tutor`;
- предметная область и UI попадают в `ostis-example-app/knowledge-base/examples/subject_domain_of_python_tutor`;
- обязательная схема UI попадает в `ostis-example-app/knowledge-base/ui_editor_model/abstract_ui_model.scs`.

Не переносите новый UI в `ui_examples` вместо указанного каталога: он должен собираться вместе с `ostis-example-app`. В `repo.path` уже должна присутствовать строка `knowledge-base/`.

## 4. Требования

Рекомендуется Ubuntu/Debian или WSL2. Для runner нужны Unix `resource`, process groups и `RLIMIT_*`; нативный Windows для него не подходит.

Нужны:

- Git;
- Python 3.11+;
- Node.js 20.19+ или 22.12+ и npm;
- CMake 3.24+;
- Conan 2;
- компилятор с поддержкой C++20 и `<format>`; предпочтителен GCC 13+;
- установленный `ostis-example-app` с sc-machine 0.10.5;
- Ollama только для функции ассистента.

Проверка версий:

```bash
python3 --version
node --version
cmake --version
conan --version
g++ --version
```

## 5. Сборка ostis-example-app

Если приложение уже собрано и `build/Release/extensions` существует, этот шаг можно пропустить.

```bash
cd /путь/к/ostis-example-app
git submodule update --init --recursive

conan profile detect
conan remote add ostis-ai https://conan.ostis.net/artifactory/api/conan/ostis-ai-library
# Если remote `ostis-ai` уже существует, повторно добавлять его не нужно.

conan install . -s build_type=Release --build=missing
./scripts/install_cxx_problem_solver.sh
cmake --preset release-conan
cmake --build --preset release
```

Подробная базовая установка описана в `ostis-example-app/README.md`. Для новых Python-агентов C++-код example-app переписывать не требуется.

## 6. Сборка HTML-транслятора и автотрансляции

```bash
cd /путь/к/ostis-ui
conan profile detect
conan remote add ostis-ai https://conan.ostis.net/artifactory/api/conan/ostis-ai-library
# Пропустите предыдущую команду, если remote уже существует.

conan install . -s build_type=Release -s compiler.cppstd=17 -s '&:compiler.cppstd=20' --build=missing
cmake --preset release-conan
cmake --build --preset release
```

Раздельные настройки `compiler.cppstd` нужны при сборке зависимостей из исходников: `sc-machine 0.10.5` содержит старый сгенерированный ANTLR-код и собирается как C++17, а текущий `ostis-ui` (`&:` в Conan) — как C++20. Это не меняет исходный код модулей.

Скопируйте библиотеку в расширения example-app:

```bash
cp build/Release/lib/libostis-ui-html-translator.so \
  /путь/к/ostis-example-app/build/Release/extensions/
```

При каждом изменении C++-файлов транслятора повторите сборку, копирование `.so` и перезапуск sc-machine.

### Запуск C++-тестов

Тесты включаются Debug-конфигурацией:

```bash
cd /путь/к/ostis-ui
conan install . -s build_type=Debug -s compiler.cppstd=17 -s '&:compiler.cppstd=20' --build=missing
cmake --preset debug-conan
cmake --build --preset debug
. build/Debug/generators/conanrun.sh
ctest --test-dir build/Debug --output-on-failure
```

Исполняемый файл тестов также должен находиться в `build/Debug/bin/ostis-ui-html-translator-agent-test`.

В среде подготовки проекта модуль собран, все **7 GoogleTest пройдены**, включая `AutoRepresentationTest` и регрессионные тесты generated runtime. `TranslateUi` дополнительно проверяет плоский интерфейс без связей `contains` и пустую модель; `FinishesInvalidModelWithError` подтверждает завершение ошибочной модели через `action_finished_with_error`. Локально использовался GCC 12 с временной header-only совместимостью для `<format>` только в тестовой копии. В передаваемых исходниках этой совместимости нет; на вашей машине нужен GCC 13+ или другой компилятор с полным C++20 `<format>`.

## 7. Сборка базы знаний

После копирования SCs и `.so`:

```bash
cd /путь/к/ostis-example-app
./scripts/start.sh build_kb
```

Команда использует `repo.path` и пересобирает `kb.bin` с очисткой прежнего хранилища. Выполняйте её после каждого изменения файлов в `knowledge-base`.

В базу должны попасть:

- `concept_ui_interface`, `concept_ui_object`, все типы и свойства UI;
- `nrel_ui_contains`, `nrel_ui_input_target`, `nrel_ui_output_target`;
- `nrel_html_representation`, `concept_current_ostis_ui_model`;
- `action_translate_sc_to_html`;
- `action_check_solution`, `action_ask_assistant`, `action_change_task`;
- `python_tutor_session`, `python_task_sum`, `python_task_max`;
- `python_education_interface` и его 20 компонентов, включая отдельные подписи `txt_task_label`, `txt_results_label`, `txt_dialog_label`, `txt_history_label`.

## 8. Запуск системы

Нужны четыре процесса. Запускайте их в отдельных терминалах и оставляйте работающими.

### Терминал 1: sc-machine

```bash
cd /путь/к/ostis-example-app
./scripts/start.sh machine
```

Ожидаемый WebSocket: `ws://127.0.0.1:8090/ws_json`. В журнале должны появиться инициализация `HTMLTranslatorModule` и подписки его агентов.

### Терминал 2: Ollama, только для вопросов ассистенту

```bash
ollama serve
```

В другом терминале один раз скачайте модель, заданную по умолчанию:

```bash
ollama pull qwen3.5:4b
```

Если используется другая уже установленная локальная Qwen, передайте её имя Python-модулю через `OLLAMA_MODEL`. Не выставляйте Ollama на `0.0.0.0` и не открывайте порт `11434` наружу.

### Терминал 3: Python-агенты

```bash
cd /путь/к/ostis-example-app/problem-solver/python/python-tutor
python3 -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
pip install -e '.[dev]'

# Необязательно: значения по умолчанию уже совпадают с локальным запуском.
export SC_WS_URL=ws://127.0.0.1:8090/ws_json
export OLLAMA_BASE_URL=http://127.0.0.1:11434
export OLLAMA_MODEL=qwen3.5:4b

python -m ostis_python_tutor.main
```

Должно появиться сообщение о регистрации агентов проверки, ассистента и смены задания. Этот процесс должен работать всё время, пока используются кнопки сгенерированного интерфейса.

Модульные тесты Python запускаются без sc-machine и без Ollama:

```bash
cd /путь/к/ostis-example-app/problem-solver/python/python-tutor
source .venv/bin/activate
pytest -q
```

В подготовленной версии успешно выполнено **17 Python-тестов**: 14 модульных и 3 структурных проверки SCs-модели интерфейса.

### Терминал 4: визуальный редактор

```bash
cd /путь/к/ostis-ui-editor/client
npm ci
npm test
npm run build
npm run dev -- --host 127.0.0.1
```

Откройте адрес Vite, обычно `http://127.0.0.1:5173`. В подготовленной версии успешно выполнены **37 тестов редактора** и production-сборка.

Порядок процессов важен: сначала соберите KB, затем запустите sc-machine, затем Python-агентов и редактор. Ollama нужна только при нажатии кнопки вопроса.

## 9. Как открыть учебный интерфейс

1. В редакторе нажмите «Подключиться к БЗ», если подключение не установилось автоматически.
2. В списке интерфейсов выберите «ИИ-ассистент Python» (`python_education_interface`).
3. Нажмите постоянно видимую кнопку «Предпросмотр» и разрешите всплывающее окно. Редактор сохранит модель, запустит трансляцию и откроет HTML в той же вкладке. Ожидание различает успешное, неуспешное и ошибочное завершение действия. Если агент завершился с ошибкой, сообщение заменит текст «Предпросмотр…» как в редакторе, так и во вкладке. Если схема транслятора не загружена, кнопка останется на месте, но будет недоступна и покажет соответствующую подсказку.
4. Проверьте компоновку: «Условие задачи», «Результаты проверки», «Диалог с ассистентом» и «История попыток» должны быть отдельными подписями в левой верхней части своих областей, а не центрированным текстом окна.
5. В поле решения введите, например:

   ```python
   a, b = map(int, input().split())
   print(a + b)
   ```

6. Нажмите «Проверить решение». Должны обновиться общий итог, результаты двух тестов, история и диалог без перезагрузки страницы.
7. Введите вопрос и нажмите кнопку вопроса. Для ответа должны работать Ollama и Python-процесс.
8. Нажмите «Следующее задание». Должно открыться упражнение о максимуме трёх чисел, а редакторы и прежние результаты должны очиститься.

Старый статический `python_education_interface.html` из исходных материалов не является результатом новой трансляции и для этой проверки не нужен. Новый HTML создаётся C++-транслятором после запуска системы. В среде подготовки такой HTML фактически сгенерирован из обновлённого SCs и визуально проверен; все его script-блоки прошли синтаксическую проверку.

## 10. Проверка автотрансляции и сценарной панели

### Автотрансляция

1. Выберите интерфейс и откройте «Предпросмотр».
2. Измените компонент в редакторе.
3. Нажмите «Сохранить». Именно сохранение записывает изменения в sc-memory; локальное перетаскивание до сохранения событий БЗ не создаёт.
4. Через debounce должна повторно выполниться трансляция активного интерфейса.
5. Уже открытая вкладка должна обновиться без создания новой вкладки.

Отслеживается только активный интерфейс, обозначенный `concept_current_ostis_ui_model`.

### Сценарная проверка

Нажмите «Проверка», затем «Запустить проверку». Панель показывает создание временной модели, чтение, редактирование, повторное сохранение и чтение, трансляцию и очистку. При успехе появляется HTML с маркером `scenario-output-ok`; при ошибке отображаются неудачный и пропущенные шаги.

Панель использует настоящие функции БЗ и транслятора, поэтому без sc-machine и `.so` она должна показывать ошибку, а не успешный результат.

## 11. Если что-то не работает

### «В БЗ нет схемы UI»

Проверьте наличие `knowledge-base/ui_editor_model/abstract_ui_model.scs`, повторно выполните `build_kb` и перезапустите sc-machine.

### Кнопка «Предпросмотр» недоступна

Прочитайте подсказку кнопки и статус редактора. Если указано отсутствие схемы HTML-транслятора, проверьте `abstract_ui_model.scs`, повторно соберите БЗ и переподключитесь. Проверка доступности выполняется только чтением схемы и не создаёт тестовых действий без аргумента.

### Кнопка доступна, но трансляция завершается ошибкой или таймаутом

Проверьте, что `libostis-ui-html-translator.so` находится в `build/Release/extensions`, а в журнале sc-machine есть `HTMLTranslatorModule`. Убедитесь, что после последней сборки `.so` скопирован повторно, а sc-machine перезапущен. После обновления файлов `HTMLTranslatorAgent.cpp` или `HTMLTranslator.cpp` эти три действия обязательны: пересобрать модуль, заменить `.so`, перезапустить sc-machine; одной перезагрузки страницы редактора недостаточно.

Если отображается `action_finished_with_error`, агент явно завершил действие с ошибкой. Причину нужно искать в журнале sc-machine рядом с `HTML translation failed: ...` и `Description()`. Редактор проверяет это состояние как по событию, так и периодическим чтением из БЗ, поэтому такая ошибка больше не должна маскироваться под общий таймаут. Если всё же истекли 30 секунд без какого-либо статуса завершения, проверяйте версию загруженной `.so` и регистрацию агента.

Одиночное предупреждение `HTMLTranslatorAgent ... initiation condition ... unsuccessfully` непосредственно перед реальной трансляцией может относиться к служебному действию `AutoRepresentationAgent` и само по себе не означает отказ. Итог определяется по сообщению `Active UI representation updated automatically` либо по следующему за ним полному тексту ошибки `Description()`.

### HTML открылся, но кнопки ничего не делают

Проверьте Python-процесс, WebSocket `127.0.0.1:8090`, консоль браузера и журналы sc-machine. Действия должны называться точно `action_check_solution`, `action_ask_assistant`, `action_change_task`.

### Проверка работает, а ассистент возвращает ошибку

Проверьте `ollama serve`, имя модели в `OLLAMA_MODEL` и адрес `http://127.0.0.1:11434`. Новый агент не использует чат редактора и старый LLM-модуль.

### После изменения SCs данные не появились

Остановите sc-machine, повторите `./scripts/start.sh build_kb`, затем запустите процессы снова.

## 12. Что уже проверено и что осталось

Уже выполнены: 37 тестов и production-сборка редактора, 17 Python-тестов, сборка C++-модуля и 7 GoogleTest. `AutoRepresentationTest` подтверждает повторную трансляцию после изменения link. Отдельно проверены уже завершённые и вновь завершаемые действия трансляции, статусы `action_finished_successfully`, `action_finished_unsuccessfully`, `action_finished_with_error`, плоский и пустой интерфейсы, а также отображение ошибки в открытой вкладке. HTML из `python_education_interface.scs` фактически сгенерирован, его компоновка и синтаксис JavaScript проверены.

На полной рабочей среде остаётся проверить:

- Round-trip `ScTutorStore`: запись и повторное чтение попыток, сообщений и смены задания.
- Выполнение `action_check_solution`, `action_ask_assistant`, `action_change_task` через WebSocket.
- Реальный ответ локальной Qwen.
- Живой предпросмотр и сценарную панель в браузере редактора с запущенной БЗ.
- Повторное использование уже открытой вкладки после сохранения модели.

Runner пользовательского кода ограничивает процесс, но не является production-grade sandbox. Для непроверенного кода нужны дополнительная контейнерная изоляция, ограничение сети и системных вызовов.
