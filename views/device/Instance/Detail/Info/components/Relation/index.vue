<template>
    <div style="margin-top: 20px">
        <a-descriptions bordered :labelStyle="{width: '150px'}">
            <template #title>
                {{ $t('Relation.index.878714-0') }}
                <j-permission-button
                    type="link"
                    @click="visible = true"
                    hasPermission="device/Instance:update"
                >
                    <AIcon type="EditOutlined" />{{ $t('Relation.index.878714-1') }}<a-tooltip
                        :title="$t('Relation.index.878714-2')"
                        ><AIcon type="QuestionCircleOutlined"
                    /></a-tooltip>
                </j-permission-button>
            </template>
            <a-descriptions-item
                :span="1"
                v-for="item in dataSource"
                :key="item.objectId"
            >
                <template #label>
                    <j-ellipsis>{{ item.relationName }}</j-ellipsis>
                </template>
                <j-ellipsis>
                    {{
                        relatedNames(item.related)
                    }}
                </j-ellipsis>
            </a-descriptions-item>
        </a-descriptions>
        <Save v-if="visible" @save="saveBtn" @close="visible = false" />
    </div>
</template>

<script setup lang="ts">
import Save from './Save.vue';
import { useDeviceInstanceRelations } from './useDeviceInstanceRelations'


const { relatedNames, dataSource, visible, saveBtn } = useDeviceInstanceRelations()

</script>
