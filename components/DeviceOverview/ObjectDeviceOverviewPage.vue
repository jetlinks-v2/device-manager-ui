<template>
  <section class="object-device-overview">
    <DeviceOverview :device-id="object.id" :active="active" :preview="preview" :refresh-key="refreshKey" />
  </section>
</template>

<script setup lang="ts">
import type { ObjectPageProps } from '@jetlinks-web-core/types/object-page'
import DeviceOverview from './DeviceOverview.vue'

defineProps<ObjectPageProps>()
</script>

<style scoped>
.object-device-overview { box-sizing: border-box; padding: var(--space-4); }
@media (max-width: 640px) { .object-device-overview { padding: var(--space-3); } }
</style>
