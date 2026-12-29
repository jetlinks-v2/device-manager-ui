import i18n from '@jetlinks-web-core/locales'
import { defaultSettings, titleKeys, typeOf } from '../shared'

export const config = {
  name: i18n.global.t(titleKeys.Metrics), type: typeOf('Metrics'),
  componentProps: {
    style: { width: '100%', height: '100%' },
    gridItem: { x: 0, y: 0, w: 24, h: 10, minW: 8, minH: 5 },
    [typeOf('Metrics')]: { ...defaultSettings, refreshSeconds: 0 },
  },
}
