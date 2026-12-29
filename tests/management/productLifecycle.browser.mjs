import assert from 'node:assert/strict'

const detailPath = '/device-product/detail/_query'

export async function settleProducts(page) {
  const idle = () => !window.management.fixture.requests.some(call => call.path.startsWith('/device-product') && call.state === 'pending')
    && document.querySelector('.product-results')?.getAttribute('aria-busy') === 'false'
  await page.waitForFunction(idle)
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  await page.waitForFunction(idle)
}

export async function searchProductName(page, value) {
  await page.locator('.condition-filter__text-input--tail').click()
  await page.locator('.condition-filter__text-input--tail').press('Enter')
  const editor = page.locator('.condition-filter__editor--value input')
  await editor.fill(value)
  await editor.press('Enter')
  await page.locator('.condition-filter__action--search').click()
}

async function detailRequests(page) {
  return page.evaluate(path => window.management.fixture.requests.filter(call => call.path === path), detailPath)
}

async function readingState(page) {
  return page.evaluate(() => {
    const scroll = document.querySelector('.product-results__scroll')
    return {
      top: scroll.scrollTop,
      height: scroll.querySelector('.phantom').style.height,
      names: [...scroll.querySelectorAll('.product-directory-card a[data-translate]')].map(node => node.getAttribute('title')),
      filters: JSON.parse(JSON.stringify(window.management.filters.filterTerms.value)),
      submitted: JSON.parse(JSON.stringify(window.management.filters.productSearchParams.value)),
    }
  })
}

export async function verifyProductKeepAlive(page) {
  const clear = page.locator('.condition-filter__action--clear')
  if (await clear.isEnabled()) await clear.click()
  await settleProducts(page)
  const start = (await detailRequests(page)).length
  await searchProductName(page, '产品')
  await settleProducts(page)
  await page.locator('.product-results__footer button').click()
  await settleProducts(page)
  const scroll = page.locator('.product-results__scroll')
  await scroll.evaluate(node => { node.scrollTop = 540 })
  await page.waitForFunction(() => document.querySelector('.product-results__scroll')?.scrollTop === 540)
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  const before = await readingState(page), requestsBefore = await detailRequests(page)
  assert.deepEqual(requestsBefore.slice(start).map(call => call.body.pageIndex), [0, 1])
  assert.ok(before.filters.some(term => term.column === 'name' && term.value === '产品'))
  assert.ok(JSON.stringify(before.submitted).includes('%产品%'))
  assert.equal(before.height, 48 * 232 + 'px')
  assert.ok(before.names.length > 0)

  await page.locator('[data-test=devices]').click()
  await page.waitForSelector('.product-results', { state: 'detached' })
  await page.locator('[data-test=products]').click()
  await settleProducts(page)
  const after = await readingState(page)
  assert.deepEqual(after, before)
  assert.deepEqual(await detailRequests(page), requestsBefore)
  assert.ok((await page.locator('.fixture-search').innerText()).includes('产品'))

  await page.locator('.product-results__footer button').click()
  await settleProducts(page)
  const continued = (await detailRequests(page)).slice(start)
  assert.deepEqual(continued.map(call => call.body.pageIndex), [0, 1, 2])
  assert.equal(continued.at(-1).state, 'completed', 'The cached product directory must use a live request signal for the next page')
  assert.match(await page.locator('.product-results__footer').innerText(), /53/)
  assert.equal(await page.locator('.product-results__scroll .phantom').evaluate(node => node.style.height), 53 * 232 + 'px')
  console.log('PASS real KeepAlive restores product filters, loaded rows, scroll position and the next page without duplicate requests')
}

async function beginPendingRefresh(page) {
  await page.evaluate(() => { window.management.fixture.queryDelay = 1000 })
  const index = (await detailRequests(page)).length
  await page.locator('[data-test=refresh-product]').click()
  await page.waitForFunction(({ path, index }) => {
    const call = window.management.fixture.requests.filter(call => call.path === path)[index]
    return call?.state === 'pending' && call.hasSignal
  }, { path: detailPath, index })
  return index
}

async function assertAborted(page, index) {
  await page.waitForFunction(({ path, index }) => window.management.fixture.requests.filter(call => call.path === path)[index]?.state === 'aborted', { path: detailPath, index })
  assert.equal((await detailRequests(page)).filter(call => call.state === 'pending').length, 0)
  await page.evaluate(() => { window.management.fixture.queryDelay = 20 })
}

export async function verifyProductQueryDisposal(page) {
  await settleProducts(page)
  const deactivated = await beginPendingRefresh(page)
  await page.locator('[data-test=devices]').click()
  await assertAborted(page, deactivated)
  await page.waitForFunction(() => !window.management.state.loading.value && window.management.fixture.pendingTimers === 0)
  const beforeResume = (await detailRequests(page)).length
  await page.locator('[data-test=products]').click()
  await settleProducts(page)
  const resumed = (await detailRequests(page)).slice(beforeResume)
  assert.equal(resumed.length, 1)
  assert.equal(resumed[0].body.pageIndex, 0)
  assert.equal(resumed[0].state, 'completed')
  assert.equal(await page.locator('.product-results__empty').count(), 0)

  const unmounted = await beginPendingRefresh(page)
  await page.locator('[data-test=mount-products]').click()
  await assertAborted(page, unmounted)
  assert.equal(await page.locator('.product-results').count(), 0)
  await page.waitForFunction(() => window.management.fixture.pendingTimers === 0)
  assert.equal(await page.evaluate(() => window.management.fixture.pendingTimers), 0)
  const beforeRemount = (await detailRequests(page)).length
  await page.locator('[data-test=mount-products]').click()
  await settleProducts(page)
  const remounted = (await detailRequests(page)).slice(beforeRemount)
  assert.equal(remounted.length, 1)
  assert.equal(remounted[0].body.pageIndex, 0)
  assert.equal(await page.evaluate(() => window.management.fixture.pendingTimers), 0)
  console.log('PASS browser deactivation and unmount abort unfinished product queries, release transport timers and recover once')
}
