import { nextTick, onBeforeUnmount, shallowRef } from 'vue'
import type { ECharts } from 'echarts/core'
import { viewportFromCorners, type MapBounds, type MapViewport } from './mapViewport'

interface LngLat { getLng(): number; getLat(): number }
export interface NativeMap {
  getZoom(): number
  getSize(): { width: number; height: number }
  getBounds(): { getSouthWest(): LngLat; getNorthEast(): LngLat }
  setBounds(bounds: unknown): void
  setZoomAndCenter(zoom: number, center: number[]): void
  on(name: string, callback: () => void): void
  off(name: string, callback: () => void): void
}

export function useRegionMapCamera(viewport: (view: MapViewport) => void) {
  const chart = shallowRef<ECharts>(), native = shallowRef<NativeMap>(), scale = shallowRef('')
  let current: { center?: number[]; zoom?: number } = {}, frame: number | undefined
  let destinationZoom: number | undefined
  let disposed = false
  let down: [number, number] | undefined, dragged = false
  const remember = () => {
    const instance = chart.value, geo = (instance?.getOption().geo as { center?: number[]; zoom?: number }[] | undefined)?.[0]
    if (geo) current = { center: geo.center, zoom: geo.zoom }
    scale.value = [current.zoom, instance?.getWidth(), instance?.getHeight()].join(':')
  }
  function publish() {
    if (disposed) return
    remember()
    if (down) return
    const map = native.value, instance = chart.value
    let view: MapViewport | undefined
    if (map) {
      const bounds = map.getBounds(), sw = bounds.getSouthWest(), ne = bounds.getNorthEast(), size = map.getSize()
      view = viewportFromCorners([sw.getLng(), sw.getLat()], [ne.getLng(), ne.getLat()], size.width, size.height)
    } else if (instance) view = viewportFromCorners(instance.convertFromPixel({ geoIndex: 0 }, [0, 0]),
      instance.convertFromPixel({ geoIndex: 0 }, [instance.getWidth(), instance.getHeight()]), instance.getWidth(), instance.getHeight())
    if (view) viewport(view)
  }
  function cancel() { if (frame != null) cancelAnimationFrame(frame); frame = undefined; destinationZoom = undefined }
  function roam() { cancel(); publish() }
  function onChartReady(instance: ECharts) { chart.value = instance; void nextTick(publish) }
  function onMapInit(instance: NativeMap, bounds?: number[]) {
    native.value = instance
    instance.on('moveend', publish); instance.on('zoomend', publish)
    if (bounds) fitBounds(bounds)
    else publish()
  }
  function fitBounds(bounds: readonly number[]): boolean {
    if (bounds[0] === bounds[2] && bounds[1] === bounds[3]) return false
    if (native.value) {
      if (native.value.getZoom() >= 20) return false
      native.value.setBounds(new AMap.Bounds(new AMap.LngLat(bounds[0], bounds[1]), new AMap.LngLat(bounds[2], bounds[3])))
      return true
    }
    const instance = chart.value
    if (!instance) return false
    const from = instance.convertToPixel({ geoIndex: 0 }, [bounds[0], bounds[1]]), to = instance.convertToPixel({ geoIndex: 0 }, [bounds[2], bounds[3]])
    const startZoom = (instance.getOption().geo as { zoom?: number }[])[0]?.zoom || 1
    const zoom = Math.min(4096, startZoom * Math.min(instance.getWidth() * .8 / Math.max(1, Math.abs(to[0] - from[0])), instance.getHeight() * .8 / Math.max(1, Math.abs(to[1] - from[1]))))
    if (startZoom >= 4096 && zoom >= startZoom) return false
    const center = [(bounds[0] + bounds[2]) / 2, (bounds[1] + bounds[3]) / 2]
    move(center, zoom)
    return true
  }
  function move(center: number[], zoom: number) {
    const instance = chart.value
    if (!instance) return
    cancel(); remember(); destinationZoom = zoom
    const startCenter = current.center || instance.convertFromPixel({ geoIndex: 0 }, [instance.getWidth() / 2, instance.getHeight() / 2])
    const startZoom = current.zoom || 1
    const apply = (progress: number) => {
      instance.setOption({ geo: { id: 'region', center: center.map((value, i) => startCenter[i] + (value - startCenter[i]) * progress), zoom: startZoom * (zoom / startZoom) ** progress } })
      remember()
    }
    if (typeof requestAnimationFrame !== 'function' || matchMedia('(prefers-reduced-motion: reduce)').matches) { apply(1); destinationZoom = undefined; publish(); return }
    const start = performance.now()
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / 240)
      apply(1 - (1 - progress) ** 3)
      if (progress < 1) frame = requestAnimationFrame(tick)
      else { frame = undefined; destinationZoom = undefined; publish() }
    }
    frame = requestAnimationFrame(tick)
  }
  function zoomBy(factor: number) {
    if (native.value) {
      const bounds = native.value.getBounds(), sw = bounds.getSouthWest(), ne = bounds.getNorthEast()
      native.value.setZoomAndCenter(Math.max(3, Math.min(20, native.value.getZoom() + Math.log2(factor))), [(sw.getLng() + ne.getLng()) / 2, (sw.getLat() + ne.getLat()) / 2]); return
    }
    const instance = chart.value
    if (instance) move(instance.convertFromPixel({ geoIndex: 0 }, [instance.getWidth() / 2, instance.getHeight() / 2]), Math.max(1, Math.min(4096, (destinationZoom ?? (instance.getOption().geo as { zoom?: number }[])[0]?.zoom ?? 1) * factor)))
  }
  function locate(coordinates: [number, number]) {
    if (native.value) native.value.setZoomAndCenter(Math.max(native.value.getZoom(), 15), coordinates)
    else if (chart.value) move(coordinates, (chart.value.getOption().geo as { zoom?: number }[])[0]?.zoom || 1)
  }
  onBeforeUnmount(() => { disposed = true; cancel(); native.value?.off('moveend', publish); native.value?.off('zoomend', publish) })
  return { chart, native, scale, publish, roam, remember, snapshot: () => current, onChartReady, onMapInit, fitBounds, zoomBy, locate,
    pointerDown: (event: PointerEvent) => { down = [event.clientX, event.clientY]; dragged = false },
    pointerUp: (event: PointerEvent) => {
      if (!down) return
      const distance = Math.hypot(event.clientX - down[0], event.clientY - down[1])
      dragged = distance > 6; down = undefined
      if (distance) publish()
    },
    wasDragged: () => dragged }
}
