import { useProductStore } from '../../../../../store/product'
import { isProjectRuntime } from '@jetlinks-web-core/utils/project-runtime'
import { isPrivateDeployment } from '@jetlinks-web-core/utils/deployment'
import { useMetadataMapping } from '../../../shared/standard-model/useMetadataMapping'

/** 产品接入协议与项目只读边界由产品域提供，默认保存保留未映射属性。 */
export function useProductMetadataMap() {
  const store = useProductStore()
  return useMetadataMapping({
    target: 'product',
    entity: () => ({ id: store.current.id, metadata: store.current.metadata, protocol: store.current.messageProtocol, transport: store.current.transportProtocol }),
    readonly: () => isProjectRuntime() && !isPrivateDeployment(),
    labels: { index: 'MetadataMap.index.130045-25', name: 'MetadataMap.index.130045-26', original: 'MetadataMap.index.130045-1', saved: 'MetadataMap.index.130045-27' },
    defaultMappings: rows => rows.map(item => ({ metadataType: 'property', metadataId: item.id, originalId: item.original || null })),
  })
}
