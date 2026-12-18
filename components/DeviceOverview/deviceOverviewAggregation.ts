import { objectDataAccess } from '@jetlinks-web-core/object-capability/dataAccess'
import type { RealtimePropertyRow } from '../../views/device/list/components/device-detail/iotDeviceDetail.types'
import { deviceOverviewPropertyMember, isDeviceOverviewTrendProperty } from './deviceOverviewPropertySemantics'

export const deviceOverviewAggregations = ['AVG', 'MIN', 'MAX', 'LAST', 'SUM', 'COUNT', 'FIRST'] as const
export type DeviceOverviewAggregation = typeof deviceOverviewAggregations[number]
export type DeviceOverviewAggregationSelection = Record<string, DeviceOverviewAggregation>

/** The operation enum is a parser allowlist, not a source capability declaration. */
export function deviceOverviewAggregationOptions(row?: RealtimePropertyRow): DeviceOverviewAggregation[] {
  if (!row || !isDeviceOverviewTrendProperty(row)) return []
  if (!row.expands || !Object.hasOwn(row.expands, 'dataAccess')) return ['AVG']
  const access = objectDataAccess(deviceOverviewPropertyMember(row))
  if (!access?.aggregate) return []
  return access.operations.flatMap(operation => {
    const id = operation.id.toUpperCase()
    return deviceOverviewAggregations.filter(value => value === id)
  })
}

export function deviceOverviewAggregation(row: RealtimePropertyRow, selection: DeviceOverviewAggregationSelection = {}) {
  const options = deviceOverviewAggregationOptions(row)
  return options.find(value => value === selection[row.identifier]) ?? options.find(value => value === 'AVG') ?? options[0]
}

/** Aggregate axes use the operation's declared output type, independently of the live reading. */
export function deviceOverviewAggregateProperty(row: RealtimePropertyRow, selection: DeviceOverviewAggregationSelection): RealtimePropertyRow {
  const operation = deviceOverviewAggregation(row, selection)
  const output = objectDataAccess(deviceOverviewPropertyMember(row))?.operations.find(value => value.id.toUpperCase() === operation)?.valueType
  return output ? { ...row, valueType: output, dataType: output.type, unit: typeof output.unit === 'string' ? output.unit : undefined } : row
}
