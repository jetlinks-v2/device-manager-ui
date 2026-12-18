import { objectMemberContentGroup, type ObjectContentGroupKind } from '@jetlinks-web-core/object-capability/content'
import { numericValueTypes } from '@jetlinks-web-core/object-capability/valueDisplay'
import type { ObjectMember, ObjectPropertyMetadata } from '@jetlinks-web-core/object-capability/types'
import type { RealtimePropertyRow } from '../../views/device/list/components/device-detail/iotDeviceDetail.types'

function semanticTypes(value: unknown): string[] | undefined {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : undefined
}

export function deviceOverviewPropertyMetadata(row: RealtimePropertyRow): ObjectPropertyMetadata {
  const valueType = row.valueType || {}
  return {
    id: row.identifier,
    name: row.name,
    description: row.description,
    expands: row.expands,
    valueType: {
      ...valueType,
      type: typeof valueType.type === 'string' ? valueType.type : row.dataType || 'string',
      unit: valueType.unit ?? row.unit,
    },
  }
}

export function deviceOverviewPropertyMember(row: RealtimePropertyRow): ObjectMember {
  return {
    ref: { type: 'device', providerId: 'device-data', kind: 'property', id: row.identifier },
    name: row.name,
    sourceName: 'device-data',
    sourceSemanticTypes: semanticTypes(row.sourceSemanticTypes),
    description: row.description,
    metadata: deviceOverviewPropertyMetadata(row),
  }
}

export function deviceOverviewPropertyContentGroup(row: RealtimePropertyRow): ObjectContentGroupKind {
  return objectMemberContentGroup(deviceOverviewPropertyMember(row))
}

/** Trend queries require a scalar reading and never infer status, references, or result roles from labels or units. */
export function isDeviceOverviewTrendProperty(row?: RealtimePropertyRow): boolean {
  if (!row) return false
  const metadata = deviceOverviewPropertyMetadata(row)
  if (!numericValueTypes.includes(metadata.valueType.type)) return false
  const group = deviceOverviewPropertyContentGroup(row)
  if (group === 'observations') return true
  if (group !== 'data') return false
  const declaredSemanticTypes = [
    ...(semanticTypes(metadata.expands?.semanticTypes) || []),
    ...(semanticTypes(metadata.valueType.expands?.semanticTypes) || []),
    ...(semanticTypes(row.sourceSemanticTypes) || []),
  ]
  // Only undeclared scalar properties retain the legacy AVG history path; declared semantics belong to core renderers.
  return !declaredSemanticTypes.length && !metadata.expands?.semanticRole
}

export function deviceOverviewTrendSignature(row: RealtimePropertyRow): string {
  const metadata = deviceOverviewPropertyMetadata(row)
  return JSON.stringify([row.identifier, metadata.valueType.type, metadata.expands?.semanticRole,
    metadata.expands?.semanticTypes, metadata.valueType.expands?.semanticTypes, metadata.expands?.reference, metadata.expands?.dataAccess, row.sourceSemanticTypes])
}
