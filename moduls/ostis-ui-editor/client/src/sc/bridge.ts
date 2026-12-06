import type { ScClient } from 'ts-sc-client'
import type { InterfaceModel } from '../model/types'
import { deactivateInterface, setActiveInterface } from './activeInterface'
import { connectSc } from './connection'
import {
  deleteModelFromSc as eraseModelConstruction,
  eraseInterfaceById,
} from './deleteModel'
import {
  listInterfaces,
  modelFromSc,
  type ScInterfaceRef,
} from './modelFromSc'
import { modelToScs } from './modelToScs'

export type { ScInterfaceRef }

export { connectSc }

export async function writeModelToSc(
  model: InterfaceModel,
  client?: ScClient,
): Promise<void> {
  const sc = client ?? (await connectSc())

  // No active interface means no automatic translation while the old
  // components are being replaced. Reactivate only after the complete SCs
  // construction has been written, so observers never see a partial model.
  await deactivateInterface(model.id, sc)
  await eraseInterfaceById(sc, model.id, { preserveInterface: true })
  const scs = modelToScs(model)
  const ok = await sc.generateElementsBySCs([scs])
  if (!ok[0]) {
    throw new Error('error.writeFailed')
  }
  await setActiveInterface(model.id, sc)
}

export async function readModelFromSc(
  modelId: string,
  client?: ScClient,
): Promise<InterfaceModel> {
  const sc = client ?? (await connectSc())
  return modelFromSc(sc, modelId)
}

export async function listInterfacesFromSc(
  client?: ScClient,
): Promise<ScInterfaceRef[]> {
  const sc = client ?? (await connectSc())
  return listInterfaces(sc)
}

export async function deleteModelFromSc(
  model: InterfaceModel,
  client?: ScClient,
): Promise<void> {
  const sc = client ?? (await connectSc())
  await eraseModelConstruction(model, sc)
}

export { modelToScs }
