<template>
    <a-card class="tags-card" :bordered="true">
        <template #title>
            <div class="card-title has-title-before">
                <div
                    class="title-before"
                    aria-hidden="true"
                />
                <span class="card-title__text">{{$t('Operator.index.745665-15')}}</span>
                <span class="card-title__actions">
                    <j-permission-button
                        type="link"
                        class="edit-button"
                        @click="visible = true"
                        hasPermission="device/Instance:update"
                    >
                        <AIcon type="EditOutlined" />{{ $t('Product.index.660348-13') }}
                    </j-permission-button>
                </span>
            </div>
        </template>
        <a-descriptions class="compact-descriptions" bordered :labelStyle="{width: '120px'}" size="small">
            <a-descriptions-item
                :span="1"
                v-for="item in dataSource"
                :key="item.key"
            >
                <template #label>
                    <j-ellipsis>{{ `${item.name}（${item.key})` }}</j-ellipsis>
                </template>
                <j-ellipsis>{{ findName(item) }}</j-ellipsis>
            </a-descriptions-item>
        </a-descriptions>
        <Save v-if="visible" @close="visible = false" @save="saveBtn" />
    </a-card>
</template>

<script setup lang="ts">
import Save from './Save.vue';
import { useDeviceInstanceTags } from './useDeviceInstanceTags'


const { dataSource, visible, saveBtn, findName } = useDeviceInstanceTags()

</script>

<style lang="less" scoped src="./DeviceInstanceTags.less"></style>
