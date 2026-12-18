import dayjs from 'dayjs'
import type { MetadataValueType } from '@jetlinks-web-core/components/Metadata/types'
export const emptyEventValue = (value: unknown) => value === undefined || value === null || value === ''
export const eventObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)
export const sameEventValue = (left: unknown, right: unknown) => String(left) === String(right)
/** 值展示保持 0/false，复杂值只序列化，不向原事件记录写入临时字段。 */
export function eventJson(value: unknown): string { try { return typeof value === 'string' ? value : JSON.stringify(value) ?? String(value) } catch { return String(value) } }
export const eventText = (value: unknown) => value !== null && typeof value === 'object' ? eventJson(value) : String(value)
export function eventDate(value: unknown): string {
  if (value instanceof Date) return dayjs(value).format('YYYY-MM-DD HH:mm:ss')
  if (typeof value === 'number' || /^\d+$/.test(String(value))) return dayjs(Number(value)).format('YYYY-MM-DD HH:mm:ss')
  const date = typeof value === 'string' ? dayjs(value) : undefined
  return date?.isValid() ? date.format('YYYY-MM-DD HH:mm:ss') : String(value)
}
export function eventGeoPoint(value: unknown): string {
  if (Array.isArray(value)) return value.join(', ')
  if (eventObject(value)) return [value.lon, value.lat].filter(item => item !== undefined).join(', ')
  return eventText(value)
}
export function eventBoolean(value: unknown, type: MetadataValueType = {}): string {
  if (sameEventValue(value, type.trueValue)) return type.trueText || String(value)
  if (sameEventValue(value, type.falseValue)) return type.falseText || String(value)
  return eventText(value)
}
export function eventEnum(value: unknown, type: MetadataValueType = {}): string {
  return type.elements?.find(item => sameEventValue(item.value, value))?.text || eventText(value)
}
const fileExtensions: Record<string, string> = { img: 'png', video: 'mp4', pdf: 'pdf', txt: 'txt', doc: 'doc', docx: 'docx', xls: 'xls', xlsx: 'xlsx', ppt: 'ppt', pptx: 'pptx' }
export const eventFileExtension = (category: string) => fileExtensions[category] || 'dat'
const mimeTypes: Record<string, string> = { img: 'image/png', video: 'video/mp4', pdf: 'application/pdf', txt: 'text/plain' }
export const eventMimeType = (category: string) => mimeTypes[category] || 'application/octet-stream'
/** base64 解码只生成本地 Blob，URL 生命周期交给预览会话管理。 */
export function eventBase64Blob(source: string, mime: string): Blob {
  const clean = source.replace(/^data:([a-zA-Z]+\/[a-zA-Z0-9-.+]+);base64,/, ''), bytes = window.atob(clean), array = new Uint8Array(bytes.length)
  for (let index = 0; index < bytes.length; index++) array[index] = bytes.charCodeAt(index)
  return new Blob([array], { type: mime })
}
