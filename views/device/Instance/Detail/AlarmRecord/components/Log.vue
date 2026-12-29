<template>
  <a-alert v-if="failed" type="error" show-icon :message="$t('Product.directory.loadFailed')"><template #action><a-button size="small" @click="queryData">{{ $t('Product.directory.retry') }}</a-button></template></a-alert>
  <a-table
      :dataSource="dataSource"
      :columns="columns"
      :pagination="false"
      bordered
      :scroll="{ y: 'calc(100vh - 300px)' }"
  >
    <template #bodyCell="{ column, text, record }">
      <template v-if="column.dataIndex === 'alarmTime'"
      ><span
      >{{
          dayjs(text).format('YYYY-MM-DD HH:mm:ss')
        }}</span
      ></template>
      <template v-if="column.dataIndex === 'sourceName'">
          <div class="sourceName">
            <div class="name">{{ $t('components.Log.809848-0') }}</div>
            <div @click="() => gotoDevice(record.sourceId)" class="deviceId">
              <j-ellipsis>{{ text }}</j-ellipsis>
            </div>
          </div>
      </template>
      <template
          v-if="
                    column.dataIndex === 'triggerDesc' ||
                    column.dataIndex === 'actualDesc'
                "
      >
        <j-ellipsis>{{ text }}</j-ellipsis>
      </template
      >
      <template v-if="column.dataIndex === 'action'">
        <a-button type="link" @click="() => showDetail(record)">
          <template #icon>
            <AIcon type="EyeOutlined"></AIcon>
          </template>
        </a-button>
      </template>
    </template>
  </a-table
  >
  <div class="tableBottom">
    <a-button
        v-if="exceed"
        class="moreBtn"
        type="link"
        @click="gotoAlarmLog"
    >{{ $t('components.Log.809848-1') }} >
    </a-button
    >
    <span v-else-if="dataSource.length">{{ $t('components.Log.809848-2') }}</span>
  </div>
  <LogDetail v-if="visibleDetail" :data="current" @close="close"/>
</template>

<script setup lang="ts">
import LogDetail from './LogDetail.vue';
import { useDeviceAlarmRecordLogs, DeviceAlarmRecordLogsProps } from './useDeviceAlarmRecordLogs'
const props = defineProps(DeviceAlarmRecordLogsProps)

const { loading, failed, queryData, dayjs, $t, exceed, visibleDetail, dataSource, current, columns, gotoDevice, showDetail, close, gotoAlarmLog } = useDeviceAlarmRecordLogs(props)

</script>
<style lang="less" scoped src="./DeviceAlarmRecordLogs.less"></style>
