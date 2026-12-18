import type { VNodeChild } from 'vue'
import type { ColumnsType } from './utils'
import type { MetadataItem } from '@jetlinks-web-core/components/Metadata/types'
export type LegacyTableColumn = Omit<ColumnsType[number], 'dataIndex'> & { dataIndex: string; left?: number; minWidth?: number }
export interface LegacyTableProps {
  dataSource: MetadataItem[]
  columns: LegacyTableColumn[]
  rowKey: string
  height: number
  cellHeight: number
  openGroup: boolean
  readonly: boolean
  target: string
  validateRowKey: boolean
  serial: boolean | { width?: number; title?: string; customRender?: (data: { index: number; record: MetadataItem }) => VNodeChild }
}
export interface LegacyTableBody { scrollTo(index: number): void; updateSelectedKeys(keys: Array<string | number>): void }
export interface LegacyTableField { names: Array<string | number>; eventKey: string; showErrorTip(message: string): void }
