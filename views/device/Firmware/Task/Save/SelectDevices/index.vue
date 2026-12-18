<template>
  <!--    <a-input-->
  <!--        :placeholder="$t('Save.SelectDevices.386303-0')"-->
  <!--        v-model:value="checkAble"-->
  <!--        :disabled="true"-->
  <!--    >-->
  <!--        <template #addonAfter>-->
  <!--            <AIcon-->
  <!--                :class="data.view ? 'disabled' : ''"-->
  <!--                type="EditOutlined"-->
  <!--                @click="onVisible"-->
  <!--            />-->
  <!--        </template>-->
  <!--    </a-input>-->
  <a-button :type="selected ? 'link' : 'text'" @click="onVisible">
    <AIcon type="EditOutlined"/>
  </a-button>
  <Modal :data="modelValue" :productId="productId" :type="selectType" v-if="visible" @close="visible = false" @save="handleOk"/>
</template>
<script setup lang="ts">
import Modal from './Modal.vue'
import { useFirmwareSelectionField, type FirmwareSelectionFieldProps, type FirmwareSelectionFieldEvents } from './useFirmwareSelectionField'
const props = withDefaults(defineProps<FirmwareSelectionFieldProps>(), { data: () => ({}), productId: '' })
const emit = defineEmits<FirmwareSelectionFieldEvents>()
const { selectType, visible, selected, handleOk, onVisible } = useFirmwareSelectionField(props, emit)
</script>

<style lang="less" scoped>
.disabled {
  pointer-events: auto !important;
  cursor: not-allowed !important;
}
</style>
