<template>
  <a-modal
    :open='true'
    :title="$t('DeviceRelationship.RelationshipEditModal.789342-0')"
    width='600px'
    @cancel='handleCancel'
    @ok='handleOk'
    :confirm-loading='loading'
  >
    <a-alert v-if="failed" type="error" show-icon :message="$t('Product.directory.loadFailed')"><template #action><a-button size="small" @click="loadUsers">{{ $t('Product.directory.retry') }}</a-button></template></a-alert>
    <a-form layout='vertical' ref='formRef' :model='modelRef' v-if='dataSource.length > 0'>
      <a-form-item
        :name='item.relation'
        :label='item.relationName'
        v-for='(item, index) in dataSource'
        :key='index'
      >
        <a-select
          showSearch
          mode='multiple'
          v-model:value='modelRef[item.relation]'
          :placeholder="$t('DeviceRelationship.RelationshipEditModal.selectRelation', { name: item.relationName })"
        >
          <a-select-option
            :value='item.value'
            v-for='item in _userList'
            :key='item.id'
            :disabled='item.extra'
          >{{ item.name }}
          </a-select-option
          >
        </a-select>
      </a-form-item>
    </a-form>
    <div v-else>
      <j-empty />
    </div>
  </a-modal>
</template>

<script setup lang="ts">

import { useDeviceRelationshipEditor, type DeviceRelationshipEditorEvents } from './useDeviceRelationshipEditor'

const emit = defineEmits(['close', 'save'])
const { failed, loadUsers, $t, dataSource, modelRef, _userList, loading, formRef, handleCancel, handleOk } = useDeviceRelationshipEditor(emit)

</script>

<style lang='less' scoped src="./DeviceRelationshipEditor.less"></style>
