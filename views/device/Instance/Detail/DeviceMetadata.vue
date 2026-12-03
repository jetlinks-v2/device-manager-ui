<template>
  <a-spin v-if="loading" />
  <a-alert v-else-if="error" type="error" show-icon :message="error">
    <template #action><a-button type="link" size="small" @click="revision++">{{ t('Detail.index.957187-30') }}</a-button></template>
  </a-alert>
  <Metadata v-else v-bind="$attrs" type="device" />
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { detail } from '@device-manager-ui/api/instance'
import { useInstanceStore } from '@device-manager-ui/store/instance'
import Metadata from '../../components/Metadata/index.vue'

defineOptions({ inheritAttrs: false })
const store = useInstanceStore(), { t } = useI18n()
const loading = ref(false), error = ref(''), revision = ref(0)
// 边端也能修改数采子设备的独立属性。进入编辑器时读一次有效模型，不在用户编辑期间刷新草稿。
watch([() => store.current.id, () => !!store.current.parentId && store.current.accessProvider === 'collector-gateway', revision],
  async ([id, fromCollector], _, onCleanup) => {
    let current = true
    onCleanup(() => { current = false })
    error.value = ''; loading.value = fromCollector
    if (!fromCollector) return
    try {
      const response = await detail(id, true)
      if (!current) return
      if (!response.success) throw Error(response.message || t('DeviceInstanceDataCapability.error.loadFailed'))
      const { metadata, productMetadata, independentMetadata } = response.result
      store.setCurrent({ ...store.current, metadata, productMetadata, independentMetadata })
    } catch (cause) {
      if (current) error.value = cause instanceof Error ? cause.message : t('DeviceInstanceDataCapability.error.loadFailed')
    } finally { if (current) loading.value = false }
  }, { immediate: true })
</script>
