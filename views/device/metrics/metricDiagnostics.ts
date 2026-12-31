import type { MetricCardResult, MetricContext } from '@rule-engine-manager-ui/metric'
import type { DiagnosticSnapshot } from '../Instance/Detail/DeviceDocument/deviceDiagnostics'

export function metricDiagnosticSnapshot(
  owner: MetricContext, result: MetricCardResult, fallbackTitle: string, productId?: string,
): DiagnosticSnapshot | undefined {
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
