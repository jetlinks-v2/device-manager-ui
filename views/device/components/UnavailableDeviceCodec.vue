<template>
  <div v-if="codec?.provider" class="codec-preview">
    <a-alert type="warning" :message="$t('Product.codec.providerUnavailable')" show-icon />
    <CodeBlock variant="light" :label="codec.provider">{{ content }}</CodeBlock>
  </div>
  <CloudEmpty v-else :description="$t('Product.codec.noProviders')" />
</template>

<script setup lang="ts">
import { computed } from 'vue'
import CodeBlock from '@jetlinks-web-core/components/CodeBlock/index.vue'

defineOptions({ name: 'UnavailableDeviceCodec' })
const props = defineProps<{ codec: { provider?: string; configuration?: Record<string, unknown> } | null }>()
const content = computed(() => {
  const config = props.codec?.configuration
  return props.codec?.provider === 'jsr223' && typeof config?.script === 'string'
    ? config.script
    : JSON.stringify(config ?? {}, null, 2)
})
</script>

<style scoped lang="less">
.codec-preview {
  overflow: auto;
  > :first-child { margin-bottom: var(--space-3); }
}
</style>
