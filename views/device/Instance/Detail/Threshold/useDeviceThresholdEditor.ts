import { deleteDeviceThreshold, queryDeviceThresholdList, queryProductThresholdList, updateDeviceThreshold } from '../../../../../api/instance'
import { useDeviceThresholdList, type DeviceThresholdRow } from './useDeviceThresholdList'
import { thresholdPayload, type ThresholdDefinition } from '../../../shared/standard-model/thresholdDefinition'
import { useThresholdEditor } from '../../../shared/standard-model/useThresholdEditor'
import { extractRows } from '../../../../../utils/managementRecords'

/** 设备继承产品规则时允许覆盖，只有设备自己的规则提供删除操作。 */
export function useDeviceThresholdEditor() {
  const list = useDeviceThresholdList(), store = list.instanceStore
  const editor = useThresholdEditor<DeviceThresholdRow>({
    entityId: () => store.current?.id,
    entityKey: () => `${store.current?.id}/${store.current?.productId}`,
    propertyMap: list.propertyMap, tableRef: list.tableRef,
    loadConfiguredIds: async id => {
      const query = { paging: false, sorts: [{ name: 'id', order: 'desc' }] }, productId = store.current.productId
      const responses = await Promise.all([queryDeviceThresholdList(productId, id, query), queryProductThresholdList(productId, query)])
      if (responses.some(response => response.status !== 200)) throw new Error('threshold')
      return responses.flatMap(response => extractRows<ThresholdDefinition>(response.result))
        .map(item => item.property || item.propertyId || item.id).filter((id): id is string => !!id)
    },
    save: (id, form) => updateDeviceThreshold(store.current.productId, id, form.propertyId, thresholdPayload(form)),
    remove: (id, propertyId) => deleteDeviceThreshold(store.current.productId, id, propertyId, undefined),
    canDelete: row => row.source === 'device', savedMessage: 'Detail.index.957187-27',
  })
  return { ...list, ...editor }
}
