import type { Ref } from 'vue'
import type { ColumnType } from 'ant-design-vue/es/table'
import type { DeviceInstance, ActionsType } from '../typings'
import type { BatchActionsType } from '@jetlinks-web-core/components/BatchDropdown/types'
import type { DeviceQueryParams } from '../../../../api/device'
export type LegacyDeviceColumn = ColumnType & { hideInTable?: boolean; scopedSlots?: boolean; valueType?: string; search?: Record<string, unknown> }
export interface LegacyDeviceTable { reload(): void }
export interface LegacyDeviceContext {
  table: Ref<LegacyDeviceTable | undefined>
  selected: Ref<string[]>
  params: Ref<DeviceQueryParams>
  editing: { visible: Ref<boolean>; current: Ref<Partial<DeviceInstance>> }
  handleView: (id: string) => void
}
export interface LegacyDeviceExtensions { getActions?: (record: DeviceInstance) => ActionsType[]; batchActions?: BatchActionsType[] }
