import assert from 'node:assert/strict'

/** 使用生产虚拟表格与真实滚动条，核对拆列、文字截断和多语言表头。 */
export async function verifyProductLayout(page) {
  await page.evaluate(() => {
    const first = window.management.fixture.products[0]
    first.name = 'Long product name '.repeat(30)
    first.protocolName = first.accessName
    first.deviceType.text = 'ゲートウェイ子デバイス'
    window.management.revision.value++
  })
  await page.waitForFunction(() => document.querySelector('.product-results__name')?.textContent.startsWith('Long'))
  for (const [width, locale] of [[960, 'zh'], [1440, 'en'], [1920, 'ja'], [2560, 'en'], [3840, 'ja']]) {
    await page.setViewportSize({ width, height: 960 })
    await page.evaluate(({ width, locale }) => {
      window.management.width.value = width
      window.management.locale.value = locale
    }, { width, locale })
    await page.waitForFunction(width => document.querySelector('.product-results')?.offsetWidth === width - 200, width)
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    const layout = await page.evaluate(() => {
      const body = document.querySelector('.product-results .ant-table-body')
      const name = body.querySelector('.product-results__name > span')
      const type = body.querySelector('.product-results__device-type > span:last-child')
      const header = [...document.querySelectorAll('.product-results thead th')].filter(cell => cell.textContent)
      return {
        overflow: body.scrollWidth - body.clientWidth,
        headers: header.filter(cell => {
          const range = document.createRange()
          range.selectNodeContents(cell)
          return range.getBoundingClientRect().width > cell.clientWidth || cell.offsetHeight > 49
        }).map(cell => cell.textContent),
        ellipsis: getComputedStyle(name).textOverflow === 'ellipsis' && name.scrollWidth > name.clientWidth,
        duplicate: !!body.querySelector('.product-results__access-main')?.parentElement.querySelector('small'),
        truncatedType: type && type.scrollWidth > type.clientWidth + 1,
      }
    })
    const detail = JSON.stringify({ width, locale, layout })
    assert.deepEqual(layout.headers, [], detail)
    assert.ok(layout.ellipsis && !layout.duplicate, detail)
    if (width >= 1440) assert.ok(layout.overflow <= 1 && layout.truncatedType === false, detail)
  }
  await page.setViewportSize({ width: 1440, height: 960 })
  await page.evaluate(() => {
    const first = window.management.fixture.products[0]
    first.name = '产品 0'
    first.deviceType.text = '直连设备'
    delete first.protocolName
    window.management.locale.value = 'zh'
    window.management.revision.value++
  })
  await page.waitForFunction(() => document.querySelector('.product-results__name')?.textContent === '产品 0')
  console.log('PASS product table layouts at 960–3840 px, three locales, ellipsis and protocol deduplication')
}
