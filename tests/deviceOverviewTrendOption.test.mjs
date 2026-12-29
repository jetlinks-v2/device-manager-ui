import assert from 'node:assert/strict'
import test from 'node:test'
import { runtimeModules } from './helpers/runtimeModules.mjs'

const { createDeviceOverviewTrendOption } = runtimeModules().load('components/DeviceOverview/deviceOverviewTrendOption.ts')
const row = (id, points, colorIndex = 0) => ({ property: { id, identifier: id, name: id }, points, colorIndex })
const appearance = { width: 300, height: 216, colors: ['blue', 'green'], unitLabel: () => 'V', emptyText: '--', locale: 'en', fontFamily: 'sans-serif', textColor: 'black', mutedColor: 'gray', borderColor: 'gray', backgroundColor: 'white' }

test('mixed-unit lanes preserve axis ownership, nulls and one linked cursor', () => {
  const charts = [
    { shared: true, series: [row('first', [{ time: 1000, value: 0 }, { time: 2000, value: null }]), row('second', [{ time: 1000, value: 2 }], 1)] },
    { shared: false, series: [row('third', [{ time: 2000, value: 3 }], 1)] },
  ]
  const option = createDeviceOverviewTrendOption(charts, { from: 0, to: 3000 }, '1h', appearance)
  assert.equal(option.grid.length, 2)
  assert.equal(option.xAxis.length, 2)
  assert.equal(option.yAxis.length, 2)
  assert.deepEqual(option.axisPointer.link, [{ xAxisIndex: 'all' }])
  assert.deepEqual(option.series.map(series => [series.xAxisIndex, series.yAxisIndex]), [[0, 0], [0, 0], [1, 1]])
  assert.deepEqual(option.series[0].data, [[1000, 0], [2000, null]])
  assert.equal(option.series[0].connectNulls, false)
  assert.equal(option.series[1].lineStyle.color, 'green')
  assert(option.tooltip.formatter([{ axisValue: 2000 }]).includes('first　--'))
  assert(option.tooltip.formatter([{ axisValue: 1000 }]).includes('first　0 V'))
})
test('long groups fit measured lane height including short viewports', () => {
  for (const count of [1, 2, 5, 10]) {
    const height = Math.max(128, count * 64 + 24)
    const charts = Array.from({ length: count }, (_, index) => ({ shared: false, series: [row(String(index), [{ time: 1, value: 1 }])] }))
    const option = createDeviceOverviewTrendOption(charts, { from: 0, to: 2 }, '7d', { ...appearance, height })
    assert(option.grid.every(grid => grid.height > 0 && grid.top + grid.height <= height - 24))
    assert.equal(option.xAxis.filter(axis => axis.axisLabel.show).length, 1)
    assert.equal(option.xAxis.at(-1).axisLabel.fontSize, 11)
    assert.equal(option.yAxis.length, count)
  }
})
test('grouped tooltips escape model text and preserve unknown samples', () => {
  const charts = [{ shared: false, series: [row('<img src=x>', [{ time: 1000, value: null }])] }]
  const option = createDeviceOverviewTrendOption(charts, { from: 0, to: 2000 }, '24h', { ...appearance, unitLabel: () => '<unit>' })
  const text = option.tooltip.formatter([{ axisValue: 1000 }])
  assert(!text.includes('<img'))
  assert(text.includes('&lt;img src=x&gt;'))
  assert(text.includes('-- &lt;unit&gt;'))
  assert.equal(option.tooltip.formatter([]), '')
})

test('tooltip describes actual bucket size and per-series aggregation without changing source units', () => {
  const charts = [{ shared: true, series: [row('first', [{ time: 1000, value: 1 }]), row('second', [{ time: 1000, value: 2 }])] }]
  const option = createDeviceOverviewTrendOption(charts, { from: 0, to: 2000 }, '24h', { ...appearance,
    intervalLabel: 'Per hour', aggregationLabel: property => property.id === 'first' ? 'Mean' : 'Maximum' })
  const tooltip = option.tooltip.formatter([{ axisValue: 1000 }])
  assert.match(tooltip, /Per hour/)
  assert.match(tooltip, /first · Mean　1 V/)
  assert.match(tooltip, /second · Maximum　2 V/)
})

test('small measurements are not formatted into false zeroes', () => {
  const charts = [{ shared: false, series: [row('small', [{ time: 1000, value: .00000003 }])] }]
  const option = createDeviceOverviewTrendOption(charts, { from: 0, to: 2000 }, '1h', appearance)
  assert(option.tooltip.formatter([{ axisValue: 1000 }]).includes('0.00000003'))
  assert.notEqual(option.yAxis[0].axisLabel.formatter(.00000003), '0')
})
