import assert from 'node:assert/strict'
import test from 'node:test'
import { defineComponent, h, nextTick, reactive } from 'vue'
import { createComponentLoader, createComponentRenderer, textContent, walk } from '../../../jetlinks-web-core/tests/helpers/componentRuntime.mjs'

// 复用生产权限按钮，保留无权限时禁用按钮并移除点击监听的真实行为。
const Button = defineComponent({
  props: ['disabled', 'type'],
  setup: (props, { slots }) => () => h('button', {
    disabled: props.disabled, 'data-type': props.type,
  }, [slots.icon?.(), slots.default?.()]),
})
const PermissionButton = createComponentLoader({
  'ant-design-vue': { Button, Tooltip: { setup: (_, { slots }) => () => h('tooltip', slots.default?.()) } },
  'ant-design-vue/es/button/buttonTypes': { buttonProps: () => ({ disabled: Boolean, type: String }) },
  '@jetlinks-web/hooks': { usePermission: permission => ({ hasPerm: permission }) },
})('components/PermissionButton/index.ts').default

function registerButtons(app) {
  app.component('a-button', Button)
  app.component('j-permission-button', PermissionButton)
}

const DetailActionMenuStub = defineComponent({
  props: { items: { type: Array, default: () => [] }, disabled: Boolean },
  emits: ['select'],
  setup(props, { slots, emit }) {
    return () => h('action-group', [
      slots['before-items'] ? h('action-item', { separated: false }, slots['before-items']({ close() {} })) : null,
      ...(props.items || []).filter(item => !item.hidden).map(item =>
        h('action-item', { separated: Boolean(item.separated) }, [
          h(PermissionButton, {
            hasPermission: item.permission,
            disabled: props.disabled || item.disabled,
            popConfirm: item.popConfirm,
            onClick: item.popConfirm ? undefined : () => emit('select', item.key),
          }, {
            icon: item.icon ? () => h('i', { 'data-icon': item.icon }) : undefined,
            default: () => item.label,
          }),
        ]),
      ),
    ])
  },
})

test('shared action groups preserve confirmation, permissions and the legacy inline presentation', async t => {
  const load = createComponentLoader({
    'vue-i18n': { useI18n: () => ({ t: key => key }) },
    '@jetlinks-web-core/components': { DetailActionMenu: DetailActionMenuStub },
  })
  const Actions = load('../../modules/device-manager-ui/views/device/list/components/device-detail/DeviceDetailActions.vue').default
  const props = reactive({ name: 'Device', compact: true, disabled: true, busyAction: '', permissions: { update: true, action: true, delete: true } })
  const events = []
  const view = createComponentRenderer()
  const app = view.renderer.createApp({ render: () => h(Actions, { ...props, onToggle: () => events.push('toggle'), onEdit: () => events.push('edit') }) })
  registerButtons(app)
  app.component('AIcon', { props: ['type'], setup: p => () => h('i', { 'data-icon': p.type }) })
  app.mount(view.root); t.after(() => app.unmount())
  assert.equal(walk(view.root, n => n.type === 'action-group').length, 1)
  assert.equal(walk(view.root, n => n.type === 'action-item').length, 3)
  assert.deepEqual(events, [])
  props.busyAction = 'toggle'; await nextTick()
  assert.ok(walk(view.root, n => n.type === 'button').every(n => n.props.disabled))
  props.compact = false; props.busyAction = ''; await nextTick()
  assert.equal(walk(view.root, n => n.type === 'action-group').length, 0)
  assert.ok(walk(view.root, n => n.type === 'button').every(n => n.props['data-type'] === 'default'))
  props.permissions = { update: false, action: false, delete: false }; await nextTick()
  const denied = walk(view.root, n => n.type === 'button')
  assert.equal(denied.length, 3)
  assert.ok(denied.every(n => n.props.disabled && !n.props.onClick))
})

test('metadata editing moves out of management while provider settings keep their own icon and permissions', async t => {
  const load = createComponentLoader({
    'vue-i18n': { useI18n: () => ({ t: key => key }) },
    '@jetlinks-web-core/components': { DetailActionMenu: DetailActionMenuStub },
  })
  const Actions = load('../../modules/device-manager-ui/views/device/list/components/device-detail/DeviceDetailActions.vue').default
  const props = reactive({ name: 'Device', compact: true, disabled: false, busyAction: '', editMode: 'hidden', permissions: { update: true, action: true, delete: true } })
  let edited = 0
  const view = createComponentRenderer()
  const app = view.renderer.createApp({ render: () => h(Actions, { ...props, onEdit: () => edited++ }, { more: () => h('button', 'Open web interface') }) })
  registerButtons(app)
  app.component('AIcon', { props: ['type'], setup: p => () => h('i', { 'data-icon': p.type }) })
  app.mount(view.root); t.after(() => app.unmount())
  let items = walk(view.root, n => n.type === 'action-item')
  assert.deepEqual(items.map(n => textContent(n).trim()), ['Open web interface', 'IotDeviceDetail.detail.disable', 'IotDeviceDetail.detail.delete'])
  assert.equal(walk(items[2], n => n.type === 'button')[0].props.disabled, true)
  props.editMode = 'settings'; await nextTick()
  items = walk(view.root, n => n.type === 'action-item')
  assert.equal(textContent(items[1]).trim(), 'IotDeviceDetail.header.accessSettings')
  assert.ok(walk(items[1], n => n.props['data-icon'] === 'SettingOutlined').length)
  walk(items[1], n => n.type === 'button')[0].props.onClick(); assert.equal(edited, 1)
  props.disabled = true; await nextTick()
  assert.ok(walk(items[2], n => n.props['data-icon'] === 'CheckCircleOutlined').length)
  props.permissions.update = false; props.permissions.action = false; await nextTick()
  items = walk(view.root, n => n.type === 'action-item')
  assert.deepEqual(items.map(n => textContent(n).trim()), [
    'Open web interface', 'IotDeviceDetail.header.accessSettings',
    'IotDeviceDetail.detail.enable', 'IotDeviceDetail.detail.delete',
  ])
  const [settings, toggle, remove] = items.slice(1).map(item => walk(item, n => n.type === 'button')[0])
  assert.equal(settings.props.disabled, true)
  assert.equal(settings.props.onClick, undefined)
  assert.equal(toggle.props.disabled, true)
  assert.equal(remove.props.disabled, false)
  assert.equal(edited, 1)
})
