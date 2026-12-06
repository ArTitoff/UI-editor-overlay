import { describe, expect, it, vi } from 'vitest'
import {
  ScAddr,
  ScClient,
  ScTemplateResult,
} from 'ts-sc-client'
import { setActiveInterface } from './activeInterface'

const CURRENT_INTERFACE_SET = 'concept_current_ostis_ui_model'

function membership(arc: ScAddr, interfaceNode: ScAddr): ScTemplateResult {
  return new ScTemplateResult(
    { _membership: 0, _active_interface: 1 },
    [arc, interfaceNode],
  )
}

function createClient(
  nodes: Record<string, ScAddr>,
  rows: ScTemplateResult[] = [],
) {
  const client = {
    resolveKeynodes: vi.fn(async (params: ReadonlyArray<{ id: string }>) =>
      Object.fromEntries(
        params.map(({ id }) => [id, nodes[id] ?? new ScAddr()]),
      ),
    ),
    searchByTemplate: vi.fn(async () => rows),
    eraseElements: vi.fn(async (_addrs: ScAddr[]) => true),
    generateElements: vi.fn(async () => []),
  }
  return {
    client: client as unknown as ScClient,
    spies: client,
  }
}

describe('setActiveInterface', () => {
  it('removes stale memberships and marks only the selected interface active', async () => {
    const currentSet = new ScAddr(1)
    const oldInterface = new ScAddr(2)
    const selectedInterface = new ScAddr(3)
    const oldArc = new ScAddr(10)
    const { client, spies } = createClient(
      {
        [CURRENT_INTERFACE_SET]: currentSet,
        python_tutor: selectedInterface,
      },
      [membership(oldArc, oldInterface)],
    )

    await setActiveInterface('python_tutor', client)

    expect(spies.eraseElements).toHaveBeenCalledOnce()
    expect(spies.eraseElements.mock.calls[0][0].map((addr) => addr.value)).toEqual([
      oldArc.value,
    ])
    expect(spies.generateElements).toHaveBeenCalledOnce()
  })

  it('does not rewrite an already active interface', async () => {
    const currentSet = new ScAddr(1)
    const selectedInterface = new ScAddr(3)
    const { client, spies } = createClient(
      {
        [CURRENT_INTERFACE_SET]: currentSet,
        python_tutor: selectedInterface,
      },
      [membership(new ScAddr(11), selectedInterface)],
    )

    await setActiveInterface('python_tutor', client)

    expect(spies.eraseElements).not.toHaveBeenCalled()
    expect(spies.generateElements).not.toHaveBeenCalled()
  })

  it('keeps editing usable when the optional current-interface keynode is absent', async () => {
    const { client, spies } = createClient({})

    await expect(setActiveInterface('python_tutor', client)).resolves.toBeUndefined()

    expect(spies.searchByTemplate).not.toHaveBeenCalled()
    expect(spies.generateElements).not.toHaveBeenCalled()
  })

  it('fails explicitly when the saved interface cannot be resolved', async () => {
    const { client } = createClient({
      [CURRENT_INTERFACE_SET]: new ScAddr(1),
    })

    await expect(setActiveInterface('missing_model', client)).rejects.toThrow(
      'error.ifaceMissingAfterSave',
    )
  })
})
