import { deleteProductThreshold, queryProductThresholdPage, updateProductThreshold } from '../../../../../api/instance'
import { useProductThresholdList } from './useProductThresholdList'
import { thresholdPayload, type ThresholdDefinition, type ThresholdRow } from './productThreshold'
import { useThresholdEditor } from '../../../shared/standard-model/useThresholdEditor'

/** 产品阈值可删除自身规则，产品范围与分页契约保持不变。 */
export function useProductThresholdEditor() {
  const list = useProductThresholdList()
  const editor = useThresholdEditor<ThresholdRow>({
    entityId: () => list.productStore.current?.id,
    entityKey: () => list.productStore.current?.id,
    propertyMap: list.propertyMap, tableRef: list.tableRef,
    loadConfiguredIds: async id => {
      const response = await queryProductThresholdPage(id, { paging: false, pageSize: 2000, sorts: [{ name: 'id', order: 'desc' }] })
      if (response.status !== 200) throw new Error('threshold')
      return (response.result?.data || []).map((item: ThresholdDefinition) => item.property || item.propertyId || item.id).filter((id: string | undefined): id is string => !!id)
    },
    save: (id, form) => updateProductThreshold(id, form.propertyId, thresholdPayload(form)),
    remove: (id, propertyId) => deleteProductThreshold(id, propertyId, undefined),
    canDelete: () => true, savedMessage: 'Detail.index.478940-12',
  })
  return { ...list, ...editor }
}
