export interface MappingProperty { id: string; name?: string; valueType?: { type?: string } }
export interface SavedMapping { metadataId: string; originalId?: string; customMapping?: boolean }
export interface MappingRow { index: number; id: string; name?: string; type?: string; customMapping?: boolean; original?: string }
export interface MappingOption extends MappingProperty { label?: string; value: string }

/** 物模型保持原始字段契约，缺少 properties 按空模型处理。 */
export function mappingProperties(metadata: string | { properties?: MappingProperty[] } | undefined): MappingProperty[] {
  const parsed = typeof metadata === 'string' ? JSON.parse(metadata || '{}') : metadata
  return Array.isArray(parsed?.properties) ? parsed.properties : []
}

/** 有自定义映射时完全保留自定义；首次加载沿用同 ID 的默认映射。 */
export function createMappingRows(properties: MappingProperty[], protocol: MappingProperty[], saved: SavedMapping[]) {
  const custom = saved.filter(item => item.customMapping)
  const rows: MappingRow[] = properties.map((property, index) => {
    const mapped = custom.find(item => item.metadataId === property.id)
    return { index: index + 1, id: property.id, name: property.name, type: property.valueType?.type,
      customMapping: mapped?.customMapping, original: mapped?.originalId ?? (!custom.length && protocol.some(item => item.id === property.id) ? property.id : undefined) }
  })
  return { rows, persistDefaults: custom.length === 0 }
}
