<template><Workspace :api="api" :gateway-id="gatewayId" :device="device" /></template>
<script setup lang="ts">
import { wsClient } from '@jetlinks-web/core'
import { EventEmitter, randomString } from '@jetlinks-web/utils'
import { useI18n } from 'vue-i18n'
import Workspace from '@data-collector-ui/views/GatewayMapping/Workspace.vue'
import { type Adapter, type Entry, resultOf, extendDeviceModel } from '@data-collector-ui/views/GatewayMapping/model'
import { pointAccess } from '@data-collector-ui/views/GatewayMapping/pointAccess'
import { useAuthStore, useMenuStore } from '@jetlinks-web-core/store'
import { useRoute } from 'vue-router'
import {getIotDeviceListMenuCode} from '../../../list/hooks/useIotDeviceRouting'
import { saveMetadata, gatewayCatalog, queryGatewayMappings, unbindGatewayProperty, batchGatewayMappings, detail, query } from '@device-manager-ui/api/instance'
const props=defineProps<{gatewayId:string;device?:Entry}>()
const { t } = useI18n()
const auth = useAuthStore(), menu=useMenuStore(), route=useRoute()
const api:Adapter={
  valueSource: 'reported',
  observeValues(device, rows, next, error) {
    // 同设备数据页：历史首值和后续上报共用订阅，不从网关另拉一份现场流。
    const topic = '/dashboard/device/' + device.productId + '/properties/realTime'
    return wsClient.getWebSocket('gateway-mapping:' + randomString(), topic, {
      deviceId: device.id, properties: rows.map(row => row.metadataId), history: 1,
    }).subscribe({ next: ({ payload }) => {
      const property = payload.value
      next(property.property, { parsedData: property.formatValue ?? property.value, timestamp: payload.timestamp })
    }, error })
  },
  get writePermission(){ return [getIotDeviceListMenuCode(route)+':update','device/Instance:update'] },
  points: pointAccess(() => '/edge/device/'+encodeURIComponent(props.gatewayId)+'/_'),
  get addProperties() {
    const code=getIotDeviceListMenuCode(route)
    return auth.hasPermission([code+':update','device/Instance:update']) || (code==='iot-user/device/list' && menu.hasMenu(code)) ? addProperties : undefined
  },
  page:async(kind,body)=>resultOf(await (kind==='device'?query(body):gatewayCatalog(props.gatewayId,kind,body))),
  model:async id=>{const info=resultOf(await detail(id));return JSON.parse(info.metadata || '{}').properties || []},
  bindings:async (deviceId,query)=>resultOf(await queryGatewayMappings(props.gatewayId,deviceId,query)),
  batch:async(rows,apply)=>resultOf(await batchGatewayMappings({gatewayId:props.gatewayId,rows,apply})),
  unbind:async(deviceId,propertyId)=>resultOf(await unbindGatewayProperty(props.gatewayId,deviceId,propertyId)),
}
async function addProperties(id: string, fields: Parameters<NonNullable<Adapter['addProperties']>>[1]) {
  // 保存接口替换独立模型。只读本设备的原始派生定义，不把继承的产品属性复制进来。
  const result = resultOf(await query({pageSize:1,terms:[{column:'id',value:id},{column:'parentId',value:props.gatewayId}],includes:['id','deriveMetadata']}))
  if (!result.data.length) throw Error(t('GatewayBatch.reason.target'))
  const model=extendDeviceModel(result.data[0].deriveMetadata,await api.model(id),fields,t('GatewayBatch.modelChanged'))
  resultOf(await saveMetadata(id,model))
  EventEmitter.emit('MetadataChanged', {type:'device', id})
}
</script>
