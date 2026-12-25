import assert from 'node:assert/strict'
import test from 'node:test'
import { effectScope, nextTick, reactive, ref } from 'vue'
import { createComponentRenderer } from '../../../jetlinks-web-core/tests/helpers/componentRuntime.mjs'
import { runtimeModules } from './helpers/runtimeModules.mjs'

const flush = async () => {
  await nextTick()
  await new Promise(resolve => setImmediate(resolve))
  await nextTick()
}

const timeline = label => ({
  buckets: [{
    label,
    startTime: 1,
    endTime: 2,
    duration: 1,
    segments: [{ state: 'online', startTime: 1, endTime: 2, duration: 1 }],
  }],
})

test('connection health ignores a late device response and keeps the current loading state', async t => {
  const requests = []
  const modules = runtimeModules({
    '@jetlinks-web-core/api/comm': {
      queryDashboard() {
        const request = Promise.withResolvers()
        requests.push(request)
        return request.promise
      },
    },
  })
  const device = ref({ id: 'A', name: 'A', status: 'online' })
  const scope = effectScope()
  const state = scope.run(() => modules.load('views/device/list/components/device-detail/useIotDeviceConnectionHealth.ts').useIotDeviceConnectionHealth(device, ref(false)))
  t.after(() => scope.stop())

  await flush()
  assert.equal(requests.length, 1)
  device.value = { id: 'B', name: 'B', status: 'online' }
  await flush()
  assert.equal(requests.length, 2)

  requests[0].resolve({ result: [{ data: { value: timeline('A') } }] })
  await flush()
  assert.equal(state.loading.value, true)
  assert.notEqual(state.insight.value.buckets[0].label, 'A')

  requests[1].resolve({ result: [{ data: { value: timeline('B') } }] })
  await flush()
  assert.equal(state.loading.value, false)
  assert.equal(state.insight.value.buckets[0].label, 'B')
})

test('child device rows ignore a late parent response and keep the current loading state', async t => {
  const requests = []
  const route = reactive({ query: {}, project: 'P' })
  const modules = runtimeModules({
    'vue-router': {
      useRoute: () => route,
      useRouter: () => ({ push() {} }),
    },
    'vue-i18n': { useI18n: () => ({ t: key => key }) },
    'ant-design-vue': { message: { warning() {}, success() {} } },
    '@jetlinks-web-core/utils': { onlyMessage() {} },
    '@jetlinks-web/utils': { onlyMessage() {} },
    '@device-manager-ui/api/device': { deployDevice_api: async () => {}, undeployDevice_api: async () => {} },
    '@device-manager-ui/utils/deviceType': { normalizeDeviceTypeValue: value => value },
    '../services/iotDeviceDetailReal.service': {
      extractRows: result => result?.data ?? [],
      iotDeviceDetailRealApi: {
        queryChildDevices() {
          const request = Promise.withResolvers()
          requests.push(request)
          return request.promise
        },
        queryChildProductNoPaging: async () => ({ result: { data: [] } }),
        bindDevice: async () => ({ success: true }),
        unbindDevice: async () => ({ success: true }),
        unbindBatchDevice: async () => ({ success: true }),
      },
    },
    './useIotDeviceChildFilters': {
      useIotDeviceChildFilters: () => ({
        hasSearch: ref(false),
        filterTerms: ref([]),
        filterFields: ref([]),
        commonFilterFields: ref([]),
        buildFilterTerms: () => [],
        handleFilterSearch() {},
        handleFilterTermsUpdate() {},
      }),
    },
    './useIotDeviceRouting': {
      buildIotDeviceDetailPath: () => '/',
      resolveIotProjectId: () => 'P',
    },
  })
  const props = reactive({ device: { id: 'A', deviceTypeValue: 'gateway' } })
  const { renderer, root } = createComponentRenderer()
  let state
  const app = renderer.createApp({
    setup() {
      state = modules.load('views/device/list/hooks/useIotDeviceChildren.ts').useIotDeviceChildren(props, () => {})
      return () => null
    },
  })
  app.mount(root)
  t.after(() => app.unmount())

  await flush()
  assert.equal(requests.length, 1)
  props.device = { id: 'B', deviceTypeValue: 'gateway' }
  await flush()
  assert.equal(requests.length, 2)

  requests[0].resolve({ result: { data: [{ id: 'A-child', name: 'A child' }], total: 1 } })
  await flush()
  assert.equal(state.loading.value, true)
  assert.deepEqual(state.rows.value, [])

  requests[1].resolve({ result: { data: [{ id: 'B-child', name: 'B child' }], total: 1 } })
  await flush()
  assert.equal(state.loading.value, false)
  assert.deepEqual(state.rows.value.map(row => row.id), ['B-child'])
})

test('late child bind response cannot clear the current parent bind busy state', async t => {
  const rowRequests = []
  const bindRequests = []
  const route = reactive({ query: {}, project: 'P' })
  const modules = runtimeModules({
    'vue-router': {
      useRoute: () => route,
      useRouter: () => ({ push() {} }),
    },
    'vue-i18n': { useI18n: () => ({ t: key => key }) },
    'ant-design-vue': { message: { warning() {}, success() {} } },
    '@jetlinks-web-core/utils': { onlyMessage() {} },
    '@jetlinks-web/utils': { onlyMessage() {} },
    '@device-manager-ui/api/device': { deployDevice_api: async () => {}, undeployDevice_api: async () => {} },
    '@device-manager-ui/utils/deviceType': { normalizeDeviceTypeValue: value => value },
    '../services/iotDeviceDetailReal.service': {
      extractRows: result => result?.data ?? [],
      iotDeviceDetailRealApi: {
        queryChildDevices() {
          const request = Promise.withResolvers()
          rowRequests.push(request)
          return request.promise
        },
        queryChildProductNoPaging: async () => ({ result: { data: [] } }),
        bindDevice(_parentId, childIds) {
          const request = Promise.withResolvers()
          bindRequests.push({ childIds, request })
          return request.promise
        },
        unbindDevice: async () => ({ success: true }),
        unbindBatchDevice: async () => ({ success: true }),
      },
    },
    './useIotDeviceChildFilters': {
      useIotDeviceChildFilters: () => ({
        hasSearch: ref(false),
        filterTerms: ref([]),
        filterFields: ref([]),
        commonFilterFields: ref([]),
        buildFilterTerms: () => [],
        handleFilterSearch() {},
        handleFilterTermsUpdate() {},
      }),
    },
    './useIotDeviceRouting': {
      buildIotDeviceDetailPath: () => '/',
      resolveIotProjectId: () => 'P',
    },
  })
  const props = reactive({ device: { id: 'A', deviceTypeValue: 'gateway' } })
  const { renderer, root } = createComponentRenderer()
  let state
  const app = renderer.createApp({
    setup() {
      state = modules.load('views/device/list/hooks/useIotDeviceChildren.ts').useIotDeviceChildren(props, () => {})
      return () => null
    },
  })
  app.mount(root)
  t.after(() => app.unmount())

  await flush()
  rowRequests[0].resolve({ result: { data: [], total: 0 } })
  await flush()
  state.openBind()
  await flush()
  rowRequests[1].resolve({ result: { data: [], total: 0 } })
  await flush()
  state.bindRowSelection.value.onChange(['child-a'])
  const bindA = state.bindSelected()
  assert.equal(bindRequests.length, 1)

  props.device = { id: 'B', deviceTypeValue: 'gateway' }
  await flush()
  rowRequests[2].resolve({ result: { data: [], total: 0 } })
  await flush()
  state.openBind()
  await flush()
  rowRequests[3].resolve({ result: { data: [], total: 0 } })
  await flush()
  state.bindRowSelection.value.onChange(['child-b'])
  const bindB = state.bindSelected()
  assert.equal(bindRequests.length, 2)

  bindRequests[0].request.resolve({ success: true })
  await flush()
  assert.equal(state.bindLoading.value, true)

  bindRequests[1].request.resolve({ success: true })
  await flush()
  rowRequests[4]?.resolve({ result: { data: [], total: 0 } })
  await Promise.all([bindA, bindB])
  assert.equal(state.bindLoading.value, false)
})

test('remote file list ignores a late device response and keeps the current loading state', async t => {
  const workingDirectoryRequests = []
  const fileRequests = []
  const modules = runtimeModules({
    'vue-i18n': { useI18n: () => ({ t: key => key }) },
    '@jetlinks-web-core/utils': { onlyMessage() {} },
    '@jetlinks-web/utils': { onlyMessage() {} },
    '@vueuse/core': { createReusableTemplate: () => [() => null, () => null] },
    '../../../../../../api/instance': {
      getRemoteSystemWorkingDirectory(deviceId) {
        const request = Promise.withResolvers()
        workingDirectoryRequests.push({ deviceId, request })
        return request.promise
      },
      listRemoteSystemFiles(deviceId, options) {
        const request = Promise.withResolvers()
        fileRequests.push({ deviceId, options, request })
        return request.promise
      },
    },
    './remoteFilePresentation': {
      createRemoteFilePresentation: () => ({
        trimPath: value => value,
        getParentPath: () => '',
        getPathSegments: () => [],
        escapeRegExp: value => value,
        ensureSuccess: response => response?.result,
        formatBytes: value => String(value),
        formatTime: value => String(value),
        getFileKind: () => 'file',
        isPreviewable: () => false,
        formatPermissionTriplet: () => '',
        getPermissionTooltip: () => '',
      }),
    },
    './useRemoteFileContextMenu': {
      useRemoteFileContextMenu: () => ({
        contentRef: ref(),
        contentMenuVisible: ref(false),
        contentMenuPosition: ref({}),
        closeContentMenu() {},
        handleContentContextMenu() {},
        runContentMenuAction() {},
      }),
    },
    './useRemoteFileSelection': {
      useRemoteFileSelection: () => ({
        activePath: ref(''),
        selectedPaths: ref([]),
        selectedRecords: ref([]),
        selectedFileRecords: ref([]),
        selectedWritableRecords: ref([]),
        selectAllChecked: ref(false),
        selectAllIndeterminate: ref(false),
        displayFileList: ref([]),
        sortField: ref('name'),
        sortOrder: ref('asc'),
        toggleSort() {},
        selectRecord() {},
        toggleRecordSelection() {},
        handleRecordClick() {},
        selectAllRecords() {},
        toggleSelectAll() {},
        clearSelection() {},
        handleRecordContextMenu() {},
        selectUploadedRecord() {},
      }),
    },
    './useRemoteFileUploads': { useRemoteFileUploads: () => ({ uploading: ref(false), dragActive: ref(false), uploadCurrentName: ref(''), uploadCurrentIndex: ref(0), uploadTotalCount: ref(0), uploadProgressPercent: ref(0), uploadProcessing: ref(false), cancelUpload() {}, resetDragState() {}, handleBeforeUpload() {}, handleDragEnter() {}, handleDragOver() {}, handleDragLeave() {}, handleDropUpload() {} }) },
    './useRemoteFileDownloads': { useRemoteFileDownloads: () => ({ downloading: ref(false), downloadCurrentName: ref(''), downloadCurrentIndex: ref(0), downloadTotalCount: ref(0), downloadProgressPercent: ref(0), downloadProcessing: ref(false), downloadSizeText: ref(''), cancelDownload() {}, downloadRecord() {}, downloadSelectedRecords() {} }) },
    './useRemoteFilePreview': { useRemoteFilePreview: () => ({ previewOpen: ref(false), previewLoading: ref(false), previewMode: ref(''), previewText: ref(''), previewImageUrl: ref(''), previewRecord: ref(), previewTitle: ref(''), closePreview() {}, previewRecordFile() {}, openPreviewFromCard() {} }) },
    './useRemoteFileMutations': { useRemoteFileMutations: () => ({ submitting: ref(false), createDirOpen: ref(false), createDirName: ref(''), renameOpen: ref(false), renameName: ref(''), openCreateDir() {}, resetCreateDir() {}, submitCreateDir() {}, openRename() {}, resetRename() {}, submitRename() {}, confirmDelete() {}, confirmDeleteSelected() {} }) },
  })
  const props = reactive({ deviceId: 'A', online: true })
  const { renderer, root } = createComponentRenderer()
  let state
  const app = renderer.createApp({
    setup() {
      state = modules.load('views/device/Instance/Detail/Terminal/components/useFileManagerPanel.ts').useFileManagerPanel(props)
      return () => null
    },
  })
  app.mount(root)
  t.after(() => app.unmount())

  await flush()
  assert.equal(workingDirectoryRequests.length, 1)
  workingDirectoryRequests[0].request.resolve({ result: '/a' })
  await flush()
  assert.equal(fileRequests.length, 1)

  props.deviceId = 'B'
  await flush()
  assert.equal(workingDirectoryRequests.length, 2)
  workingDirectoryRequests[1].request.resolve({ result: '/b' })
  await flush()
  assert.equal(fileRequests.length, 2)

  fileRequests[0].request.resolve({ result: [{ path: '/a/old.txt', directory: false }] })
  await flush()
  assert.equal(state.loading.value, true)
  assert.deepEqual(state.fileList.value, [])

  fileRequests[1].request.resolve({ result: [{ path: '/b/current.txt', directory: false }] })
  await flush()
  assert.equal(state.loading.value, false)
  assert.deepEqual(state.fileList.value.map(file => file.path), ['/b/current.txt'])
})

test('codec simulator ignores a response after the device context changes', async t => {
  let observer
  const stream = {
    subscribe(nextObserver) {
      observer = nextObserver
      return { unsubscribe() {} }
    },
  }
  const modules = runtimeModules({
    '@jetlinks-web/core': { wsClient: { getWebSocket: () => stream } },
    '@jetlinks-web/utils': { onlyMessage() {}, randomString: () => 'request-id' },
  })
  const device = ref({ id: 'A', transport: 'MQTT' })
  const scope = effectScope()
  const state = scope.run(() => modules.load('views/device/Instance/Detail/DeviceAccess/composables/useCodecSimulator.ts').useCodecSimulator(device, key => key))
  t.after(() => scope.stop())

  state.handleAdd('uplink', { payload: 'hello' })
  const item = state.list.value[0]
  state.handleSend(item)
  device.value = { id: 'B', transport: 'MQTT' }
  await flush()
  observer.next({ payload: { output: 'old-device-result' } })
  await flush()
  assert.equal(item.result, '')
})
