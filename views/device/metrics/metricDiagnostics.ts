import type { MetricCardResult, MetricContext } from '@rule-engine-manager-ui/metric'
import type { DiagnosticSnapshot } from '../Instance/Detail/DeviceDocument/deviceDiagnostics'

export function metricDiagnosticSnapshot(
  owner: MetricContext, result: MetricCardResult, fallbackTitle: string, productId?: string,
): DiagnosticSnapshot | undefined {
  const primary = metricOutputSnapshot(owner, result, fallbackTitle, productId)
  if (!primary) return

  const used = new Set([result.reference.outputId])
  const relatedOutputs: NonNullable<DiagnosticSnapshot['relatedOutputs']> = []
  for (const output of result.relatedOutputs || []) {
    const id = output.reference.outputId
    if (!id || used.has(id) || output.reference.configId !== result.reference.configId || !output.outputName) continue
    const snapshot = metricOutputSnapshot(owner, output, fallbackTitle, productId)
    if (!snapshot) continue
    used.add(id)
    relatedOutputs.push({ id, label: output.outputName, snapshot })
    if (relatedOutputs.length === 3) break
  }
  return { ...primary, relatedOutputs }
}

function metricOutputSnapshot(
  owner: MetricContext, result: Omit<MetricCardResult, 'relatedOutputs'>, fallbackTitle: string, productId?: string,
): Omit<DiagnosticSnapshot, 'relatedOutputs'> | undefined {
  const { reference, sample } = result
  // A linked result can belong to a different device or a product aggregate.
  if (owner.ownerType !== 'device' || !owner.ownerId || reference.targetType !== 'device' || reference.targetId !== owner.ownerId
    || (sample?.thingType && sample.thingType !== 'device') || (sample?.thingId && sample.thingId !== owner.ownerId)) return

  const title = [...new Set([result.name, result.outputName].filter(Boolean))].join(' · ') || fallbackTitle
  return {
    kind: 'metric', deviceId: owner.ownerId, deviceName: owner.label, productId, title,
    typeHint: reference.outputId, time: result.time, value: result.value,
  }
}
