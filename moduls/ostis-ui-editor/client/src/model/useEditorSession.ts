import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  exportHtmlFile,
  exportModelAsScsFile,
  exportModelsAsScsZip,
  type ExportFormat,
  type ExportScope,
} from '../export'
import {
  deleteModelFromSc,
  isDialogAssistantAvailable,
  isHtmlTranslatorAvailable,
  listInterfacesFromSc,
  openHtmlPreview,
  readModelFromSc,
  resetScClient,
  setActiveInterface,
  showHtmlPreviewError,
  translateInterfaceToHtml,
  watchInterfaceHtml,
  writeModelToSc,
  type ScInterfaceRef,
} from '../sc'
import type {
  ComponentProps,
  ComponentTypeId,
  InterfaceModel,
  LinkKindId,
} from './types'
import {
  addComponent,
  addLink,
  createEmptyModel,
  duplicateModel,
  moveComponentLayer,
  pasteClipboard,
  removeComponents,
  removeLink,
  takeClipboard,
  updateComponentProps,
  type EditorClipboard,
} from './modelOps'
import {
  cloneModel,
  diffModels,
  revertChange,
  type ModelChange,
} from './modelDiff'
import { expandWithDescendants } from './containsRelations'
import {
  runInterfaceScenario,
  type ScenarioStep,
} from '../scenario/interfaceScenario'
import { clampGroupMoveDelta } from './geometry'
import { resolveMessage, t } from '../i18n'
import {
  normalizeInterfaceTitle,
  validateInterfaceTitle,
} from './limits'

const HISTORY_LIMIT = 50

const KB_CONNECTING = 'status.connecting'
const KB_WORKING = 'status.working'

function errText(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

function isKbConnectionError(err: unknown): boolean {
  const text = errText(err).toLowerCase()
  return (
    text.startsWith('error.connecttimeout') ||
    text.startsWith('error.kbnoschema') ||
    text.includes('таймаут') ||
    text.includes('timeout') ||
    text.includes('подключен') ||
    text.includes('connect') ||
    text.includes('связи') ||
    text.includes('connection') ||
    text.includes('websocket') ||
    text.includes('network')
  )
}

export function useEditorSession() {
  const [model, setModel] = useState<InterfaceModel>(() => createEmptyModel())
  const [baseline, setBaseline] = useState<InterfaceModel>(() =>
    createEmptyModel(),
  )
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [history, setHistory] = useState<InterfaceModel[]>([])
  const [future, setFuture] = useState<InterfaceModel[]>([])
  const [clipboard, setClipboard] = useState<EditorClipboard | null>(null)
  const [revealId, setRevealId] = useState<string | null>(null)
  const [interfaces, setInterfaces] = useState<ScInterfaceRef[]>([])
  const [scConnected, setScConnected] = useState(false)
  const [htmlTranslatorAvailable, setHtmlTranslatorAvailable] = useState(false)
  const [dialogAssistantAvailable, setDialogAssistantAvailable] =
    useState(false)
  const [scBusy, setScBusy] = useState(false)
  const [scMessage, setScMessage] = useState<string | null>(KB_CONNECTING)
  const [scenarioSteps, setScenarioSteps] = useState<ScenarioStep[]>([])
  const [scenarioHtml, setScenarioHtml] = useState<string | null>(null)
  const [scenarioStatus, setScenarioStatus] = useState<
    'idle' | 'running' | 'passed' | 'failed'
  >('idle')
  const [booted, setBooted] = useState(false)

  const modelRef = useRef(model)
  modelRef.current = model
  const selectedIdsRef = useRef(selectedIds)
  selectedIdsRef.current = selectedIds
  const clipboardRef = useRef(clipboard)
  clipboardRef.current = clipboard
  const historyRef = useRef(history)
  historyRef.current = history
  const futureRef = useRef(future)
  futureRef.current = future
  const pasteCountRef = useRef(0)
  const busyRef = useRef(false)
  const previewWindowRef = useRef<Window | null>(null)
  const previewUnsubscribeRef = useRef<(() => Promise<void>) | null>(null)
  const previewWatchGenerationRef = useRef(0)

  const changes = useMemo(
    () => diffModels(baseline, model),
    [baseline, model],
  )
  const dirty = changes.length > 0
  const dirtyRef = useRef(dirty)
  dirtyRef.current = dirty

  const applyLoaded = useCallback((loaded: InterfaceModel) => {
    historyRef.current = []
    futureRef.current = []
    setHistory([])
    setFuture([])
    setSelectedIds([])
    setRevealId(null)
    setClipboard(null)
    pasteCountRef.current = 0
    setBaseline(cloneModel(loaded))
    setModel(loaded)
  }, [])

  const pushUndoSnapshot = useCallback((snapshot: InterfaceModel) => {
    const stack = [...historyRef.current, snapshot]
    if (stack.length > HISTORY_LIMIT) {
      stack.shift()
    }
    historyRef.current = stack
    futureRef.current = []
    setHistory(stack)
    setFuture([])
  }, [])

  const clearWorkspace = useCallback(() => {
    applyLoaded(createEmptyModel())
  }, [applyLoaded])

  const refreshList = useCallback(async () => {
    const list = await listInterfacesFromSc()
    setInterfaces(list)
    return list
  }, [])

  const persistCurrent = useCallback(async () => {
    const current = modelRef.current
    await writeModelToSc(current)
    setBaseline(cloneModel(current))
    setInterfaces((prev) => {
      const next = prev.filter((item) => item.id !== current.id)
      next.push({ id: current.id, title: current.title })
      next.sort((a, b) =>
        a.title.localeCompare(b.title, 'en', { sensitivity: 'base' }),
      )
      return next
    })
  }, [])

  const runSc = useCallback(
    async (
      task: () => Promise<void>,
      options?: { pendingMessage?: string },
    ) => {
      if (busyRef.current) {
        return
      }
      busyRef.current = true
      setScBusy(true)
      setScMessage(options?.pendingMessage ?? KB_WORKING)
      try {
        await task()
      } catch (err) {
        if (isKbConnectionError(err)) {
          setScConnected(false)
          setHtmlTranslatorAvailable(false)
          setDialogAssistantAvailable(false)
          resetScClient()
        }
        setScMessage(errText(err))
        throw err
      } finally {
        busyRef.current = false
        setScBusy(false)
      }
    },
    [],
  )

  const boot = useCallback(async () => {
    setScMessage(KB_CONNECTING)
    await runSc(
      async () => {
        const list = await refreshList()
        const [htmlOk, dialogOk] = await Promise.all([
          isHtmlTranslatorAvailable(),
          isDialogAssistantAvailable(),
        ])
        setHtmlTranslatorAvailable(htmlOk)
        setDialogAssistantAvailable(dialogOk)
        setScConnected(true)
        if (list.length === 0) {
          clearWorkspace()
          setScMessage(htmlOk ? null : 'toolbar.translatorUnavailable')
          return
        }
        const loaded = await readModelFromSc(list[0].id)
        await setActiveInterface(list[0].id)
        applyLoaded(loaded)
        setScMessage(htmlOk ? null : 'toolbar.translatorUnavailable')
      },
      { pendingMessage: KB_CONNECTING },
    ).catch(() => {
      setScConnected(false)
      setHtmlTranslatorAvailable(false)
      setDialogAssistantAvailable(false)
    })
  }, [applyLoaded, clearWorkspace, refreshList, runSc])

  const reconnect = useCallback(async () => {
    await boot()
  }, [boot])

  useEffect(() => {
    if (booted) {
      return
    }
    setBooted(true)
    void boot()
  }, [boot, booted])

  const pushCheckpoint = useCallback(() => {
    pushUndoSnapshot(structuredClone(modelRef.current))
  }, [pushUndoSnapshot])

  const commit = useCallback(
    (prev: InterfaceModel, next: InterfaceModel) => {
      if (next === prev) {
        return prev
      }
      pushUndoSnapshot(structuredClone(prev))
      return next
    },
    [pushUndoSnapshot],
  )

  const hasActiveInterface = interfaces.some(
    (item) => item.id === model.id,
  )
  const hasActiveRef = useRef(hasActiveInterface)
  hasActiveRef.current = hasActiveInterface

  const save = useCallback(async () => {
    if (!scConnected) {
      setScMessage('status.noConnection')
      return
    }
    if (!hasActiveRef.current) {
      setScMessage('status.pickOrCreate')
      return
    }
    try {
      await runSc(async () => {
        await persistCurrent()
        setScMessage('status.saved')
      })
    } catch {
      /* message already set */
    }
  }, [persistCurrent, runSc, scConnected])

  const startPreviewWatch = useCallback((modelId: string) => {
    const generation = ++previewWatchGenerationRef.current
    const previousUnsubscribe = previewUnsubscribeRef.current
    previewUnsubscribeRef.current = null
    if (previousUnsubscribe) {
      void previousUnsubscribe().catch(() => undefined)
    }

    void watchInterfaceHtml(modelId, (html) => {
      if (generation !== previewWatchGenerationRef.current) {
        return
      }
      const target = previewWindowRef.current
      if (target && !target.closed) {
        openHtmlPreview(html, target)
      }
    })
      .then((unsubscribe) => {
        if (generation !== previewWatchGenerationRef.current) {
          void unsubscribe()
          return
        }
        previewUnsubscribeRef.current = unsubscribe
      })
      .catch((err) => {
        console.error('Failed to watch HTML preview', err)
      })
  }, [])

  useEffect(
    () => () => {
      previewWatchGenerationRef.current += 1
      if (previewUnsubscribeRef.current) {
        void previewUnsubscribeRef.current()
        previewUnsubscribeRef.current = null
      }
      previewWindowRef.current = null
    },
    [],
  )

  const preview = useCallback(async () => {
    if (!scConnected) {
      setScMessage('status.noConnection')
      return
    }
    if (!htmlTranslatorAvailable) {
      setScMessage('toolbar.translatorUnavailable')
      return
    }
    if (!hasActiveRef.current) {
      setScMessage('status.pickOrCreate')
      return
    }
    if (busyRef.current) {
      setScMessage('status.working')
      return
    }

    const previousWindow = previewWindowRef.current
    const isNewPreview = !previousWindow || previousWindow.closed
    const previewWindow = isNewPreview
      ? window.open('about:blank', '_blank')
      : previousWindow
    if (!previewWindow) {
      setScMessage('status.allowPopups')
      return
    }
    previewWindowRef.current = previewWindow
    if (isNewPreview) {
      const title = t('status.previewDocument')
      const pending = t('status.previewPending')
      previewWindow.document.write(
        `<!doctype html><title>${title}</title><body>${pending}</body>`,
      )
      previewWindow.document.close()
    }

    const modelId = modelRef.current.id
    try {
      await runSc(
        async () => {
          setScMessage('status.previewSaving')
          await persistCurrent()
          setScMessage('status.htmlPending')
          const html = await translateInterfaceToHtml(modelId)
          setScMessage('status.previewOpening')
          openHtmlPreview(html, previewWindow)
          startPreviewWatch(modelId)
          setScMessage('status.previewReady')
        },
        { pendingMessage: 'status.previewPending' },
      )
    } catch (err) {
      if (!previewWindow.closed) {
        showHtmlPreviewError(
          t('status.previewDocument'),
          resolveMessage(errText(err)),
          previewWindow,
        )
      }
    }
  }, [
    htmlTranslatorAvailable,
    persistCurrent,
    runSc,
    scConnected,
    startPreviewWatch,
  ])

  const runScenarioCheck = useCallback(async () => {
    if (!scConnected) {
      setScMessage('status.noConnection')
      return
    }
    if (!htmlTranslatorAvailable) {
      setScMessage('toolbar.translatorUnavailable')
      return
    }
    if (busyRef.current) {
      return
    }

    setScenarioStatus('running')
    setScenarioSteps([])
    setScenarioHtml(null)
    try {
      await runSc(
        async () => {
          const report = await runInterfaceScenario({
            existingIds: interfaces.map((item) => item.id),
            originalActiveId: hasActiveRef.current ? modelRef.current.id : null,
            writeModel: writeModelToSc,
            readModel: readModelFromSc,
            translateModel: translateInterfaceToHtml,
            deleteModel: deleteModelFromSc,
            restoreActive: setActiveInterface,
            onUpdate: setScenarioSteps,
          })
          setScenarioSteps(report.steps)
          setScenarioHtml(report.html)
          setScenarioStatus(report.ok ? 'passed' : 'failed')
          await refreshList()
          setScMessage(
            report.ok ? 'status.scenarioPassed' : 'status.scenarioFailed',
          )
        },
        { pendingMessage: 'status.scenarioRunning' },
      )
    } catch {
      setScenarioStatus('failed')
    }
  }, [htmlTranslatorAvailable, interfaces, refreshList, runSc, scConnected])

  const refreshOpenPreview = useCallback(
    async (modelId: string) => {
      const previewWindow = previewWindowRef.current
      if (!previewWindow || previewWindow.closed) {
        return
      }
      startPreviewWatch(modelId)
      const html = await translateInterfaceToHtml(modelId)
      if (!previewWindow.closed) {
        openHtmlPreview(html, previewWindow)
      }
    },
    [startPreviewWatch],
  )

  const createNew = useCallback(
    async (title: string) => {
      const error = validateInterfaceTitle(title, interfaces)
      if (error) {
        setScMessage(error)
        return
      }
      if (!scConnected) {
        setScMessage('status.noConnection')
        return
      }
      const normalized = normalizeInterfaceTitle(title)
      try {
        await runSc(async () => {
          if (hasActiveRef.current && dirtyRef.current) {
            await persistCurrent()
          }
          const empty = createEmptyModel(
            normalized,
            interfaces.map((item) => item.id),
          )
          await writeModelToSc(empty)
          applyLoaded(empty)
          await refreshOpenPreview(empty.id)
          await refreshList()
          setScMessage('status.created')
        })
      } catch {
        /* message already set */
      }
    },
    [
      applyLoaded,
      interfaces,
      persistCurrent,
      refreshList,
      refreshOpenPreview,
      runSc,
      scConnected,
    ],
  )

  const renameCurrent = useCallback(
    async (title: string) => {
      if (!hasActiveRef.current) {
        return
      }
      const current = modelRef.current
      const error = validateInterfaceTitle(title, interfaces, current.id)
      if (error) {
        setScMessage(error)
        return
      }
      if (!scConnected) {
        setScMessage('status.noConnection')
        return
      }
      const normalized = normalizeInterfaceTitle(title)
      if (normalized === normalizeInterfaceTitle(current.title)) {
        setScMessage(null)
        return
      }
      try {
        await runSc(async () => {
          const next = { ...current, title: normalized }
          await writeModelToSc(next)
          applyLoaded(next)
          await refreshOpenPreview(next.id)
          await refreshList()
          setScMessage('status.renamed')
        })
      } catch {
        /* message already set */
      }
    },
    [applyLoaded, interfaces, refreshList, refreshOpenPreview, runSc, scConnected],
  )

  const duplicateCurrent = useCallback(
    async (title: string) => {
      if (!hasActiveRef.current) {
        return
      }
      const error = validateInterfaceTitle(title, interfaces)
      if (error) {
        setScMessage(error)
        return
      }
      if (!scConnected) {
        setScMessage('status.noConnection')
        return
      }
      const normalized = normalizeInterfaceTitle(title)
      try {
        await runSc(async () => {
          if (dirtyRef.current) {
            await persistCurrent()
          }
          const source = modelRef.current
          const copy = duplicateModel(
            source,
            normalized,
            interfaces.map((item) => item.id),
          )
          await writeModelToSc(copy)
          applyLoaded(copy)
          await refreshOpenPreview(copy.id)
          await refreshList()
          setScMessage('status.duplicated')
        })
      } catch {
        /* message already set */
      }
    },
    [
      applyLoaded,
      interfaces,
      persistCurrent,
      refreshList,
      refreshOpenPreview,
      runSc,
      scConnected,
    ],
  )

  const selectInterface = useCallback(
    async (id: string) => {
      if (!id || (hasActiveRef.current && id === modelRef.current.id)) {
        return
      }
      if (!scConnected) {
        setScMessage('status.noConnection')
        return
      }
      try {
        await runSc(async () => {
          if (hasActiveRef.current && dirtyRef.current) {
            await persistCurrent()
          }
          const loaded = await readModelFromSc(id)
          await setActiveInterface(id)
          applyLoaded(loaded)
          await refreshOpenPreview(id)
          setScMessage(null)
        })
      } catch {
        /* message already set */
      }
    },
    [applyLoaded, persistCurrent, refreshOpenPreview, runSc, scConnected],
  )

  const exportInterfaces = useCallback(
    async (scope: ExportScope, format: ExportFormat) => {
      if (!scConnected) {
        setScMessage('status.noConnection')
        return
      }
      if (scope === 'current' && !hasActiveRef.current) {
        setScMessage('status.pickInterface')
        return
      }
      if (format === 'html') {
        if (!htmlTranslatorAvailable || scope !== 'current') {
          return
        }
      }

      try {
        await runSc(
          async () => {
            if (format === 'html') {
              await persistCurrent()
              const current = modelRef.current
              const html = await translateInterfaceToHtml(current.id)
              exportHtmlFile(html, current)
              setScMessage('status.htmlSaved')
              return
            }

            if (hasActiveRef.current && dirtyRef.current) {
              await persistCurrent()
            }

            if (scope === 'current') {
              const loaded = await readModelFromSc(modelRef.current.id)
              exportModelAsScsFile(loaded)
              setScMessage('status.exported')
              return
            }

            const list = await refreshList()
            if (list.length === 0) {
              throw new Error('error.noInterfacesExport')
            }
            const models: InterfaceModel[] = []
            for (const item of list) {
              models.push(await readModelFromSc(item.id))
            }
            exportModelsAsScsZip(models)
            setScMessage('status.exported')
          },
          {
            pendingMessage:
              format === 'html' ? 'status.htmlPending' : undefined,
          },
        )
      } catch {
        /* message already set */
      }
    },
    [htmlTranslatorAvailable, persistCurrent, refreshList, runSc, scConnected],
  )

  const removeCurrent = useCallback(async () => {
    if (!scConnected) {
      setScMessage('status.noConnection')
      return
    }
    const current = modelRef.current
    const known = interfaces.some((item) => item.id === current.id)
    if (!known) {
      setScMessage('status.notInKb')
      return
    }
    try {
      await runSc(async () => {
        await deleteModelFromSc(current)
        const list = await refreshList()
        if (list.length === 0) {
          clearWorkspace()
          setScMessage('status.deleted')
          return
        }
        const loaded = await readModelFromSc(list[0].id)
        applyLoaded(loaded)
        setScMessage('status.deleted')
      })
    } catch {
      /* message already set */
    }
  }, [
    applyLoaded,
    clearWorkspace,
    interfaces,
    refreshList,
    runSc,
    scConnected,
  ])

  const placeType = useCallback(
    (typeId: ComponentTypeId) => {
      if (busyRef.current || !hasActiveRef.current) {
        return
      }
      setModel((prev) => {
        const { model: next, componentId } = addComponent(prev, typeId)
        setSelectedIds([componentId])
        setRevealId(componentId)
        return commit(prev, next)
      })
    },
    [commit],
  )

  const select = useCallback((id: string | null, additive = false) => {
    if (busyRef.current) {
      return
    }
    if (id === null) {
      setSelectedIds([])
      return
    }
    if (!additive) {
      setSelectedIds([id])
      return
    }
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    )
  }, [])

  const selectMany = useCallback((ids: string[], additive = false) => {
    if (busyRef.current) {
      return
    }
    if (!additive) {
      setSelectedIds(ids)
      return
    }
    if (ids.length === 0) {
      return
    }
    setSelectedIds((prev) => {
      const next = new Set(prev)
      for (const id of ids) {
        next.add(id)
      }
      return [...next]
    })
  }, [])

  const selectAll = useCallback(() => {
    if (busyRef.current || !hasActiveRef.current) {
      return
    }
    setSelectedIds(modelRef.current.components.map((item) => item.id))
  }, [])

  const clearSelection = useCallback(() => {
    if (busyRef.current) {
      return
    }
    setSelectedIds([])
  }, [])

  const patchProps = useCallback(
    (componentIds: string | string[], patch: Partial<ComponentProps>) => {
      if (busyRef.current) {
        return
      }
      const ids = Array.isArray(componentIds) ? componentIds : [componentIds]
      if (ids.length === 0) {
        return
      }
      setModel((prev) => {
        let next = prev
        for (const id of ids) {
          next = updateComponentProps(next, id, patch)
        }
        return next === prev ? prev : commit(prev, next)
      })
    },
    [commit],
  )

  const patchPropsLive = useCallback(
    (componentId: string, patch: Partial<ComponentProps>) => {
      if (busyRef.current) {
        return
      }
      setModel((prev) => updateComponentProps(prev, componentId, patch))
    },
    [],
  )

  const patchPropsLiveMany = useCallback(
    (items: { id: string; patch: Partial<ComponentProps> }[]) => {
      if (busyRef.current || items.length === 0) {
        return
      }
      setModel((prev) => {
        let next = prev
        for (const item of items) {
          next = updateComponentProps(next, item.id, item.patch)
        }
        return next
      })
    },
    [],
  )

  const pushCheckpointGuarded = useCallback(() => {
    if (busyRef.current) {
      return
    }
    pushCheckpoint()
  }, [pushCheckpoint])

  const deleteSelected = useCallback(() => {
    if (busyRef.current) {
      return
    }
    const ids = selectedIdsRef.current
    if (ids.length === 0) {
      return
    }
    setSelectedIds([])
    setModel((prev) => commit(prev, removeComponents(prev, ids)))
  }, [commit])

  const moveSelectedLayer = useCallback(
    (direction: 'up' | 'down') => {
      if (busyRef.current) {
        return
      }
      const ids = selectedIdsRef.current
      if (ids.length !== 1) {
        return
      }
      setModel((prev) =>
        commit(prev, moveComponentLayer(prev, ids[0], direction)),
      )
    },
    [commit],
  )

  const copySelected = useCallback(() => {
    if (busyRef.current) {
      return
    }
    const clip = takeClipboard(modelRef.current, selectedIdsRef.current)
    if (!clip) {
      return
    }
    pasteCountRef.current = 0
    setClipboard(clip)
  }, [])

  const cutSelected = useCallback(() => {
    if (busyRef.current) {
      return
    }
    const ids = selectedIdsRef.current
    const clip = takeClipboard(modelRef.current, ids)
    if (!clip) {
      return
    }
    pasteCountRef.current = 0
    setClipboard(clip)
    setSelectedIds([])
    setModel((prev) => commit(prev, removeComponents(prev, ids)))
  }, [commit])

  const pasteFromClipboard = useCallback(() => {
    if (busyRef.current) {
      return
    }
    const clip = clipboardRef.current
    if (!clip) {
      return
    }
    pasteCountRef.current += 1
    const offset = 24 * pasteCountRef.current
    setModel((prev) => {
      const { model: next, newIds } = pasteClipboard(prev, clip, offset)
      if (newIds.length === 0) {
        return prev
      }
      setSelectedIds(newIds)
      setRevealId(newIds[0] ?? null)
      return commit(prev, next)
    })
  }, [commit])

  const duplicateSelected = useCallback(() => {
    if (busyRef.current) {
      return
    }
    const clip = takeClipboard(modelRef.current, selectedIdsRef.current)
    if (!clip) {
      return
    }
    setModel((prev) => {
      const { model: next, newIds } = pasteClipboard(prev, clip, 24)
      if (newIds.length === 0) {
        return prev
      }
      setSelectedIds(newIds)
      setRevealId(newIds[0] ?? null)
      return commit(prev, next)
    })
  }, [commit])

  const clearReveal = useCallback(() => {
    setRevealId(null)
  }, [])

  const nudgeSelected = useCallback(
    (dx: number, dy: number) => {
      if (busyRef.current) {
        return
      }
      const seed = selectedIdsRef.current
      if (seed.length === 0) {
        return
      }
      setModel((prev) => {
        const ids = expandWithDescendants(prev.components, prev.links, seed)
        const origins: { id: string; x: number; y: number }[] = []
        for (const id of ids) {
          const item = prev.components.find((c) => c.id === id)
          if (!item) {
            continue
          }
          origins.push({ id, x: item.props.x, y: item.props.y })
        }
        const clamped = clampGroupMoveDelta(origins, dx, dy)
        if (clamped.dx === 0 && clamped.dy === 0) {
          return prev
        }
        let next = prev
        for (const item of origins) {
          next = updateComponentProps(next, item.id, {
            x: Math.round(item.x + clamped.dx),
            y: Math.round(item.y + clamped.dy),
          })
        }
        return commit(prev, next)
      })
    },
    [commit],
  )

  const linkTo = useCallback(
    (kind: LinkKindId, targetId: string) => {
      if (busyRef.current) {
        return
      }
      const ids = selectedIdsRef.current
      if (ids.length !== 1) {
        return
      }
      setModel((prev) => commit(prev, addLink(prev, kind, ids[0], targetId)))
    },
    [commit],
  )

  const dropLink = useCallback(
    (linkId: string) => {
      if (busyRef.current) {
        return
      }
      setModel((prev) => commit(prev, removeLink(prev, linkId)))
    },
    [commit],
  )

  const undo = useCallback(() => {
    if (busyRef.current) {
      return
    }
    const stack = historyRef.current
    if (stack.length === 0) {
      return
    }
    const prev = stack[stack.length - 1]
    const nextHistory = stack.slice(0, -1)
    const nextFuture = [
      ...futureRef.current,
      structuredClone(modelRef.current),
    ]
    if (nextFuture.length > HISTORY_LIMIT) {
      nextFuture.shift()
    }
    historyRef.current = nextHistory
    futureRef.current = nextFuture
    setHistory(nextHistory)
    setFuture(nextFuture)
    setModel(prev)
    setSelectedIds((cur) =>
      cur.filter((id) => prev.components.some((c) => c.id === id)),
    )
  }, [])

  const redo = useCallback(() => {
    if (busyRef.current) {
      return
    }
    const stack = futureRef.current
    if (stack.length === 0) {
      return
    }
    const next = stack[stack.length - 1]
    const nextFuture = stack.slice(0, -1)
    const nextHistory = [
      ...historyRef.current,
      structuredClone(modelRef.current),
    ]
    if (nextHistory.length > HISTORY_LIMIT) {
      nextHistory.shift()
    }
    historyRef.current = nextHistory
    futureRef.current = nextFuture
    setHistory(nextHistory)
    setFuture(nextFuture)
    setModel(next)
    setSelectedIds((cur) =>
      cur.filter((id) => next.components.some((c) => c.id === id)),
    )
  }, [])

  const revertModelChange = useCallback(
    (change: ModelChange) => {
      if (busyRef.current) {
        return
      }
      setModel((prev) => {
        const next = revertChange(prev, baseline, change)
        if (next === prev) {
          return prev
        }
        return commit(prev, next)
      })
    },
    [baseline, commit],
  )

  const selected =
    selectedIds.length === 1
      ? (model.components.find((c) => c.id === selectedIds[0]) ?? null)
      : null

  const selection = useMemo(() => {
    const byId = new Map(model.components.map((c) => [c.id, c]))
    const items: typeof model.components = []
    for (const id of selectedIds) {
      const item = byId.get(id)
      if (item) {
        items.push(item)
      }
    }
    return items
  }, [model.components, selectedIds])

  const layerIndex = useMemo(() => {
    if (!selected) {
      return -1
    }
    const sorted = [...model.components].sort(
      (a, b) => a.props.order - b.props.order,
    )
    return sorted.findIndex((c) => c.id === selected.id)
  }, [model.components, selected])

  const layerCount = model.components.length

  return {
    model,
    selected,
    selection,
    selectedIds,
    revealId,
    interfaces,
    activeInterfaceId: hasActiveInterface ? model.id : '',
    hasActiveInterface,
    scConnected,
    scBusy,
    scMessage,
    canUndo: hasActiveInterface && history.length > 0 && !scBusy,
    canRedo: hasActiveInterface && future.length > 0 && !scBusy,
    canCopy: hasActiveInterface && selectedIds.length > 0 && !scBusy,
    canPaste: hasActiveInterface && clipboard !== null && !scBusy,
    canMoveUp:
      hasActiveInterface &&
      !scBusy &&
      selected !== null &&
      layerIndex >= 0 &&
      layerIndex < layerCount - 1,
    canMoveDown:
      hasActiveInterface && !scBusy && selected !== null && layerIndex > 0,
    changes: hasActiveInterface ? changes : [],
    dirty: hasActiveInterface && dirty,
    canSave: hasActiveInterface && scConnected && dirty && !scBusy,
    htmlTranslatorAvailable,
    dialogAssistantAvailable,
    canPreview:
      hasActiveInterface &&
      scConnected &&
      htmlTranslatorAvailable &&
      !scBusy,
    canScenarioCheck: scConnected && htmlTranslatorAvailable && !scBusy,
    scenarioSteps,
    scenarioHtml,
    scenarioStatus,
    canCreate: scConnected && !scBusy,
    canRename: hasActiveInterface && scConnected && !scBusy,
    canDuplicate: hasActiveInterface && scConnected && !scBusy,
    canDelete: hasActiveInterface && scConnected && !scBusy,
    canExport:
      scConnected &&
      !scBusy &&
      (hasActiveInterface || interfaces.length > 0),
    canExportCurrent: hasActiveInterface && scConnected && !scBusy,
    canExportAll:
      scConnected &&
      !scBusy &&
      (interfaces.length > 0 || hasActiveInterface),
    canSelect: scConnected && !scBusy && interfaces.length > 0,
    placeType,
    select,
    selectMany,
    selectAll,
    clearSelection,
    patchProps,
    patchPropsLive,
    patchPropsLiveMany,
    pushCheckpoint: pushCheckpointGuarded,
    deleteSelected,
    moveSelectedLayer,
    copySelected,
    cutSelected,
    pasteFromClipboard,
    duplicateSelected,
    clearReveal,
    nudgeSelected,
    linkTo,
    dropLink,
    undo,
    redo,
    revertModelChange,
    save,
    preview,
    runScenarioCheck,
    createNew,
    renameCurrent,
    duplicateCurrent,
    exportInterfaces,
    removeCurrent,
    selectInterface,
    reconnect,
  }
}
