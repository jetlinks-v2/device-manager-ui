<script setup lang="ts">
import { createReusableTemplate } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import ObjectMemberValue from '@jetlinks-web-core/components/ObjectOverview/ObjectMemberValue.vue'
import type { LatestPageValue } from '@device-manager-ui/api/deviceLatestData'

defineProps<{ values: LatestPageValue[] }>()
const { t } = useI18n()
const [DefineReading, Reading] = createReusableTemplate<{ reading: LatestPageValue }>()
</script>

<template>
  <DefineReading v-slot="{ reading }">
    <div class="device-latest-values__reading">
      <span class="device-latest-values__name" :title="reading.origin">{{ reading.name }}</span>
      <a-tag v-if="reading.state === 'invalid'" color="warning">{{ t('LatestValue.invalid') }}</a-tag>
      <span v-else-if="reading.value == null">{{ t('LatestValue.nullValue') }}</span>
      <ObjectMemberValue v-else :value="reading.value" :metadata="{ id: reading.source.metadataId, name: reading.name, valueType: reading.valueType }" compact />
    </div>
  </DefineReading>
  <div class="device-latest-values">
    <span v-if="!values.length" class="device-latest-values__empty">{{ t('LatestValue.noReading') }}</span>
    <Reading v-for="reading in values.slice(0, 2)" :key="`${reading.column}/${reading.entryId}/${reading.namespace}/${reading.targetId}`" :reading="reading" />
    <a-popover v-if="values.length > 2" trigger="click">
      <template #content><div class="device-latest-values__all"><Reading v-for="reading in values" :key="`${reading.column}/${reading.entryId}/${reading.namespace}/${reading.targetId}`" :reading="reading" /></div></template>
      <a-button type="link" size="small">{{ t('LatestValue.showAll', { count: values.length }) }}</a-button>
    </a-popover>
  </div>
</template>

<style scoped>
.device-latest-values { display:grid; gap:4px; min-width:0; }
.device-latest-values__reading { display:flex; align-items:baseline; justify-content:space-between; gap:12px; min-width:0; }
.device-latest-values__name { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; color:var(--color-jet-text-secondary); font-size:12px; }
.device-latest-values__empty { color:var(--color-jet-text-secondary); font-size:12px; }
.device-latest-values__all { display:grid; gap:8px; min-width:240px; max-width:min(420px,80vw); max-height:240px; overflow:auto; }
</style>
