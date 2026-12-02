import type { MetadataItem, MetadataType } from '../../views/device/Product/typings'
import type { RuleItem } from 'async-validator'

export type ThingModelItem = MetadataItem
export const MODEL_TYPE_DRAFTS = Symbol('thing-model-type-drafts')
export type ThingModelFocus = 'name' | 'id' | 'type' | 'source' | 'details' | 'output' | 'add-input' | `input:${number}`
export interface ThingModelEditingState { active: boolean; focus: ThingModelFocus; request: number }

export interface ThingModelContext {
  target: 'product' | 'device'
  kind: MetadataType
  scope: string
  readonly: boolean
  canAdd: boolean
  canEditExisting: boolean
  immutableIds: string[]
  sourceOptions?: {value:string;label:string}[]
  unitOptions?: {value:string;label:string;symbol?:string}[]
}

export interface ThingModelColumn {
  dataIndex: string
  title?: string
  form?: { field?: string | string[]; rules?: RuleItem[]; required?: boolean }
}

export interface ThingModelGroup {
  id: string
  name: string
  messages: Record<string, Record<string, string>>
  implicit: boolean
  inherited: boolean
  items: ThingModelItem[]
}

export interface ThingModelValidationIssue {
  focus?:ThingModelFocus
  index: number
  field: string
  message: string
}
