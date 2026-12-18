<template>
    <a-tooltip :title="disabled ? $t('InklingDevice.index.743184-1') : undefined">
        <div :class="['device-list-item', { active: selected, disabled: disabled || item.disabled }]" @click="emit('select', item)">
            <div class="item-title">
                <span class="title-name"><j-ellipsis>{{ item.name }}</j-ellipsis></span>
                <span class="title-id"><j-ellipsis>({{ item.id }})</j-ellipsis></span>
            </div>
            <a-icon v-if="selected && !disabled" type="CheckOutlined" />
        </div>
    </a-tooltip>
</template>

<script setup lang="ts">
import type { InklingDeviceOption } from '../../../../api/inklingDevice'
defineProps<{ item: InklingDeviceOption; selected: boolean; disabled: boolean }>()
const emit = defineEmits<{ select: [item: InklingDeviceOption] }>()
</script>
