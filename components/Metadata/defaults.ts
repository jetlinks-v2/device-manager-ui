import type { MetadataItem } from '../../views/device/Product/typings'

export function getMetadataItemByType(type: string): MetadataItem {
  const item: MetadataItem = { id: undefined, name: undefined, expands: {} }
  if (type === 'properties') {
    item.expands = { source: 'device', group: undefined, type: ['report'] }
    item.valueType = { type: undefined, expands: {} }
  } else if (type === 'functions') {
    item.async = false
    item.inputs = []
    item.output = { type: undefined }
  } else if (type === 'events') {
    item.async = false
    item.valueType = { type: 'object', properties: [] }
    item.expands = { level: 'ordinary', group: undefined }
  } else if (type === 'tags') {
    item.valueType = { type: undefined }
    item.expands = { type: undefined, group: undefined }
  }
  return item
}
