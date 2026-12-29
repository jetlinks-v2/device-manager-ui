import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import vm from 'node:vm'
import { transform } from 'esbuild'

const observationSource = await readFile(new URL('../utils/deviceTraceObservation.ts', import.meta.url), 'utf8')
const { code: observationCode } = await transform(observationSource, { loader: 'ts', format: 'cjs' })
const observationModule = { exports: {} }
vm.runInNewContext(observationCode, { module: observationModule, exports: observationModule.exports })

const utilitySource = await readFile(new URL('../utils/deviceTraceLog.ts', import.meta.url), 'utf8')
const utilityWithRequire = utilitySource.replace(
  "import { readTraceObservation, type TraceObservation } from './deviceTraceObservation'",
  "const { readTraceObservation } = require('./deviceTraceObservation')",
)
const { code: utilityCode } = await transform(utilityWithRequire, { loader: 'ts', format: 'cjs' })
const utilityModule = { exports: {} }
vm.runInNewContext(utilityCode, {
  module: utilityModule,
  exports: utilityModule.exports,
  require: id => {
    if (id === './deviceTraceObservation') return observationModule.exports
    throw new Error(`Unexpected module: ${id}`)
  },
})
const tools = utilityModule.exports

const event = (index, extra = {}) => ({
  key: `event-${index}`,
  type: 'data',
  traceId: 'trace-1',
  startTime: index,
  endTime: index + 5,
  detail: JSON.stringify({ attrs: { message: `payload-${index}` } }),
  ...extra,
})

test('shared TraceLog parser keeps zero values, malformed payloads and message ids deterministic', () => {
  const normalized = tools.normalizeTraceEventFields({
    ...event(0),
    messageId: '  MSG-1 ',
    log_level: ' warn ',
    detail: { attrs: { message: 'hello', 'sip.cseq': 0, 'http.retry': false } },
  })
  assert.equal(normalized.messageId, 'msg-1')
  assert.equal(normalized.logLevel, 'WARN')
  assert.equal(normalized.detail, 'hello')
  assert.deepEqual(JSON.parse(JSON.stringify(normalized.observation)), { 'sip.cseq': 0, 'http.retry': false })
  assert.equal(tools.normalizeTraceDetail(null).detailText, '')
  assert.equal(tools.normalizeTraceDetail({ attrs: { session: { address: '127.0.0.1:1883' } } }).detailText, '127.0.0.1:1883')
  assert.equal(tools.normalizeTraceDetail({ attrs: { message: '{bad' } }).detailText, '{bad')
})

test('shared time formatter preserves zero and invalid timestamp boundaries', () => {
  assert.equal(tools.parseTraceNano(0), null)
  assert.equal(tools.parseTraceNano('0'), null)
  assert.equal(tools.parseTraceNano('not-a-number'), null)
  assert.equal(tools.formatTraceDuration({ startTimeNano: 1_000_000n, endTimeNano: 2_000_000n }), '1ms')
  assert.equal(tools.formatTraceDuration({ startTimeNano: 1n, endTimeNano: 3601n * 1_000_000_000n + 1n, startTime: 10, endTime: 12 }), '2ms')
  assert.equal(tools.eventMaxTraceTimeMs({ startTimeNano: '2000000', endTime: 3 }), 3)
})

test('shared clipping keeps the newest events and active groups without mutating input', () => {
  const events = Array.from({ length: 301 }, (_, index) => event(index))
  const clippedEvents = tools.trimTraceGroupEvents(events)
  assert.equal(clippedEvents.length, 300)
  assert.equal(clippedEvents[0].startTime, 2)
  assert.equal(events.length, 301)

  const groups = Array.from({ length: 201 }, (_, index) => ({
    key: `group-${index}`,
    traceId: `trace-${index}`,
    events: [event(index)],
  }))
  const clippedGroups = tools.trimTraceGroups(groups)
  assert.equal(clippedGroups.length, 200)
  assert.equal(clippedGroups[0].traceId, 'trace-200')
  assert.equal(groups.length, 201)
})

test('shared deduplication and span relation are pure and preserve distinct payload differences', () => {
  const duplicate = event(1, { spanId: 'span-1' })
  const deduped = tools.dedupeTraceEvents([duplicate, { ...duplicate }, { ...duplicate, detail: 'different' }])
  assert.equal(deduped.length, 2)
  const left = { key: 'left', traceId: 'left', events: [{ ...event(1), spanId: 'span-a', parentSpanId: 'span-b' }] }
  const right = { key: 'right', traceId: 'right', events: [{ ...event(2), spanId: 'span-b' }] }
  assert.equal(tools.hasTraceSpanRelation(left, right), true)
  assert.deepEqual(Array.from(tools.collectTraceIds('AA-BB', ['cc'])), ['aabb', 'cc'])
})

test('shared utility is framework independent', () => {
  assert.doesNotMatch(utilitySource, /from ['"]vue['"]|from ['"].*locale|document\.|window\./)
})
