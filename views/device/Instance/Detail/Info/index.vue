<template>
    <a-card class="info-card" :bordered="true">
        <template #title>
            <div class="card-title has-title-before">
                <div
                    class="title-before"
                    aria-hidden="true"
                />
                <span class="card-title__text">{{ $t('Info.index.208636-0') }}</span>
                <span class="card-title__actions">
                    <j-permission-button
                        type="link"
                        class="edit-button"
                        @click="visible = true"
                        hasPermission="device/Instance:update"
                    >
                        <template #icon><AIcon type="EditOutlined" /></template>
                        {{ $t('Info.index.208636-1') }}
                    </j-permission-button>
                </span>
            </div>
        </template>
        <a-descriptions class="compact-descriptions" :labelStyle="{width: '120px'}" bordered size="small">
        <a-descriptions-item :label="$t('Info.index.208636-2')">
            <div style="display: flex">
                <div style="flex: 1">
                    <j-ellipsis> {{ instanceStore.current?.id }} </j-ellipsis>
                </div>
                <DeviceIdMapping @saved="handleConfigSaved" />
            </div>
        </a-descriptions-item>
        <a-descriptions-item :label="$t('Info.index.208636-7')">
          <j-ellipsis>{{
              instanceStore.current?.productName
            }}</j-ellipsis>
        </a-descriptions-item>
        <a-descriptions-item :label="$t('Info.index.208636-8')">{{
            instanceStore.current?.deviceType?.text
        }}</a-descriptions-item>
        <a-descriptions-item :label="$t('Info.index.208636-9')">{{
            firmwareVersion
        }}
          <a-tooltip :title="$t('Info.index.208636-17')">
            <AIcon type="QuestionCircleOutlined" />
          </a-tooltip>
        </a-descriptions-item>
        <a-descriptions-item :label="$t('Info.index.208636-10')">{{
            instanceStore.current?.transport
        }}</a-descriptions-item>
        <a-descriptions-item :label="$t('Info.index.208636-12')">{{
            instanceStore.current?.createTime
                ? dayjs(instanceStore.current?.createTime).format(
                      'YYYY-MM-DD HH:mm:ss',
                  )
                : ''
        }}</a-descriptions-item>
        <a-descriptions-item :label="$t('Info.index.208636-13')">{{
            instanceStore.current?.registerTime
                ? dayjs(instanceStore.current?.registerTime).format(
                      'YYYY-MM-DD HH:mm:ss',
                  )
                : ''
        }}</a-descriptions-item>
        <a-descriptions-item :label="$t('Info.index.208636-14')">{{
            instanceStore.current?.onlineTime
                ? dayjs(instanceStore.current?.onlineTime).format(
                      'YYYY-MM-DD HH:mm:ss',
                  )
                : ''
        }}</a-descriptions-item>
        <a-descriptions-item
            :label="$t('Info.index.208636-15')"
            v-if="instanceStore.current?.deviceType?.value === 'childrenDevice'"
            >{{ instanceStore.current?.parentId }}</a-descriptions-item
        >
        <a-descriptions-item :label="$t('Info.index.208636-16')">{{
            instanceStore.current?.description
        }}</a-descriptions-item>
        </a-descriptions>
    </a-card>
    <Config @saved="handleConfigSaved" />
    <Principal ref="principalRef" />
    <Tags
        v-if="
            instanceStore.current?.tags &&
            instanceStore.current?.tags.length > 0
        "
    />
    <!-- <Relation
        v-if="
            instanceStore.current?.relations &&
            instanceStore.current?.relations.length > 0
        "
    /> -->
    <Save
        v-if="visible"
        :data="editableDevice"
        @close="visible = false"
        @save="saveBtn"
    />
</template>

<script setup lang="ts">
import Save from '../../Save/index.vue';
import Config from './components/Config/index.vue';
import Principal from './components/Principal/index.vue';
import Tags from './components/Tags/index.vue';
import Relation from './components/Relation/index.vue';
import DeviceIdMapping from '../components/DeviceIdMapping.vue';
import { useDeviceInstanceInfo } from './useDeviceInstanceInfo'


const { editableDevice, firmwareVersion, dayjs, $t, visible, instanceStore, principalRef, saveBtn, handleConfigSaved } = useDeviceInstanceInfo()

</script>

<style lang="less" scoped src="./DeviceInstanceInfo.less"></style>
