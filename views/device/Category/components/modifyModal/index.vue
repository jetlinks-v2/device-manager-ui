<!-- 新增编辑弹窗 -->
<template>
  <a-modal
    v-if="visible"
    :title="props.title"
    :maskClosable="false"
    destroy-on-close
    open
    @ok="submitData"
    @cancel="close"
    :confirmLoading="loading"
    :ok-button-props="{ disabled: !ready || !props.canSave }"
    :okText="$t('modifyModal.index.177674-0')"
    :cancelText="$t('modifyModal.index.177674-1')"
  >
    <a-alert v-if="failed" type="error" show-icon :message="$t('modifyModal.index.177674-11')"><template #action><a-button size="small" @click="retry">{{ $t('Product.directory.retry') }}</a-button></template></a-alert>
        <a-form layout="vertical" ref="formRef" :rules="rules" :model="formModel">
      <a-form-item :label="$t('modifyModal.index.177674-2')" name="name">
        <I18nTextField
          v-model:value="formModel.name"
          v-model:i18nMessages="formModel.i18nMessages"
          field="name"
          :label="$t('modifyModal.index.177674-2')"
          :i18n-max-length="64"
          :placeholder="$t('modifyModal.index.177674-3')"
        />
      </a-form-item>
      <a-form-item :label="$t('modifyModal.index.177674-4')" name="sortIndex">
        <a-input-number
          style="width: 100%"
          id="inputNumber"
          v-model:value="formModel.sortIndex"
          :min="1"
          :max="9999"
          :precision="0"
          :placeholder="$t('modifyModal.index.177674-5')"
        />
      </a-form-item>
      <a-form-item :label="$t('modifyModal.index.177674-6')">
        <I18nTextField
          v-model:value="formModel.description"
          v-model:i18nMessages="formModel.i18nMessages"
          field="description"
          :label="$t('modifyModal.index.177674-6')"
          textarea
          show-count
          :maxlength="200"
          :placeholder="$t('modifyModal.index.177674-7')"
        />
      </a-form-item>
    </a-form>
  </a-modal>
</template>
<script setup lang="ts">

import { I18nTextField } from '@jetlinks-web-core/components'
import { useProductCategoryEditor, ProductCategoryEditorProps, type ProductCategoryEditorEvents } from './useProductCategoryEditor'
const props = defineProps(ProductCategoryEditorProps)
const emits = defineEmits(["refresh"])
const { failed, ready, retry, $t, formRef, loading, formModel, rules, visible, submitData, show, close } = useProductCategoryEditor(props, emits)
defineOptions({ name: 'modifyModal' })
defineExpose({
  show: show,
});
</script>
<style src="./ProductCategoryEditor.css"></style>
