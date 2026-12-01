<template><Workspace :api="api" :gateway-id="gatewayId" :device-id="deviceId" /></template>
<script setup lang="ts">
import Workspace from '@data-collector-ui/views/GatewayMapping/Workspace.vue'
import { type Adapter, resultOf } from '@data-collector-ui/views/GatewayMapping/model'
import { gatewayCatalog, queryGatewayMappings, unbindGatewayProperty, batchGatewayMappings, detail, query } from '@device-manager-ui/api/instance'
const props=defineProps<{gatewayId:string;deviceId?:string}>()
const api:Adapter={
  page:async(kind,body)=>resultOf(await (kind==='device'?query(body):gatewayCatalog(props.gatewayId,kind,body))),
  model:async id=>{const info=resultOf(await detail(id));return JSON.parse(info.metadata || '{}').properties || []},
  bindings:async (deviceId,query)=>resultOf(await queryGatewayMappings(props.gatewayId,deviceId,query)),
  batch:async(rows,apply)=>resultOf(await batchGatewayMappings({gatewayId:props.gatewayId,rows,apply})),
  unbind:async(deviceId,propertyId)=>resultOf(await unbindGatewayProperty(props.gatewayId,deviceId,propertyId)),
}
</script>
