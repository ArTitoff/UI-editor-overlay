import { describe, expect, it } from 'vitest'
import { addComponent, addLink, updateComponentProps } from '../model/modelOps'
import type { InterfaceModel } from '../model/types'
import { modelToScs } from './modelToScs'

function buildActionModel(): InterfaceModel {
  const empty: InterfaceModel = {
    id: 'python_tutor_test',
    title: 'Python tutor',
    components: [],
    links: [],
  }
  const input = addComponent(empty, 'text_area')
  const button = addComponent(input.model, 'button')
  const output = addComponent(button.model, 'text')
  let model = updateComponentProps(output.model, input.componentId, {
    text_value: 'print(2 + 2)',
  })
  model = updateComponentProps(model, button.componentId, {
    text_value: 'Check solution',
    action_id: 'action_check_solution',
  })
  model = updateComponentProps(model, output.componentId, {
    text_value: 'No attempts yet',
  })
  model = addLink(model, 'input_target', button.componentId, input.componentId)
  model = addLink(model, 'output_target', button.componentId, output.componentId)
  return model
}

describe('SCs serialization', () => {
  it('writes interface membership, properties and root components', () => {
    const scs = modelToScs(buildActionModel())

    expect(scs).toContain('python_tutor_test\n<- concept_ui_interface;;')
    expect(scs).toContain('python_tutor_test => nrel_ui_id: [python_tutor_test];;')
    expect(scs).toContain('python_tutor_test_name')
    expect(scs).toContain('=> nrel_ui_value: [Python tutor];')
    expect(scs.match(/=> nrel_ui_has_component:/g)).toHaveLength(3)
    expect(scs.match(/python_tutor_test => nrel_ui_contains:/g)).toHaveLength(3)
  })

  it('preserves input and output action links', () => {
    const model = buildActionModel()
    const button = model.components.find((component) => component.typeId === 'button')
    const input = model.components.find((component) => component.typeId === 'text_area')
    const output = model.components.find((component) => component.typeId === 'text')

    const scs = modelToScs(model)

    expect(scs).toContain(`${button?.id} => nrel_ui_input_target: ${input?.id};;`)
    expect(scs).toContain(`${button?.id} => nrel_ui_output_target: ${output?.id};;`)
    expect(scs).toContain('=> nrel_ui_value: [action_check_solution];')
  })

  it('serializes containment and omits automatic root containment for a child', () => {
    const empty: InterfaceModel = {
      id: 'ui_tree',
      title: 'Tree',
      components: [],
      links: [],
    }
    const parent = addComponent(empty, 'window')
    const child = addComponent(parent.model, 'text')
    const model = addLink(child.model, 'contains', parent.componentId, child.componentId)

    const scs = modelToScs(model)

    expect(scs).toContain(`${parent.componentId} => nrel_ui_contains: ${child.componentId};;`)
    expect(scs).toContain(`ui_tree => nrel_ui_contains: ${parent.componentId};;`)
    expect(scs).not.toContain(`ui_tree => nrel_ui_contains: ${child.componentId};;`)
  })

  it('does not emit action_id for components that cannot initiate actions', () => {
    const empty: InterfaceModel = {
      id: 'ui_action_property',
      title: 'Action property',
      components: [],
      links: [],
    }
    const text = addComponent(empty, 'text')
    const model = updateComponentProps(text.model, text.componentId, {
      action_id: 'action_must_not_be_emitted',
    })

    const scs = modelToScs(model)

    expect(scs).not.toContain('concept_ui_action_id')
    expect(scs).not.toContain('action_must_not_be_emitted')
  })

  it('escapes square brackets and backslashes in link content', () => {
    const empty: InterfaceModel = {
      id: 'ui_escaping',
      title: 'Values [draft]',
      components: [],
      links: [],
    }
    const text = addComponent(empty, 'text')
    const model = updateComponentProps(text.model, text.componentId, {
      text_value: String.raw`a[b]\c`,
    })

    const scs = modelToScs(model)

    expect(scs).toContain(String.raw`=> nrel_ui_value: [Values \[draft\]];`)
    expect(scs).toContain(String.raw`=> nrel_ui_value: [a\[b\]\\c];`)
  })

  it('sanitizes system identifiers while preserving their original values', () => {
    const empty: InterfaceModel = {
      id: '123-ui test',
      title: 'Identifiers',
      components: [],
      links: [],
    }
    const text = addComponent(empty, 'text')

    const scs = modelToScs(text.model)

    expect(scs).toContain('n_123_ui_test\n<- concept_ui_interface;;')
    expect(scs).toContain('n_123_ui_test => nrel_ui_id: [123-ui test];;')
  })
})
