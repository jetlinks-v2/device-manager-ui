<template>
    <a-modal
      v-model:open="editor.visible"
      :title="$t('Threshold.index.000001-5')"
      :confirmLoading="editor.loading"
      @ok="saveThreshold"
    >
      <a-form ref="formRef" :model="editor.form" layout="vertical">
        <a-form-item
          :label="$t('Threshold.index.000001-1')"
          name="propertyId"
          :rules="[{ required: true, message: $t('Threshold.index.000001-10') }]"
        >
          <a-select
            v-if="editor.isCreate"
            v-model:value="editor.form.propertyId"
            :options="createPropertyOptions"
            :placeholder="$t('Threshold.index.000001-11')"
            show-search
            :filter-option="filterOptionValue"
          />
          <a-input v-else v-model:value="editor.form.propertyId" disabled />
        </a-form-item>
        <a-form-item
          v-if="isNumberEditor"
          name="limit"
          :rules="[
            { validator: validateLimit, trigger: 'change' },
          ]"
        >
          <template #label>{{ $t('Threshold.index.000001-7') }}</template>
          <a-space>
            <a-input-number
              v-model:value="editor.form.lower"
              style="width: 180px"
              :placeholder="$t('Properties.OtherSetting.237457-10')"
            />
            <span>~</span>
            <a-input-number
              v-model:value="editor.form.upper"
              style="width: 180px"
              :placeholder="$t('Properties.OtherSetting.237457-11')"
            />
          </a-space>
        </a-form-item>
        <a-form-item v-if="isFileEditor" :label="$t('Properties.OtherSetting.237457-9')">
          <a-tag color="processing">{{ $t('Properties.OtherSetting.237457-30') }}</a-tag>
        </a-form-item>
        <a-form-item
          v-if="isNumberEditor"
          :label="$t('Properties.OtherSetting.237457-13')"
          name="mode"
          :rules="[{ required: true, message: $t('Properties.OtherSetting.237457-12') }]"
        >
          <j-card-select
            v-model:value="editor.form.mode"
            :showImage="false"
            :column="4"
            :options="modeOptions"
          />
        </a-form-item>
      </a-form>
    </a-modal>
</template>
<script setup lang="ts">
import { reactive, toRefs, type Ref } from 'vue'
import type { FormInstance } from 'ant-design-vue'
import type { ThresholdForm } from './thresholdDefinition'
interface ThresholdDialogState {
  $t: (key: string) => string
  editor: { visible: boolean; loading: boolean; isCreate: boolean; form: ThresholdForm }
  formRef: Ref<FormInstance | undefined>
  createPropertyOptions: Ref<{ label: string; value: string }[]>
  isNumberEditor: Ref<boolean>
  isFileEditor: Ref<boolean>
  modeOptions: Ref<{ label: string; value: string }[]>
  filterOption: (input: string, option: { label?: string }) => boolean
  validateLimit: () => Promise<void>
  saveThreshold: () => Promise<void>
}
const props = defineProps<{ state: ThresholdDialogState }>()
const { $t, editor, formRef, createPropertyOptions, isNumberEditor, isFileEditor, modeOptions, filterOption, validateLimit, saveThreshold } = toRefs(reactive(props.state))
function filterOptionValue(input: string, option?: { label?: unknown }) {
  return filterOption.value(input, { label: typeof option?.label === 'string' ? option.label : undefined })
}
</script>
