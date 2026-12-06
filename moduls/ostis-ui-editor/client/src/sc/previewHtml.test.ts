import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  ScAddr,
  ScClient,
  ScConstruction,
  ScEventSubscription,
  ScEventSubscriptionParams,
  ScEventType,
  ScLinkContent,
  ScLinkContentType,
  ScTemplate,
  ScTemplateResult,
  ScType,
} from 'ts-sc-client'
import {
  isHtmlTranslatorAvailable,
  openHtmlPreview,
  showHtmlPreviewError,
  translateInterfaceToHtml,
  waitActionOutcome,
  watchInterfaceHtml,
} from './previewHtml'

function createPreviewClient(getHtml: () => string) {
  const interfaceNode = new ScAddr(2)
  const htmlLink = new ScAddr(3)
  let emit: (() => void) | undefined
  const client = {
    resolveKeynodes: vi.fn(async (params: ReadonlyArray<{ id: string }>) =>
      Object.fromEntries(
        params.map(({ id }) => [
          id,
          id === 'python_tutor' ? interfaceNode : new ScAddr(1),
        ]),
      ),
    ),
    searchByTemplate: vi.fn(async () => [
      new ScTemplateResult({ _html: 0 }, [htmlLink]),
    ]),
    getLinkContents: vi.fn(async () => [
      new ScLinkContent(getHtml(), ScLinkContentType.String, htmlLink),
    ]),
    createElementaryEventSubscriptions: vi.fn(
      async (params: ScEventSubscriptionParams[]) => {
        const subscription = params[0]
        emit = () =>
          subscription.callback(
            interfaceNode,
            new ScAddr(20),
            htmlLink,
            7,
          )
        return [
          new ScEventSubscription(
            7,
            ScEventType.AfterGenerateOutgoingArc,
            subscription.callback,
          ),
        ]
      },
    ),
    destroyElementaryEventSubscriptions: vi.fn(
      async (_eventIdOrIds: number[] | number) => undefined,
    ),
  }
  return {
    client: client as unknown as ScClient,
    spies: client,
    emit: () => emit?.(),
  }
}

async function flushPromises(): Promise<void> {
  await Promise.resolve()
  await Promise.resolve()
  await Promise.resolve()
}

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('isHtmlTranslatorAvailable', () => {
  it('checks the schema without initiating an argument-less probe action', async () => {
    const client = {
      resolveKeynodes: vi.fn(async (params: ReadonlyArray<{ id: string }>) =>
        Object.fromEntries(params.map(({ id }) => [id, new ScAddr(10)])),
      ),
      getElementsTypes: vi.fn(async () => [ScType.ConstNodeClass]),
      generateElements: vi.fn(),
    }

    await expect(
      isHtmlTranslatorAvailable(client as unknown as ScClient),
    ).resolves.toBe(true)
    expect(client.getElementsTypes).toHaveBeenCalledExactlyOnceWith([
      expect.any(ScAddr),
    ])
    expect(client.generateElements).not.toHaveBeenCalled()
  })

  it('reports unavailable schema without creating actions', async () => {
    const client = {
      resolveKeynodes: vi.fn(async () => ({})),
      getElementsTypes: vi.fn(),
      generateElements: vi.fn(),
    }

    await expect(
      isHtmlTranslatorAvailable(client as unknown as ScClient),
    ).resolves.toBe(false)
    expect(client.getElementsTypes).not.toHaveBeenCalled()
    expect(client.generateElements).not.toHaveBeenCalled()
  })
})

describe('watchInterfaceHtml', () => {
  it('debounces event bursts and reads the latest HTML once', async () => {
    vi.useFakeTimers()
    let html = '<main>first</main>'
    const { client, spies, emit } = createPreviewClient(() => html)
    const onHtml = vi.fn()
    const stop = await watchInterfaceHtml('python_tutor', onHtml, client)

    emit()
    emit()
    emit()
    await vi.advanceTimersByTimeAsync(149)
    expect(onHtml).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(1)
    expect(onHtml).toHaveBeenCalledExactlyOnceWith('<main>first</main>')
    expect(spies.getLinkContents).toHaveBeenCalledTimes(1)

    html = '<main>second</main>'
    emit()
    emit()
    await vi.advanceTimersByTimeAsync(150)
    expect(onHtml).toHaveBeenLastCalledWith('<main>second</main>')
    expect(spies.getLinkContents).toHaveBeenCalledTimes(2)

    await stop()
    expect(spies.destroyElementaryEventSubscriptions).toHaveBeenCalledWith(7)
    emit()
    await vi.advanceTimersByTimeAsync(300)
    expect(spies.getLinkContents).toHaveBeenCalledTimes(2)
  })

  it('does not publish a read result after disposal', async () => {
    vi.useFakeTimers()
    let resolveContent: ((content: ScLinkContent[]) => void) | undefined
    const { client, spies, emit } = createPreviewClient(() => '<main>late</main>')
    spies.getLinkContents.mockImplementation(
      () =>
        new Promise<ScLinkContent[]>((resolve) => {
          resolveContent = resolve
        }),
    )
    const onHtml = vi.fn()
    const stop = await watchInterfaceHtml('python_tutor', onHtml, client)

    emit()
    await vi.advanceTimersByTimeAsync(150)
    expect(resolveContent).toBeDefined()
    await stop()
    resolveContent?.([
      new ScLinkContent(
        '<main>late</main>',
        ScLinkContentType.String,
        new ScAddr(3),
      ),
    ])
    await flushPromises()

    expect(onHtml).not.toHaveBeenCalled()
  })
})


describe('waitActionOutcome', () => {
  const action = new ScAddr(100)
  const states = {
    finished: new ScAddr(104),
    finishedOk: new ScAddr(101),
    finishedFail: new ScAddr(102),
    finishedError: new ScAddr(103),
  }

  function createActionClient(initialState: ScAddr | null = null) {
    let state = initialState
    let callback: (() => void) | undefined
    const client = {
      searchByTemplate: vi.fn(async (template: ScTemplate) => {
        const source = template.triples[0].source.value
        return source instanceof ScAddr && source.value === state?.value
          ? [new ScTemplateResult({}, [])]
          : []
      }),
      createElementaryEventSubscriptions: vi.fn(
        async (params: ScEventSubscriptionParams[]) => {
          callback = () =>
            params[0].callback(action, new ScAddr(200), state ?? action, 9)
          return [
            new ScEventSubscription(
              9,
              ScEventType.AfterGenerateIncomingArc,
              params[0].callback,
            ),
          ]
        },
      ),
      destroyElementaryEventSubscriptions: vi.fn(async () => undefined),
    }
    return {
      client: client as unknown as ScClient,
      spies: client,
      finish(stateAddr: ScAddr) {
        state = stateAddr
        callback?.()
      },
    }
  }

  it.each([
    ['ok', states.finishedOk],
    ['fail', states.finishedFail],
    ['error', states.finishedError],
    ['error', states.finished],
  ])('reads an already finished %s action', async (outcome, state) => {
    const { client } = createActionClient(state)
    await expect(
      waitActionOutcome(client, action, states, 1_000),
    ).resolves.toBe(outcome)
  })

  it('recognizes action_finished_with_error emitted after initiation', async () => {
    const { client, spies, finish } = createActionClient()
    const waiting = waitActionOutcome(client, action, states, 1_000)
    await flushPromises()
    finish(states.finishedError)

    await expect(waiting).resolves.toBe('error')
    expect(spies.destroyElementaryEventSubscriptions).toHaveBeenCalledWith(9)
  })

  it('does not reduce an unfinished action to a false success', async () => {
    vi.useFakeTimers()
    const { client } = createActionClient()
    const waiting = waitActionOutcome(client, action, states, 500)
    const assertion = expect(waiting).rejects.toThrow('error.agentWaitTimeout')
    await vi.advanceTimersByTimeAsync(500)
    await assertion
  })
})

describe('translateInterfaceToHtml', () => {
  const interfaceNode = new ScAddr(2)
  const htmlLink = new ScAddr(3)
  const action = new ScAddr(100)
  const addresses: Record<string, ScAddr> = {
    action: new ScAddr(10),
    action_translate_sc_to_html: new ScAddr(11),
    action_initiated: new ScAddr(12),
    action_finished: new ScAddr(13),
    action_finished_successfully: new ScAddr(14),
    action_finished_unsuccessfully: new ScAddr(15),
    action_finished_with_error: new ScAddr(16),
    rrel_1: new ScAddr(17),
    nrel_html_representation: new ScAddr(18),
    python_tutor: interfaceNode,
  }

  function createTranslationClient(finalState: ScAddr) {
    let state: ScAddr | null = null
    const client = {
      resolveKeynodes: vi.fn(async (params: ReadonlyArray<{ id: string }>) =>
        Object.fromEntries(params.map(({ id }) => [id, addresses[id]])),
      ),
      generateElements: vi.fn(async (construction: ScConstruction) => {
        if (construction.commands.length === 1) {
          state = finalState
          return [new ScAddr(201)]
        }
        return construction.commands.map((_, index) =>
          index === 0 ? action : new ScAddr(300 + index),
        )
      }),
      searchByTemplate: vi.fn(async (template: ScTemplate) => {
        const source = template.triples[0].source.value
        if (source instanceof ScAddr && source.value === state?.value) {
          return [new ScTemplateResult({}, [])]
        }
        if (
          source instanceof ScAddr &&
          source.value === interfaceNode.value &&
          template.triples.length === 2
        ) {
          return [new ScTemplateResult({ _html: 0 }, [htmlLink])]
        }
        return []
      }),
      getLinkContents: vi.fn(async () => [
        new ScLinkContent(
          '<main>translated</main>',
          ScLinkContentType.String,
          htmlLink,
        ),
      ]),
      createElementaryEventSubscriptions: vi.fn(
        async (params: ScEventSubscriptionParams[]) => [
          new ScEventSubscription(
            9,
            ScEventType.AfterGenerateIncomingArc,
            params[0].callback,
          ),
        ],
      ),
      destroyElementaryEventSubscriptions: vi.fn(async () => undefined),
    }
    return { client: client as unknown as ScClient, spies: client }
  }

  it('creates a complete action, initiates it and reads the generated HTML', async () => {
    const { client, spies } = createTranslationClient(
      addresses.action_finished_successfully,
    )

    await expect(
      translateInterfaceToHtml('python_tutor', client),
    ).resolves.toBe('<main>translated</main>')

    const firstConstruction = spies.generateElements.mock
      .calls[0][0] as ScConstruction
    expect(firstConstruction.commands).toHaveLength(5)
    expect(firstConstruction.commands[0].type).toEqual(ScType.ConstNode)
    expect(spies.generateElements).toHaveBeenCalledTimes(2)
  })

  it('reports action_finished_with_error instead of waiting for a timeout', async () => {
    const { client } = createTranslationClient(
      addresses.action_finished_with_error,
    )

    await expect(
      translateInterfaceToHtml('python_tutor', client),
    ).rejects.toThrow('error.translateAgentError')
  })
})

describe('preview document', () => {
  it('navigates the reused tab to the generated HTML blob', () => {
    const createObjectURL = vi.fn(() => 'blob:preview')
    const revokeObjectURL = vi.fn()
    vi.stubGlobal('URL', { createObjectURL, revokeObjectURL })
    const setTimeoutSpy = vi.fn()
    vi.stubGlobal('window', { setTimeout: setTimeoutSpy })
    const target = { location: { href: '' } } as unknown as Window

    openHtmlPreview('<main>ready</main>', target)

    expect(target.location.href).toBe('blob:preview')
    expect(createObjectURL).toHaveBeenCalledOnce()
    expect(setTimeoutSpy).toHaveBeenCalledOnce()
  })

  it('replaces pending content with a readable plain-text error', () => {
    const heading = { textContent: '' }
    const details = { textContent: '' }
    const document = {
      title: '',
      open: vi.fn(),
      write: vi.fn(),
      close: vi.fn(),
      querySelector: vi.fn((selector: string) =>
        selector === 'h1' ? heading : details,
      ),
    }
    const target = { document } as unknown as Window

    showHtmlPreviewError('Предпросмотр', 'Ошибка <трансляции>', target)

    expect(document.open).toHaveBeenCalledOnce()
    expect(document.close).toHaveBeenCalledOnce()
    expect(document.title).toBe('Предпросмотр')
    expect(heading.textContent).toBe('Предпросмотр')
    expect(details.textContent).toBe('Ошибка <трансляции>')
  })
})
