<template>
  <aside class="product-access-help" :aria-label="content.title">
    <header class="product-access-help__header">
      <strong><AIcon type="InfoCircleOutlined" aria-hidden="true" />{{ content.title }}</strong>
      <a-button type="text" size="small" :aria-label="$t('Product.access.closeHelp')" @click="$emit('close')"><AIcon type="CloseOutlined" /></a-button>
    </header>
    <div class="product-access-help__body">
      <section v-for="section in content.sections" :key="section.key" :class="{ 'is-warning': section.key === 'migration' }"><h4><AIcon :type="section.icon" aria-hidden="true" />{{ section.title }}</h4><p>{{ section.text }}</p></section>
    </div>
    <footer class="product-access-help__footer">
      <a-button v-if="hasDocument" type="text" size="small" @click="$emit('document')"><AIcon type="FileTextOutlined" />{{ $t('IotDeviceAccess.protocol.tab') }}</a-button>
      <p v-else>{{ $t('Product.access.noProtocolDocument') }}</p>
    </footer>
  </aside>
</template>
<script setup lang="ts">
defineProps<{ content: { title: string; sections: { key: string; icon: string; title: string; text: string }[] }; hasDocument: boolean }>()
defineEmits<{ (event: 'close' | 'document'): void }>()
</script>
<style scoped>
.product-access-help { display: flex; flex-direction: column; min-width: 0; min-height: 100%; color: var(--jet-theme-text); background: var(--jet-theme-bg-container); }
.product-access-help__header { display: flex; align-items: center; justify-content: space-between; gap: var(--space-2); padding: var(--space-3) var(--space-4); border-bottom: 1px solid var(--line); }
.product-access-help__header strong { display: inline-flex; align-items: center; gap: var(--space-2); font-size: var(--fs-14); font-weight: 600; }
.product-access-help__header strong :deep(.anticon) { color: var(--jet-theme-primary); }
.product-access-help__body { flex: 1; padding: var(--space-4); }
.product-access-help h4 { display: flex; align-items: center; gap: var(--space-2); margin: 0 0 var(--space-2); font-size: var(--fs-13); font-weight: 600; }
.product-access-help h4 :deep(.anticon) { flex: none; font-size: var(--fs-14); color: var(--jet-theme-text-secondary); }
.product-access-help .is-warning h4 :deep(.anticon) { color: var(--jet-theme-warning); }
.product-access-help section + section { margin-top: var(--space-5); }
.product-access-help p { margin: 0; font-size: var(--fs-13); line-height: 1.8; color: var(--jet-theme-text-secondary); overflow-wrap: anywhere; }
.product-access-help__footer { border-top: 1px solid var(--line); padding: var(--space-3) var(--space-4); }
</style>
