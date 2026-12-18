import { useInstanceStore } from '../../../../../store/instance'
import { useMetadataMapping } from '../../../shared/standard-model/useMetadataMapping'

/** 设备协议字段与产品不同，默认映射仅保存已有原始属性的条目。 */
export function useDeviceMetadataMap() {
  const store = useInstanceStore()
  return useMetadataMapping({
    target: 'device',
    entity: () => ({ id: store.current.id, metadata: store.current.metadata, protocol: store.current.protocol, transport: store.current.transport }),
    labels: { index: 'MetadataMap.index.431828-21', name: 'MetadataMap.index.431828-22', original: 'MetadataMap.index.431828-1', saved: 'MetadataMap.index.431828-23' },
    defaultMappings: rows => rows.filter(item => item.original).map(item => ({ metadataType: 'property', metadataId: item.id, originalId: item.original || null })),
  })
}
