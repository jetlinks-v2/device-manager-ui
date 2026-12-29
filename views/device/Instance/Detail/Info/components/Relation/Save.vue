<template>
  <a-drawer placement="right" :closable="false" :open="true">
    <template #title>
      <div
          style="
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                "
      >
                <span
                ><AIcon
                    type="CloseOutlined"
                    style="margin-right: 5px"
                    @click="onClose"
                />{{ $t('Product.index.660348-13') }}</span
                >
        <a-button type="primary" :loading="loading" @click="saveBtn">{{ $t('DeviceAccess.index.594346-16') }}</a-button>
      </div>
    </template>
    <a-alert v-if="failed" type="error" show-icon :message="$t('Product.directory.loadFailed')" />
    <a-form layout="vertical" ref="formRef" :model="modelRef">
      <a-form-item
          :name="item.relation"
          :label="item.relationName"
          v-for="(item, index) in dataSource"
          :key="index"
      >
        <a-select
            showSearch
            mode="multiple"
            v-model:value="modelRef[item.relation]"
            :placeholder="`请选择${item.relationName}`"
        >
          <a-select-option
              :value="item.value"
              v-for="item in _userList"
              :key="item.id"
              :disabled="item.extra"
          >{{ item.name }}
          </a-select-option
          >
        </a-select>
      </a-form-item>
    </a-form>
  </a-drawer>
</template>

<script setup lang="ts">

import { useDeviceInstanceRelationEditor, type DeviceInstanceRelationEditorEvents } from './useDeviceInstanceRelationEditor'

const emit = defineEmits(['close', 'save'])
const { loading, failed, $t, formRef, modelRef, dataSource, _userList, onClose, saveBtn } = useDeviceInstanceRelationEditor(emit)

</script>
