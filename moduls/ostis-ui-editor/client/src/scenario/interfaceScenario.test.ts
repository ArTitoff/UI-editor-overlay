import { describe, expect, it, vi } from 'vitest'
import type { InterfaceModel } from '../model/types'
import {
  runInterfaceScenario,
  SCENARIO_OUTPUT_MARKER,
  type InterfaceScenarioDeps,
} from './interfaceScenario'

function createDeps() {
  const store = new Map<string, InterfaceModel>()
  const deps: InterfaceScenarioDeps = {
    existingIds: [],
    originalActiveId: 'user_interface',
    writeModel: vi.fn(async (model: InterfaceModel) => {
      store.set(model.id, structuredClone(model))
    }),
    readModel: vi.fn(async (modelId: string) => {
      const model = store.get(modelId)
      if (!model) {
        throw new Error('missing model')
      }
      return structuredClone(model)
    }),
    translateModel: vi.fn(async (modelId: string) => {
      const model = store.get(modelId)
      const output = model?.components.find(
        (component) => component.typeId === 'text',
      )
      return `<main>${output?.props.text_value ?? ''}</main>`
    }),
    deleteModel: vi.fn(async (model: InterfaceModel) => {
      store.delete(model.id)
    }),
    restoreActive: vi.fn(async (_modelId: string) => undefined),
  }
  return { deps, store }
}

describe('runInterfaceScenario', () => {
  it('round-trips edits and links through storage, translates HTML and cleans up', async () => {
    const { deps, store } = createDeps()
    const updates: string[] = []
    deps.onUpdate = (steps) => {
      const current = steps.find((step) => step.status === 'running')
      if (current) {
        updates.push(current.id)
      }
    }

    const report = await runInterfaceScenario(deps)

    expect(report.ok).toBe(true)
    expect(report.html).toContain(SCENARIO_OUTPUT_MARKER)
    expect(report.steps.every((step) => step.status === 'passed')).toBe(true)
    expect(updates).toEqual([
      'create',
      'read',
      'edit',
      'save',
      'verify',
      'translate',
      'cleanup',
    ])
    expect(deps.writeModel).toHaveBeenCalledTimes(2)
    expect(deps.readModel).toHaveBeenCalledTimes(2)
    expect(deps.translateModel).toHaveBeenCalledOnce()
    expect(deps.deleteModel).toHaveBeenCalledWith(
      expect.objectContaining({ id: report.modelId }),
    )
    expect(deps.restoreActive).toHaveBeenCalledWith('user_interface')
    expect(store.size).toBe(0)
  })

  it('marks the failed readback, skips translation and still restores the user context', async () => {
    const { deps } = createDeps()
    const originalRead = deps.readModel
    let readCount = 0
    deps.readModel = vi.fn(async (modelId: string) => {
      readCount += 1
      const model = await originalRead(modelId)
      if (readCount === 2) {
        model.components = model.components.filter(
          (component) => component.typeId !== 'text',
        )
      }
      return model
    })

    const report = await runInterfaceScenario(deps)

    expect(report.ok).toBe(false)
    expect(report.steps.find((step) => step.id === 'verify')?.status).toBe(
      'failed',
    )
    expect(report.steps.find((step) => step.id === 'translate')?.status).toBe(
      'skipped',
    )
    expect(report.steps.find((step) => step.id === 'cleanup')?.status).toBe(
      'passed',
    )
    expect(deps.translateModel).not.toHaveBeenCalled()
    expect(deps.deleteModel).toHaveBeenCalledOnce()
    expect(deps.restoreActive).toHaveBeenCalledWith('user_interface')
  })

  it('reports translator errors instead of showing a false success', async () => {
    const { deps } = createDeps()
    deps.translateModel = vi.fn(async () => {
      throw new Error('translator unavailable')
    })

    const report = await runInterfaceScenario(deps)
    const translation = report.steps.find((step) => step.id === 'translate')

    expect(report.ok).toBe(false)
    expect(translation?.status).toBe('failed')
    expect(translation?.error).toBe('translator unavailable')
    expect(report.steps.find((step) => step.id === 'cleanup')?.status).toBe(
      'passed',
    )
  })
})
