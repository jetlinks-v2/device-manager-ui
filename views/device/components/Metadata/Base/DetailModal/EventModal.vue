<template>
  <a-modal
      open
      :maskClosable="false"
      :title="$t('DetailModal.EventModal.518397-0')"
      width="650px"
      :getContainer="getPopupContainer"
      @cancel="cancel"
      @ok="ok"
  >
    <a-descriptions
        :column="1"
        :labelStyle="{
          width: '72px',
          textAlign: 'right',
          justifyContent: 'end'
        }"
    >
      <a-descriptions-item :label="$t('DetailModal.EventModal.518397-1')">{{ data.id }}</a-descriptions-item>
      <a-descriptions-item :label="$t('DetailModal.EventModal.518397-2')">{{ data.name }}</a-descriptions-item>
      <a-descriptions-item :label="$t('DetailModal.EventModal.518397-3')">{{ EventLevel[data.expands.level] }}</a-descriptions-item>
      <a-descriptions-item :label="$t('DetailModal.EventModal.518397-4')"></a-descriptions-item>
      <a-descriptions-item>
        <JsonView :value="dataTypeTable.dataSource"/>
      </a-descriptions-item>
      <a-descriptions-item v-if="showSetting && data.expands?.storageType" :label="$t('DetailModal.EventModal.518397-5')">{{ settingData[data.expands?.storageType] }}</a-descriptions-item>
      <a-descriptions-item :label="$t('DetailModal.EventModal.518397-6')" v-if="data.description">
        <a-textarea :value="data.description" disabled></a-textarea>
      </a-descriptions-item>
    </a-descriptions>
    <template #footer>
      <a-button type="primary" @click="ok">{{ $t('DetailModal.EventModal.518397-7') }}</a-button>
    </template>
  </a-modal>
</template>

<script setup lang="ts">
import type { PropType } from 'vue'
import JsonView from "./JsonView.vue";
import {useStoreType} from "../hooks/useStorageType";
import { useI18n } from 'vue-i18n';

defineOptions({ name: 'EventModal' })

const { t: $t } = useI18n();

const props = defineProps({
  data: {
    type: Object,
    default: () => ({})
  },
  getPopupContainer: {
    type: Function as PropType<() => HTMLElement>,
    default: undefined
  },
  unitOptions: {
    type: Array as PropType<Array<{ label: string; value: string | number }>>,
    default: () => []
  },
  type: {
    type: String,
    default: undefined
  }
})

const EventLevel: Record<string, string> = {
  ordinary: $t('DetailModal.EventModal.518397-8'),
  warn: $t('DetailModal.EventModal.518397-9'),
  urgent: $t('DetailModal.EventModal.518397-10')
}

const { settingData } = useStoreType(props.type)

// 历史事件详情未提供存储设置展示，保留原隐藏行为。
const showSetting = false

const dataTypeTable = reactive<{ dataSource: any }>({
  dataSource: props.data?.valueType?.properties || []
})

const emit = defineEmits(['cancel'])
const cancel = () => {
  emit('cancel')
}

const ok = () => {
  cancel()
}



</script>

<style scoped>

</style>
