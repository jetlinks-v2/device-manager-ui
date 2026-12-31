import assert from 'node:assert/strict'
import test from 'node:test'

import {
  aggregateDevicePropertyGeoPointHistory,
  createDevicePropertyAggregateColumns,
  createDevicePropertyAggregateFields,
  createDevicePropertyAggregateRecordSchema,
  isDevicePropertyAggregateOrderedPath,
  mergeDevicePropertyAggregateRows,
  normalizeDevicePropertyAggregateData,
  normalizeDevicePropertyAggregateInterval,
  refineDevicePropertyOrderedPathInterval,
  resolveDevicePropertyOrderedPathInterval,
  shouldInlineDevicePropertyAggregate,
} from '../views/device/agentTools/propertyAggregateSupport.ts'
import {
  collectBoundedIotDevicePropertyHistory,
  createIotDevicePropertyAggregateFields,
  createIotDevicePropertyAggregatePlan,
  aggregateIotDeviceGeoPointHistory,
  exceedsIotDevicePropertyAggregatePointBudget,
  normalizeIotDevicePropertyAggregateInputs,
  normalizeIotDevicePropertyAggregateInterval,
  normalizeIotDevicePropertyAggregateRows,
  parseIotDevicePropertyAggregateInterval,
} from '../agentCapabilities/deviceAnalysis/devicePropertyAggregate.support.ts'

const metadata = {
  properties: [
    { id: 'location', name: 'Position', valueType: { type: 'geoPoint' } },
    { id: 'temperature', name: 'Temperature', valueType: { type: 'double', unit: '℃' } },
    { id: 'state', name: 'State', valueType: { type: 'enum' } },
    { id: 'enabled', name: 'Enabled', valueType: { type: 'boolean' } },
  ],
}

for (const [budget, available] of [[9500, 9500], [3333, 4000], [3334, 3334]]) {
  test(`共享轨迹预算 ${budget} 条按固定页宽读取，尾页仅在本地裁剪`, async () => {
    const offsets: number[] = []
    const rows = Array.from({ length: available }, (_, index) => ({ index, longitude: index / 100 }))
    const result = await collectBoundedIotDevicePropertyHistory(async (pageIndex, pageSize) => {
      const offset = pageIndex * pageSize
      offsets.push(offset)
      return { total: available, data: rows.slice(offset, offset + pageSize) }
    }, budget)
    assert.deepEqual(offsets, Array.from({ length: Math.ceil(budget / 1000) }, (_, i) => i * 1000))
    assert.equal(result.records.length, budget)
    result.records.forEach((row, index) => assert.deepEqual(row, rows[index]))
    assert.deepEqual(result.records.at(-1), rows[budget - 1])
    assert.equal(result.truncated, available > budget)
  })
}

test('总数倒退时即使记录恰好凑齐旧总数也不能证明分页一致', async () => {
  const result = await collectBoundedIotDevicePropertyHistory(async index => index
    ? { total: 2, data: [{ index: 2 }] }
    : { total: 3, data: [{ index: 0 }, { index: 1 }] }, 10, 2)
  assert.equal(result.total, 3)
  assert.equal(result.truncated, true)
})

test('aggregate interval inference only applies to absent input and preserves explicit values', () => {
  const range = { start: 0, end: 60 * 60 * 1000 }
  assert.equal(normalizeIotDevicePropertyAggregateInterval(undefined, range), '1m')
  assert.equal(normalizeIotDevicePropertyAggregateInterval('', range), '1m')
  assert.equal(normalizeIotDevicePropertyAggregateInterval(undefined, { start: 0, end: 2 * 24 * 60 * 60 * 1000 }), '1h')
  assert.equal(normalizeIotDevicePropertyAggregateInterval('按小时', range), '1h')
  assert.equal(normalizeIotDevicePropertyAggregateInterval('1M', range), '1M')
  assert.equal(normalizeIotDevicePropertyAggregateInterval('5m', range), '5m')
  assert.equal(normalizeIotDevicePropertyAggregateInterval('unknown', range), 'unknown')
})

test('combined intervals accept positive integers, preserve month case and use inclusive calendar buckets', () => {
  for (const interval of ['5m', '7m', '15m', '2h', '3d', '2w', '2M']) {
    assert.ok(parseIotDevicePropertyAggregateInterval(interval), interval)
    assert.equal(normalizeDevicePropertyAggregateInterval(interval, { start: 0, end: 3_600_000 }), interval)
  }
  for (const interval of ['0m', '-2h', '1.5h', '5x', '2147483648m']) {
    assert.equal(parseIotDevicePropertyAggregateInterval(interval), undefined, interval)
  }
  assert.equal(parseIotDevicePropertyAggregateInterval('5m')?.unit, 'm')
  assert.equal(parseIotDevicePropertyAggregateInterval('5M')?.unit, 'M')
  const range = { start: new Date(2031, 0, 31, 18, 3, 30).getTime(), end: new Date(2031, 0, 31, 18, 17, 59).getTime() }
  assert.equal(exceedsIotDevicePropertyAggregatePointBudget('7m', range, 1666), false)
  assert.equal(exceedsIotDevicePropertyAggregatePointBudget('7m', range, 1667), true)
  const months = { start: new Date(2031, 0, 31).getTime(), end: new Date(2031, 4, 1).getTime() }
  assert.equal(exceedsIotDevicePropertyAggregatePointBudget('2M', months, 1666), false)
  assert.equal(exceedsIotDevicePropertyAggregatePointBudget('2M', months, 1667), true)
})

test('GeoPoint combined buckets share the requested origin with scalar aggregation', () => {
  const start = new Date(2031, 0, 1, 18, 3).getTime()
  const plan = createIotDevicePropertyAggregatePlan(metadata as any, ['location'], 'LAST', 'ordered_path', {
    unsupported: () => '',
  })
  const rows = aggregateIotDeviceGeoPointHistory({ location: [
    { timestamp: start, value: { lon: 1, lat: 2 } },
    { timestamp: start + 6 * 60_000, value: { lon: 3, lat: 4 } },
    { timestamp: start + 7 * 60_000, value: { lon: 5, lat: 6 } },
  ] }, plan.columns, '7m', start)
  assert.equal(rows.length, 2)
  assert.equal(new Date(String(rows[0].time)).getTime(), start)
  assert.equal(new Date(String(rows[1].time)).getTime(), start + 7 * 60_000)
})

test('preserves all requested aggregates with stable distinct aliases in one plan', () => {
  assert.deepEqual(normalizeIotDevicePropertyAggregateInputs({ agg: 'AVG', aggregates: ['MAX', 'AVG'] }), ['AVG', 'MAX'])
  const plan = createIotDevicePropertyAggregatePlan(metadata as any, ['temperature'], ['AVG', 'MAX', 'MIN'], 'statistics', {
    unsupported: () => '',
  })
  assert.deepEqual(plan.columns.map(({ property, alias, agg }) => ({ property, alias, agg })), [
    { property: 'temperature', alias: 'temperature_avg', agg: 'AVG' },
    { property: 'temperature', alias: 'temperature_max', agg: 'MAX' },
    { property: 'temperature', alias: 'temperature_min', agg: 'MIN' },
  ])
  assert.deepEqual(plan.warnings, [])
  const single = createIotDevicePropertyAggregatePlan(metadata as any, ['temperature'], 'AVG', 'statistics', {
    unsupported: () => '',
  })
  assert.equal(single.columns[0].alias, 'temperature')
})

test('does not reuse an ambiguous legacy property value for different aggregate measures', () => {
  const plan = createIotDevicePropertyAggregatePlan(metadata as any, ['temperature'], ['AVG', 'MAX'], 'statistics', {
    unsupported: () => '',
  })
  const rows = normalizeIotDevicePropertyAggregateRows([
    { time: 0, temperature: 20, temperature_avg: 12 },
  ], plan.columns)
  assert.equal(rows[0].temperature_avg, 12)
  assert.equal(rows[0].temperature_max, undefined)
  const single = createIotDevicePropertyAggregatePlan(metadata as any, ['temperature'], 'MAX', 'statistics', {
    unsupported: () => '',
  })
  assert.equal(normalizeIotDevicePropertyAggregateRows([{ time: 0, temperature: 20 }], single.columns)[0].temperature, 20)
})

test('selects aggregate defaults from declared property types', () => {
  const { columns, warnings } = createDevicePropertyAggregateColumns(
    metadata,
    ['location', 'temperature', 'state'],
    undefined,
    propertyId => `${propertyId} is not numeric`,
  )

  assert.deepEqual(columns, [
    { property: 'location', alias: 'location', agg: 'LAST' },
    { property: 'temperature', alias: 'temperature', agg: 'AVG' },
    { property: 'state', alias: 'state', agg: 'COUNT' },
  ])
  assert.deepEqual(warnings, [])
})

test('keeps canonical property units separate from localized display-unit text', () => {
  const plan = createIotDevicePropertyAggregatePlan({
    properties: [{
      id: 'temperature', name: 'Temperature', valueType: {
        type: 'double', unit: 'celsius', unitName: 'Degrees Celsius', unitText: 'deg C', unitLabel: '°C',
      },
    }],
  } as any, ['temperature'], 'AVG', 'statistics', {
    unsupported: () => '',
  })
  const fields = createIotDevicePropertyAggregateFields(plan.columns, {
    longitude: label => `${label} longitude`,
    latitude: label => `${label} latitude`,
  })

  assert.deepEqual(fields[1], {
    name: 'temperature', type: 'number', role: 'measure', label: 'Temperature',
    measure: 'temperature', aggregation: 'avg', unit: 'celsius', unitLabel: 'Degrees Celsius',
  })
})

test('home aggregates retain declared display units independently of codes and discard physical units for counts', () => {
  const properties = [
    { id: 'pressure', valueType: { type: 'double', unit: 'pressure', unitName: 'kPa' } },
    { id: 'power', valueType: { type: 'double', unit: 'power', unitText: 'kW' } },
    { id: 'current', valueType: { type: 'double', unit: 'milliampere', unitName: ' ', unitText: 'mA', unitLabel: 'current' } },
    { id: 'without', valueType: { type: 'double', unitName: '', unitLabel: '   ' } },
    { id: 'elapsed', valueType: { type: 'double', expands: { unitLabel: 'µs' } } },
    { id: 'signal', valueType: { type: 'double' } },
  ]
  const labels = { longitude: String, latitude: String }
  const fields = createDevicePropertyAggregateFields({ properties }, properties.map(({ id }) => ({
    property: id, alias: id, agg: 'MAX',
  })), labels)
  assert.deepEqual(fields.slice(1).map(({ name, unit, unitLabel }) => [name, unit, unitLabel]), [
    ['pressure', 'pressure', 'kPa'],
    ['power', 'power', 'kW'],
    ['current', 'milliampere', 'mA'],
    ['without', undefined, undefined],
    ['elapsed', undefined, 'µs'],
    ['signal', undefined, undefined],
  ])
  for (const agg of ['COUNT', 'DISTINCT_COUNT'] as const) {
    const [, count] = createDevicePropertyAggregateFields({ properties }, [
      { property: 'pressure', alias: 'pressure', agg },
    ], labels)
    assert.equal(count.unit, 'count')
    assert.equal(count.unitLabel, undefined)
  }
})

test('authors distinct multi-aggregate field identities without inventing a unit or changing property labels', () => {
  const plan = createIotDevicePropertyAggregatePlan({ properties: [
    { id: 'signal', name: 'Signal', valueType: { type: 'double' } },
  ] } as any, ['signal'], ['AVG', 'MAX', 'MIN'], 'statistics', { unsupported: () => '' })
  const fields = createIotDevicePropertyAggregateFields(plan.columns, {
    longitude: label => `${label} longitude`, latitude: label => `${label} latitude`,
  })
  assert.deepEqual(fields.slice(1).map(field => ({
    name: field.name, measure: field.measure, label: field.label, aggregation: field.aggregation, unit: field.unit,
  })), ['avg', 'max', 'min'].map(aggregation => ({
    name: `signal_${aggregation}`, measure: `signal_${aggregation}`, label: 'Signal', aggregation, unit: undefined,
  })))
})

test('normalizes valid geo points into ordered scalar coordinate fields', () => {
  const columns = [
    { property: 'location', alias: 'location', agg: 'LAST' as const },
    { property: 'temperature', alias: 'temperature', agg: 'AVG' as const },
  ]
  const rows = normalizeDevicePropertyAggregateData({
    result: [
      { time: 2, location: { lon: '120.2', lat: 30.2 }, temperature: 22 },
      { time: 1, location: { lon: 120.1, lat: '30.1' }, temperature: 21 },
      { time: 0, location: { lon: 181, lat: 30 }, temperature: 20 },
    ],
  }, metadata, columns, value => value)

  assert.deepEqual(rows, [
    { time: new Date(0).toISOString(), temperature: 20 },
    { time: new Date(1).toISOString(), location_longitude: 120.1, location_latitude: 30.1, temperature: 21 },
    { time: new Date(2).toISOString(), location_longitude: 120.2, location_latitude: 30.2, temperature: 22 },
  ])
})

test('normalizes serialized and array geo point representations at the aggregate boundary', () => {
  const columns = [{ property: 'location', alias: 'location', agg: 'LAST' as const }]
  const rows = normalizeDevicePropertyAggregateData([
    { time: '2030-01-01T01:00:00.000Z', location: '[120.2,30.2]' },
    { time: '2030-01-01T00:00:00.000Z', location: '{"longitude":120.1,"latitude":30.1}' },
  ], metadata, columns, value => value)

  assert.deepEqual(rows, [
    { time: '2030-01-01T00:00:00.000Z', x: 120.1, y: 30.1 },
    { time: '2030-01-01T01:00:00.000Z', x: 120.2, y: 30.2 },
  ])
})

test('buckets complex property history deterministically and merges it with scalar aggregates', () => {
  const at = (hour: number, minute: number) => new Date(2030, 0, 1, hour, minute).getTime()
  const geoColumns = [{ property: 'location', alias: 'location', agg: 'LAST' as const }]
  const geoRows = aggregateDevicePropertyGeoPointHistory({
    location: [
      { timestamp: at(0, 50), value: { value: '{"lon":120.2,"lat":30.2}' } },
      { timestamp: at(1, 10), value: [120.3, 30.3] },
      { timestamp: at(0, 5), value: { longitude: 120.1, latitude: 30.1 } },
    ],
  }, geoColumns, '1h')
  const merged = mergeDevicePropertyAggregateRows([
    [
      { time: '2030-01-01 01:00:00', temperature: 22 },
      { time: '2030-01-01 00:00:00', temperature: 21 },
    ],
    geoRows,
  ])
  const rows = normalizeDevicePropertyAggregateData(merged, metadata, [
    ...geoColumns,
    { property: 'temperature', alias: 'temperature', agg: 'AVG' as const },
  ], value => value)

  assert.deepEqual(geoRows, [
    { time: '2030-01-01 01:00:00', location: [120.3, 30.3] },
    { time: '2030-01-01 00:00:00', location: '{"lon":120.2,"lat":30.2}' },
  ])
  assert.deepEqual(rows, [
    {
      time: new Date(at(0, 0)).toISOString(),
      location_longitude: 120.2,
      location_latitude: 30.2,
      temperature: 21,
    },
    {
      time: new Date(at(1, 0)).toISOString(),
      location_longitude: 120.3,
      location_latitude: 30.3,
      temperature: 22,
    },
  ])
})

test('标量先转 ISO 再合并本地跨日轨迹，同桶保留零值，缺少任一来源不补值', () => {
  const midnight = new Date(2030, 0, 2).getTime()
  const scalar = { property: 'temperature', alias: 'temperature', agg: 'AVG' as const }
  const geo = { property: 'location', alias: 'location', agg: 'LAST' as const }
  const scalarRows = normalizeDevicePropertyAggregateData([
    { time: '2030-01-02 00:00:00', temperature: 0 },
    { time: midnight - 60000, temperature: 3 },
  ], metadata, [scalar], value => value).reverse()
  const geoRows = aggregateDevicePropertyGeoPointHistory({ location: [
    { timestamp: midnight + 5000, value: [120, 30] },
    { timestamp: midnight + 65000, value: [121, 31] },
  ] }, [geo], '1m', midnight - 60000)
  const merged = mergeDevicePropertyAggregateRows([scalarRows, geoRows])
  const rows = normalizeDevicePropertyAggregateData(merged, metadata, [scalar, geo], value => value)
  assert.deepEqual(rows, [
    { time: new Date(midnight - 60000).toISOString(), temperature: 3 },
    { time: new Date(midnight).toISOString(), temperature: 0, location_longitude: 120, location_latitude: 30 },
    { time: new Date(midnight + 60000).toISOString(), temperature: undefined, location_longitude: 121, location_latitude: 31 },
  ])
})

test('按天的本地日期键与本地午夜的 ISO 时间归入同一桶', () => {
  const time = new Date(2030, 0, 2).toISOString()
  assert.deepEqual(mergeDevicePropertyAggregateRows([
    [{ time, temperature: 0 }],
    [{ time: '2030-01-02', location: [120, 30] }],
  ]), [{ time, temperature: 0, location: [120, 30] }])
})

test('chooses ordered path resolution from observed timestamps instead of an empty requested span', () => {
  const at = (minute: number) => new Date(2030, 0, 1, 0, minute).getTime()

  assert.equal(resolveDevicePropertyOrderedPathInterval({
    location: [
      { timestamp: at(0), value: [120, 30] },
      { timestamp: at(35), value: [120.1, 30.1] },
    ],
  }), '1m')
  assert.equal(resolveDevicePropertyOrderedPathInterval({
    location: [
      { timestamp: new Date(2030, 0, 1).getTime(), value: [120, 30] },
      { timestamp: new Date(2030, 1, 1).getTime(), value: [120.1, 30.1] },
    ],
  }), '1h')
  assert.equal(refineDevicePropertyOrderedPathInterval('1d', {
    location: [
      { timestamp: at(0), value: [120, 30] },
      { timestamp: at(35), value: [120.1, 30.1] },
    ],
  }), '1m')
  assert.equal(refineDevicePropertyOrderedPathInterval('1m', {
    location: [
      { timestamp: at(0), value: [120, 30] },
      { timestamp: at(35), value: [120.1, 30.1] },
    ],
  }), '1m')
})

test('publishes renderer-neutral geo roles and numeric record schema', () => {
  const fields = createDevicePropertyAggregateFields(metadata, [
    { property: 'location', alias: 'location', agg: 'LAST' },
    { property: 'temperature', alias: 'temperature', agg: 'AVG' },
    { property: 'state', alias: 'state', agg: 'LAST' },
    { property: 'enabled', alias: 'enabled', agg: 'LAST' },
  ], {
    longitude: label => `${label} longitude`,
    latitude: label => `${label} latitude`,
  })

  assert.deepEqual(fields, [
    {
      name: 'time',
      type: 'timestamp',
      role: 'temporal_dimension',
      axis: 'time',
      encoding: 'date-time',
      format: 'datetime',
    },
    {
      name: 'location_longitude',
      type: 'number',
      role: 'longitude',
      label: 'Position longitude',
      measure: 'location',
      aggregation: 'last',
    },
    {
      name: 'location_latitude',
      type: 'number',
      role: 'latitude',
      label: 'Position latitude',
      measure: 'location',
      aggregation: 'last',
    },
    {
      name: 'temperature',
      type: 'number',
      role: 'measure',
      label: 'Temperature',
      measure: 'temperature',
      aggregation: 'avg',
      unit: '℃',
    },
    { name: 'state', type: 'string', role: 'label', label: 'State' },
    { name: 'enabled', type: 'boolean', role: 'state', label: 'Enabled' },
  ])
  assert.equal(JSON.stringify(fields).includes('semanticRole'), false)

  assert.deepEqual(createDevicePropertyAggregateRecordSchema(fields), {
    type: 'object',
    properties: {
      time: { type: 'string', 'x-ai-role': 'temporal_dimension', format: 'date-time' },
      location_longitude: {
        type: 'number',
        'x-ai-role': 'longitude',
        label: 'Position longitude',
        'x-ai-measure': 'location',
        'x-ai-aggregation': 'last',
      },
      location_latitude: {
        type: 'number',
        'x-ai-role': 'latitude',
        label: 'Position latitude',
        'x-ai-measure': 'location',
        'x-ai-aggregation': 'last',
      },
      temperature: {
        type: 'number',
        'x-ai-role': 'measure',
        label: 'Temperature',
        'x-ai-measure': 'temperature',
        'x-ai-unit': '℃',
        'x-ai-aggregation': 'avg',
      },
      state: { type: 'string', 'x-ai-role': 'label', label: 'State' },
      enabled: { type: 'boolean', 'x-ai-role': 'state', label: 'Enabled' },
    },
  })
})

test('uses a compact canonical projection for one closed ordered path', () => {
  const columns = [
    { property: 'location', alias: 'location', agg: 'LAST' as const },
  ]
  const rows = normalizeDevicePropertyAggregateData({
    result: [
      { time: '2026-01-01T00:01:00.000Z', location: { lon: 120.2, lat: 30.2 } },
      { time: '2026-01-01T00:00:00.000Z', location: { lon: 120.1, lat: 30.1 } },
      { time: '2026-01-01T00:02:00.000Z', location: { lon: 181, lat: 30.3 } },
    ],
  }, metadata, columns, value => value)
  const fields = createDevicePropertyAggregateFields(metadata, columns, {
    longitude: label => `${label} longitude`,
    latitude: label => `${label} latitude`,
  })

  assert.deepEqual(rows, [
    { time: '2026-01-01T00:00:00.000Z', x: 120.1, y: 30.1 },
    { time: '2026-01-01T00:01:00.000Z', x: 120.2, y: 30.2 },
  ])
  assert.deepEqual(fields.map(field => [field.name, field.type, field.role]), [
    ['time', 'timestamp', 'temporal_dimension'],
    ['x', 'number', 'longitude'],
    ['y', 'number', 'latitude'],
  ])
  assert.equal(isDevicePropertyAggregateOrderedPath(fields), true)
})

test('keeps a byte-bounded ordered path inline without widening ordinary aggregates', () => {
  const fields = [
    {
      name: 'time', type: 'timestamp' as const, role: 'temporal_dimension' as const,
      axis: 'time', encoding: 'date-time' as const, format: 'datetime',
    },
    { name: 'x', type: 'number' as const, role: 'longitude' as const, measure: 'location', aggregation: 'last' },
    { name: 'y', type: 'number' as const, role: 'latitude' as const, measure: 'location', aggregation: 'last' },
  ]
  const path = Array.from({ length: 1200 }, (_, index) => ({
    time: '2026-01-01T00:00:00.000Z',
    x: 120 + index / 1_000_000,
    y: 30 + index / 1_000_000,
  }))
  const numeric = Array.from({ length: 201 }, (_, index) => ({
    time: index,
    value: index,
  }))

  assert.equal(shouldInlineDevicePropertyAggregate(path, fields, 200), true)
  assert.equal(shouldInlineDevicePropertyAggregate(numeric, [
    {
      name: 'time', type: 'timestamp', role: 'temporal_dimension',
      axis: 'time', encoding: 'date-time', format: 'datetime',
    },
    { name: 'value', type: 'number', role: 'measure', measure: 'value', aggregation: 'avg' },
  ], 200), false)
  assert.equal(shouldInlineDevicePropertyAggregate(path.map(item => ({
    ...item,
    padding: 'x'.repeat(100),
  })), fields, 200), false)
})
