<template>
  <div class="access-connection-info">
    <dl>
      <div><dt><AIcon type="LinkOutlined" aria-hidden="true" />{{ $t('IotDeviceDetail.accessGuide.accessAddress') }}</dt><dd>
        <div v-for="entry in connection.addresses" :key="entry.address" class="access-connection-info__address">
          <a-typography-paragraph :copyable="{ text: entry.address, tooltip: true }">{{ entry.address }}</a-typography-paragraph>
          <a-badge v-if="entry.health === -1" status="error" :text="$t('Product.access.addressUnavailable')" />
        </div>
        <span v-if="!connection.addresses.length" class="access-connection-info__empty" :class="{ 'is-warning': !!connection.emptyText }"><AIcon v-if="connection.emptyText" type="ExclamationCircleOutlined" aria-hidden="true" />{{ connection.emptyText || $t('IotDeviceDetail.accessGuide.noAddress') }}</span>
      </dd></div>
      <div v-if="connection.protocol"><dt><AIcon type="CodeOutlined" aria-hidden="true" />{{ $t('DeviceAccess.index.594346-6') }}</dt><dd class="access-connection-info__protocol"><span>{{ connection.protocol }}</span><a-button v-if="hasDocument" type="text" size="small" @click="$emit('document')"><AIcon type="FileTextOutlined" />{{ $t('IotDeviceAccess.protocol.tab') }}</a-button></dd></div>
    </dl>
  </div>
</template>
<script setup lang="ts">
export type AccessConnection = { addresses: { address: string; health?: number }[]; protocol?: string; emptyText?: string }
defineProps<{ connection: AccessConnection; hasDocument?: boolean }>()
defineEmits<{ (event: 'document'): void }>()
</script>
<style scoped>
.access-connection-info { min-width: 0; }
.access-connection-info dl { display: grid; gap: var(--space-4); margin: 0; }
.access-connection-info dt { display: flex; align-items: center; gap: var(--space-2); margin-bottom: var(--space-2); color: var(--jet-theme-text-secondary); font-size: var(--fs-12); }
.access-connection-info dd { margin: 0; color: var(--jet-theme-text); font-size: var(--fs-14); }
.access-connection-info__address { display: flex; flex-wrap: wrap; align-items: baseline; gap: var(--space-2); min-width: 0; }
.access-connection-info__address + .access-connection-info__address { margin-top: var(--space-2); }
.access-connection-info__address .ant-typography { margin: 0; min-width: 0; font-weight: 500; overflow-wrap: anywhere; word-break: break-word; }
.access-connection-info__protocol { display: flex; align-items: center; gap: var(--space-2); flex-wrap: wrap; }
.access-connection-info__empty { display: inline-flex; align-items: baseline; gap: var(--space-2); color: var(--jet-theme-text-secondary); }
.access-connection-info__empty :deep(.anticon) { flex: none; }
.access-connection-info__empty.is-warning :deep(.anticon) { color: var(--jet-theme-warning); }
</style>
