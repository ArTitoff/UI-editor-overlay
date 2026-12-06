import {
  addComponent,
  addLink,
  createEmptyModel,
  removeComponent,
  updateComponentProps,
} from '../model/modelOps'
import type { InterfaceModel } from '../model/types'

export const SCENARIO_OUTPUT_MARKER = 'scenario-output-ok'

export type ScenarioStepId =
  | 'create'
  | 'read'
  | 'edit'
  | 'save'
  | 'verify'
  | 'translate'
  | 'cleanup'

export type ScenarioStepStatus =
  | 'pending'
  | 'running'
  | 'passed'
  | 'failed'
  | 'skipped'

export type ScenarioStep = {
  id: ScenarioStepId
  status: ScenarioStepStatus
  error: string | null
}

export type ScenarioReport = {
  ok: boolean
  modelId: string | null
  html: string | null
  steps: ScenarioStep[]
}

export type InterfaceScenarioDeps = {
  existingIds: string[]
  originalActiveId: string | null
  writeModel: (model: InterfaceModel) => Promise<void>
  readModel: (modelId: string) => Promise<InterfaceModel>
  translateModel: (modelId: string) => Promise<string>
  deleteModel: (model: InterfaceModel) => Promise<void>
  restoreActive: (modelId: string) => Promise<void>
  onUpdate?: (steps: ScenarioStep[]) => void
}

const STEP_IDS: ScenarioStepId[] = [
  'create',
  'read',
  'edit',
  'save',
  'verify',
  'translate',
  'cleanup',
]

const MAIN_STEP_IDS = STEP_IDS.filter((id) => id !== 'cleanup')

function initialSteps(): ScenarioStep[] {
  return STEP_IDS.map((id) => ({ id, status: 'pending', error: null }))
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function requireCondition(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(message)
  }
}

function buildEditedModel(empty: InterfaceModel): InterfaceModel {
  let model = empty
  const container = addComponent(model, 'window')
  model = container.model
  const input = addComponent(model, 'text_area')
  model = input.model
  const button = addComponent(model, 'button')
  model = button.model
  const output = addComponent(model, 'text')
  model = output.model
  const disposable = addComponent(model, 'spacer')
  model = disposable.model

  model = updateComponentProps(model, input.componentId, {
    name: 'scenario_input',
    text_value: '2+2',
  })
  model = updateComponentProps(model, button.componentId, {
    name: 'scenario_check',
    text_value: 'Check',
    action_id: 'action_check_solution',
  })
  model = updateComponentProps(model, output.componentId, {
    name: 'scenario_output',
    text_value: SCENARIO_OUTPUT_MARKER,
  })
  model = removeComponent(model, disposable.componentId)

  model = addLink(model, 'contains', container.componentId, input.componentId)
  model = addLink(model, 'input_target', button.componentId, input.componentId)
  model = addLink(model, 'output_target', button.componentId, output.componentId)
  return model
}

function assertEditedModel(model: InterfaceModel): void {
  requireCondition(model.components.length === 4, 'error.scenarioComponentCount')
  requireCondition(
    !model.components.some((component) => component.typeId === 'spacer'),
    'error.scenarioDelete',
  )
  const input = model.components.find(
    (component) => component.typeId === 'text_area',
  )
  requireCondition(
    input?.props.text_value === '2+2',
    'error.scenarioProperty',
  )
  requireCondition(
    model.links.some((link) => link.kind === 'contains'),
    'error.scenarioContains',
  )
  requireCondition(
    model.links.some((link) => link.kind === 'input_target'),
    'error.scenarioInputTarget',
  )
  requireCondition(
    model.links.some((link) => link.kind === 'output_target'),
    'error.scenarioOutputTarget',
  )
}

export async function runInterfaceScenario(
  deps: InterfaceScenarioDeps,
): Promise<ScenarioReport> {
  let steps = initialSteps()
  let modelId: string | null = null
  let editedModel: InterfaceModel | null = null
  let html: string | null = null
  let failed = false

  const publish = () => deps.onUpdate?.(steps.map((step) => ({ ...step })))
  const patchStep = (
    id: ScenarioStepId,
    status: ScenarioStepStatus,
    error: string | null = null,
  ) => {
    steps = steps.map((step) =>
      step.id === id ? { ...step, status, error } : step,
    )
    publish()
  }

  for (const id of MAIN_STEP_IDS) {
    if (failed) {
      patchStep(id, 'skipped')
      continue
    }

    patchStep(id, 'running')
    try {
      if (id === 'create') {
        const empty = createEmptyModel('Scenario check', deps.existingIds)
        editedModel = empty
        modelId = empty.id
        await deps.writeModel(empty)
      } else if (id === 'read') {
        const loaded = await deps.readModel(modelId as string)
        requireCondition(loaded.id === modelId, 'error.scenarioInitialRead')
        requireCondition(
          loaded.components.length === 0,
          'error.scenarioInitialRead',
        )
      } else if (id === 'edit') {
        editedModel = buildEditedModel(editedModel as InterfaceModel)
        assertEditedModel(editedModel)
      } else if (id === 'save') {
        await deps.writeModel(editedModel as InterfaceModel)
      } else if (id === 'verify') {
        const loaded = await deps.readModel(modelId as string)
        assertEditedModel(loaded)
      } else {
        html = await deps.translateModel(modelId as string)
        requireCondition(
          html.includes(SCENARIO_OUTPUT_MARKER),
          'error.scenarioHtmlMarker',
        )
      }
      patchStep(id, 'passed')
    } catch (error) {
      failed = true
      patchStep(id, 'failed', errorText(error))
    }
  }

  patchStep('cleanup', 'running')
  const cleanupErrors: string[] = []
  if (modelId && editedModel) {
    try {
      await deps.deleteModel(editedModel)
    } catch (error) {
      cleanupErrors.push(errorText(error))
    }
  }
  if (deps.originalActiveId && deps.originalActiveId !== modelId) {
    try {
      await deps.restoreActive(deps.originalActiveId)
    } catch (error) {
      cleanupErrors.push(errorText(error))
    }
  }
  if (cleanupErrors.length > 0) {
    failed = true
    patchStep('cleanup', 'failed', cleanupErrors.join('; '))
  } else {
    patchStep('cleanup', 'passed')
  }

  return { ok: !failed, modelId, html, steps }
}
