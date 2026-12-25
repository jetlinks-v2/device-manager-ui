<template>
  <j-page-container :pageHeaderRender="false">
    <div class="iot-device-detail-page">
      <Suspense>
        <IotDeviceDetailView :key="String(route.params.deviceId || route.params.id)" />
        <template #fallback>
          <DetailWorkspaceSkeleton body-preset="dashboard" :tab-count="6" />
        </template>
      </Suspense>
    </div>
  </j-page-container>
</template>

<script setup lang="ts">
import { DetailWorkspaceSkeleton } from '@jetlinks-web-core/components'
import IotDeviceDetailView from '../components/IotDeviceDetailView.vue'
import { useRoute } from 'vue-router'

defineOptions({ name: 'IotDeviceDetailPage' })

// 切换设备时重建各内容宿主，旧请求与旧设备页签不带入新设备。
const route = useRoute()
</script>

<style scoped lang="less">
.iot-device-detail-page {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 0;
}
</style>
