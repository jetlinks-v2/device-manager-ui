import i18n from '@jetlinks-web-core/locales'
import { defineAsyncComponent } from 'vue'
import type { ObjectPageDefinition } from '@jetlinks-web-core/types/object-page'

export default {
  'device:overview': {
    name: () => i18n.global.t('IotDeviceDetail.overview.aria'),
    icon: 'DashboardOutlined',
    objectTypes: ['device'],
    default: true,
    component: defineAsyncComponent(() => import('./components/DeviceOverview/ObjectDeviceOverviewPage.vue')),
  },
} satisfies Record<string, ObjectPageDefinition>
