import { describe, expect, it } from 'vitest'
import {
  addComponent,
  addLink,
  duplicateModel,
  removeComponent,
  removeLink,
  updateComponentProps,
} from './modelOps'
import type { InterfaceModel, UiLink } from './types'

function modelWithComponents(
  types: Parameters<typeof addComponent>[1][],
): { model: InterfaceModel; ids: string[] } {
  let model = createModel()
  const ids: string[] = []
  for (const typeId of types) {
    const result = addComponent(model, typeId)
    model = result.model
    ids.push(result.componentId)
  }
  return { model, ids }
}

function createModel(): InterfaceModel {
  return {
    id: 'ui_editor_test',
    title: 'Editor test',
    components: [],
    links: [],
  }
}

function semanticLinks(model: InterfaceModel): Omit<UiLink, 'id'>[] {
  return model.links.map(({ kind, sourceId, targetId }) => ({
    kind,
    sourceId,
    targetId,
  }))
}

describe('model operations', () => {
  it('adds a component without mutating the previous model', () => {
    const original = createModel()

    const { model, componentId } = addComponent(original, 'button')

    expect(original.components).toHaveLength(0)
    expect(model.components).toHaveLength(1)
    expect(model.components[0]).toMatchObject({
      id: componentId,
      typeId: 'button',
      props: {
        x: 24,
        y: 24,
        order: 1,
        visible: true,
        enabled: true,
      },
    })
  })

  it('updates only the requested properties of the requested component', () => {
    const { model: withComponents, ids } = modelWithComponents(['text', 'text'])
    const original = structuredClone(withComponents)

    const result = updateComponentProps(withComponents, ids[1], {
      text_value: 'Updated condition',
      x: 120,
      visible: false,
    })

    expect(result.components[0]).toEqual(original.components[0])
    expect(result.components[1].props).toMatchObject({
      text_value: 'Updated condition',
      x: 120,
      visible: false,
    })
    expect(result.components[1].props.width).toBe(original.components[1].props.width)
    expect(withComponents).toEqual(original)
  })

  it('returns the same model when editing a missing component', () => {
    const { model } = modelWithComponents(['text'])

    expect(updateComponentProps(model, 'missing', { x: 100 })).toBe(model)
  })

  it('removes a component together with all incoming and outgoing links', () => {
    const { model: withComponents, ids } = modelWithComponents([
      'window',
      'text_area',
      'button',
      'text',
    ])
    const [windowId, inputId, buttonId, outputId] = ids
    let model = addLink(withComponents, 'contains', windowId, inputId)
    model = addLink(model, 'input_target', buttonId, inputId)
    model = addLink(model, 'output_target', buttonId, outputId)

    const result = removeComponent(model, inputId)

    expect(result.components.map((component) => component.id)).not.toContain(inputId)
    expect(result.links).toHaveLength(1)
    expect(result.links[0]).toMatchObject({
      kind: 'output_target',
      sourceId: buttonId,
      targetId: outputId,
    })
  })

  it('prevents self-links, missing endpoints and duplicates', () => {
    const { model: withComponents, ids } = modelWithComponents(['button', 'text_area'])
    const [buttonId, inputId] = ids

    expect(addLink(withComponents, 'contains', buttonId, buttonId)).toBe(withComponents)
    expect(addLink(withComponents, 'input_target', buttonId, 'missing')).toBe(withComponents)

    const linked = addLink(withComponents, 'input_target', buttonId, inputId)
    expect(linked.links).toHaveLength(1)
    expect(addLink(linked, 'input_target', buttonId, inputId)).toBe(linked)
  })

  it('enforces action source and input/output target types', () => {
    const { model: withComponents, ids } = modelWithComponents([
      'text',
      'button',
      'text_area',
      'text_field',
      'spacer',
    ])
    const [textId, buttonId, textAreaId, textFieldId, spacerId] = ids

    expect(addLink(withComponents, 'input_target', textId, textAreaId)).toBe(withComponents)
    expect(addLink(withComponents, 'input_target', buttonId, textId)).toBe(withComponents)
    expect(addLink(withComponents, 'output_target', buttonId, spacerId)).toBe(withComponents)
    expect(addLink(withComponents, 'output_target', buttonId, textFieldId)).not.toBe(withComponents)
  })

  it('keeps containment acyclic', () => {
    const { model: withComponents, ids } = modelWithComponents(['window', 'window', 'window'])
    const [firstId, secondId, thirdId] = ids
    let model = addLink(withComponents, 'contains', firstId, secondId)
    model = addLink(model, 'contains', secondId, thirdId)

    const result = addLink(model, 'contains', thirdId, firstId)

    expect(result).toBe(model)
    expect(result.links).toHaveLength(2)
  })

  it('replaces the previous parent when a containment target moves', () => {
    const { model: withComponents, ids } = modelWithComponents(['window', 'window', 'text'])
    const [firstParentId, secondParentId, childId] = ids
    let model = addLink(withComponents, 'contains', firstParentId, childId)

    model = addLink(model, 'contains', secondParentId, childId)

    expect(semanticLinks(model)).toEqual([
      { kind: 'contains', sourceId: secondParentId, targetId: childId },
    ])
  })

  it('removes only the selected link', () => {
    const { model: withComponents, ids } = modelWithComponents([
      'button',
      'text_area',
      'text',
    ])
    const [buttonId, inputId, outputId] = ids
    let model = addLink(withComponents, 'input_target', buttonId, inputId)
    model = addLink(model, 'output_target', buttonId, outputId)
    const inputLinkId = model.links.find((link) => link.kind === 'input_target')?.id

    const result = removeLink(model, inputLinkId ?? 'missing')

    expect(semanticLinks(result)).toEqual([
      { kind: 'output_target', sourceId: buttonId, targetId: outputId },
    ])
  })

  it('duplicates components and links with fresh identifiers', () => {
    const { model: withComponents, ids } = modelWithComponents([
      'button',
      'text_area',
      'text',
    ])
    const [buttonId, inputId, outputId] = ids
    let source = addLink(withComponents, 'input_target', buttonId, inputId)
    source = addLink(source, 'output_target', buttonId, outputId)

    const copy = duplicateModel(source, 'Copy', [source.id])

    expect(copy.id).not.toBe(source.id)
    expect(copy.components).toHaveLength(source.components.length)
    expect(copy.links).toHaveLength(2)
    expect(copy.components.map((component) => component.id)).not.toEqual(ids)
    for (const link of copy.links) {
      expect(copy.components.some((component) => component.id === link.sourceId)).toBe(true)
      expect(copy.components.some((component) => component.id === link.targetId)).toBe(true)
    }
  })
})
