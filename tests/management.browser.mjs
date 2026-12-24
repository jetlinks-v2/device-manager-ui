import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {fileURLToPath} from 'node:url'
import {dirname,resolve,join} from 'node:path'
import {mkdtemp,rm,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {chromium} from '@playwright/test'
import {createServer} from 'vite'
import {verifyProductLayout} from './management/productLayout.browser.mjs'
import {searchProductName,verifyProductKeepAlive,verifyProductQueryDisposal} from './management/productLifecycle.browser.mjs'
const moduleRoot=resolve(dirname(fileURLToPath(import.meta.url)),'..'),runtimeRoot=resolve(moduleRoot,'../..')
const require=createRequire(join(runtimeRoot,'jetlinks-web-core/package.json'))
const vue=require('@vitejs/plugin-vue').default,jsx=require('@vitejs/plugin-vue-jsx').default,auto=require('unplugin-auto-import/vite')
const core=join(runtimeRoot,'jetlinks-web-core/src'), fixtureRoot=join(moduleRoot,'tests/management'), temp=await mkdtemp(join(tmpdir(),'jetlinks-management-browser-'))
const transport=join(fixtureRoot,'transport.ts'), locale=join(fixtureRoot,'locales.ts')
const utils=`export const onlyMessage=()=>{};export const isNoCommunity=true;export const getBaseApi=()=>'/api';export const accessConfigTypeFilter=items=>items.map(item=>({label:item.name||item.id,value:item.id}));export const filterSelectNode=(value,option,key='name')=>String(option?.[key]||'').includes(value)`
const fallbacks={
  '@jetlinks-web/core':`export * from '${transport}'`,
  '@jetlinks-web-core/locales':`export {default} from '${locale}'`,
  '@jetlinks-web-core/components':`export {default as SplitterPane} from '${core}/components/SplitterPane/index.vue';export {default as VirtualTable} from '${core}/components/base/VirtualTable/index.tsx';export {default as VirtualScroll} from '${core}/components/VirtualScroll/index.vue';export {default as I18nTextField} from '${core}/components/I18n/I18nTextField.vue'`,
  '@jetlinks-web-core/components/DocumentHelp':`export default ()=>null`,
  '@jetlinks-web-core/components/ObjectOverview/ObjectMemberValue.vue':`export default ()=>null`,
  '@jetlinks-web-core/components/RuntimeDiagnostics':`export * from '${core}/components/RuntimeDiagnostics/deviceSessionPresentation.ts'`,
  '@jetlinks-web-core/store/menu':`export const useMenuStore=()=>({hasMenu:()=>true,jumpPage:()=>{},getMenuByCode:()=>undefined})`,
  '@jetlinks-web-core/store':`import {fixture} from '${transport}';export const useAuthStore=()=>({hasPermission:()=>fixture.allowed});export const useMenuStore=()=>({hasMenu:()=>true,jumpPage:()=>{},getMenuByCode:()=>undefined})`,
  '@jetlinks-web-core/utils':utils,
  '@jetlinks-web-core/utils/comm':utils,
  '@jetlinks-web-core/utils/deployment':`export const isPrivateDeployment=()=>true;export const isSaasDeployment=()=>false`,
  '@jetlinks-web-core/utils/project-runtime':`export const isProjectRuntime=()=>false;export const getProjectIdFromLocation=()=>''`,
  '@jetlinks-web-core/utils/module-registry':`export const moduleRegistry={getAllModuleIds:()=>[],getResource:()=>({})}`,
  '@jetlinks-web-core/utils/request-context':`export const getRequestTenantDomain=()=>undefined;export const isFromCloud=()=>false;export const getFromCloudPathName=path=>path;export const stripEdgeRequestHeaders=()=>{};export const getApplicationAccessContext=()=>({});export const getBaseApi=()=>'/api';export const getRequestHeaders=()=>({});export const getRequestBaseApi=()=>'/api';export const getUploadHeaders=()=>({})`,
}
const entry=`import {createApp,h} from 'vue';import Antd from 'ant-design-vue';import * as icons from '@ant-design/icons-vue';import App from '${fixtureRoot}/ManagementFixture.vue';import i18n from '${locale}';import JEllipsis from '${core}/components/base/Ellipsis/Ellipsis.vue';import CloudEmpty from '${core}/components/CloudEmpty/index.vue';import CardSelect from '${core}/components/base/CardSelect/index.ts';import PermissionButton from '${core}/components/PermissionButton/index.ts';import 'ant-design-vue/dist/reset.css';import '${core}/style/components.less';const app=createApp(App).use(Antd).use(i18n);app.component('AIcon',{props:['type'],setup:p=>()=>h(icons[p.type]||icons.QuestionOutlined)});app.component('RegistryComponent',()=>null);app.component('ProUpload',()=>null);app.component('JEllipsis',JEllipsis);app.component('CloudEmpty',CloudEmpty);app.component('JCardSelect',CardSelect);app.component('JPermissionButton',PermissionButton);app.mount('#app')`
const server=await createServer({configFile:false,root:runtimeRoot,cacheDir:join(temp,'cache'),css:{preprocessorOptions:{less:{modifyVars:{'primary-color':'#1677ff','error-color':'#ff4d4f','text-color':'#30343b','text-color-secondary':'#677080','border-color-base':'#ddd'}}}},server:{host:'127.0.0.1',port:0,strictPort:true,watch:null},
  optimizeDeps:{noDiscovery:true,include:['vue','vue-i18n','ant-design-vue','@ant-design/icons-vue','@vueuse/core','dayjs','lodash-es','@jetlinks-web/hooks','@jetlinks-web/utils','@jetlinks-web/constants','pinia','vue-router']},
  plugins:[{name:'management-fixture-boundaries',enforce:'pre',resolveId(id,importer){
    if(importer&&id.startsWith('.')&&/\/jetlinks-web-core\/src\/utils\/comm(?:\.ts)?$/.test(resolve(dirname(importer.split('?')[0]),id)))return '\0management:@jetlinks-web-core/utils/comm'
    if(importer&&id.startsWith('.')&&resolve(dirname(importer.split('?')[0]),id).replace(/\\/g,'/').replace(/\.ts$/,'').endsWith('/jetlinks-web-core/src/utils/module-registry'))return '\0management:@jetlinks-web-core/utils/module-registry'
    if(importer&&/(?:^|\/)deviceListFilter(?:\.ts)?$/.test(id))return '\0management-device-fields'
    if(id==='jsencrypt'||id==='jsencrypt/bin/jsencrypt.min.js')return this.resolve(join(dirname(require.resolve('jsencrypt/package.json')),'lib/index.js'),importer,{skipSelf:true})
    if(Object.hasOwn(fallbacks,id))return '\0management:'+id
    if(id==='management-entry')return '\0management-entry'
    if(id.startsWith('@jetlinks-web-core/'))return this.resolve(id.replace('@jetlinks-web-core',core),importer,{skipSelf:true})
    if(id.startsWith('@/'))return this.resolve(id.replace('@/',core+'/'),importer,{skipSelf:true})
    if(id.startsWith('@device-manager-ui/'))return this.resolve(id.replace('@device-manager-ui',moduleRoot),importer,{skipSelf:true})
    if(importer&&id.includes('dashboardProject'))return '\0management-dashboard'
  },load(id){if(id==='\0management-device-fields')return 'export const getDeviceListFilterFields=()=>[]';if(id==='\0management-entry')return entry;if(id==='\0management-dashboard')return 'export const ensureVisualizationDashboardProject=async()=>{}';if(id.startsWith('\0management:'))return fallbacks[id.slice('\0management:'.length)]},
  configureServer(server){server.middlewares.use((req,res,next)=>{if(req.url==='/favicon.ico'){res.statusCode=204;res.end()}else if(req.url==='/management-test'){res.setHeader('content-type','text/html');res.end('<html><head><meta charset="utf-8"></head><body><div id="app"></div><script type="module" src="/@id/__x00__management-entry"></script></body></html>')}else next()})}},vue(),jsx(),auto({imports:['vue'],dts:false})]})
let browser
const errors=[], lifecycleFailures=[]
try {
  await server.listen()
  // 保留浏览器真实滚动条，覆盖拆列临界点上纵向滚动条占用表体宽度的情况。
  browser=await chromium.launch({executablePath:process.env.MANAGEMENT_BROWSER||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,ignoreDefaultArgs:['--hide-scrollbars']})
  const page=await browser.newPage({viewport:{width:1440,height:960}})
  let abortBootstrap;const bootstrapError=new Promise((_,reject)=>abortBootstrap=reject);bootstrapError.catch(()=>{})
  page.on('pageerror',error=>{errors.push(error.message);abortBootstrap(error)})
  page.on('console',message=>{if(message.type()==='error')errors.push(message.text())})
  const address=server.httpServer.address()
  await page.goto(`http://127.0.0.1:${address.port}/management-test`)
  await Promise.race([page.waitForSelector('.product-results__name',{timeout:30000}),bootstrapError])
  await verifyProductLayout(page)
  await page.evaluate(()=>{window.management.width.value=800})
  await Promise.race([page.waitForSelector('.product-directory-card',{timeout:60000}),bootstrapError])
  const productQuery=()=>page.evaluate(()=>window.management.fixture.requests.filter(call=>call.path==='/device-product/detail/_query').at(-1)?.body)
  const waitProducts=()=>page.waitForSelector('.product-directory-card')
  const clearFilters=async()=>{await page.locator('.condition-filter__action--clear').click();await waitProducts()}
  const card = page.locator('.product-directory-card').nth(1)
  await page.evaluate(()=>{window.management.locale.value='en'})
  await page.waitForFunction(()=>window.management.locale.value==='en')
  assert.match(await card.locator('.product-device-count').innerText(),/^1\s*device$/)
  assert.match(await page.locator('.product-device-count').nth(2).innerText(),/^2\s*devices$/)
  const sync = page.locator('[data-test=sync-product]')
  const dialog = page.getByRole('dialog')
  await sync.click()
  await dialog.getByText(/matching the current query: 53/).waitFor({timeout:3000})
  await dialog.getByRole('button',{name:'Start sync'}).click()
  await page.keyboard.press('Escape')
  await dialog.getByText(/Syncing/).waitFor({timeout:3000})
  await page.evaluate(()=>window.management.fixture.finishSync())
  await dialog.getByText(/Succeeded: 52. Failed: 1/).waitFor({timeout:3000})
  await page.keyboard.press('Escape')
  await dialog.waitFor({state:'hidden',timeout:3000})
  await sync.click()
  await dialog.getByRole('button',{name:'Start sync'}).focus({timeout:3000})
  await page.keyboard.press('Escape')
  await dialog.waitFor({state:'hidden',timeout:3000})
  console.log('PASS sync scope, partial failure, Escape and reopening')
  await page.evaluate(()=>{window.management.locale.value='zh'})
  const targets = await card.locator('button').evaluateAll(buttons => buttons.map(button => {
    const rect = button.getBoundingClientRect(), box = button.closest('.product-directory-card').getBoundingClientRect()
    return {width:rect.width,height:rect.height,inside:rect.top>=box.top && rect.bottom<=box.bottom && rect.right<=box.right}
  }))
  assert.equal(targets.length,4)
  assert.ok(targets.every(target=>target.width>=44 && target.height>=44 && target.inside),JSON.stringify(targets))
  const productRequests=await productQuery()
  assert.equal(productRequests.pageSize,24)
  await page.locator('.product-results__footer button').click()
  await page.waitForFunction(()=>window.management.fixture.requests.some(call=>call.path==='/device-product/detail/_query'&&call.body.pageIndex===1))
  console.log('PASS product bounded pagination')

  await page.locator('.product-category-tree').getByText('分类 A',{exact:true}).click()
  await page.waitForFunction(()=>JSON.stringify(window.management.filters.productSearchParams.value).includes('c-a'))
  await page.locator('.ant-segmented-item').filter({hasText:'已禁用'}).click()
  await page.waitForFunction(()=>window.management.filters.filterTerms.value.some(term=>term.column==='state'&&term.value===0))
  assert.ok(JSON.stringify(await productQuery()).includes('c-a'))
  await clearFilters()
  await page.waitForFunction(()=>window.management.filters.selectedCategoryId.value===undefined)
  assert.equal(await page.locator('.product-category-tree .ant-tree-node-selected').getByText('全部产品',{exact:true}).count(),1)
  await searchProductName(page,'产品 1')
  await page.waitForFunction(()=>JSON.stringify(window.management.filters.productSearchParams.value).includes('%产品 1%'))
  await waitProducts()
  console.log('PASS real search editor, category and zero status filtering')
  await clearFilters()

  const original=await page.evaluate(()=>JSON.parse(JSON.stringify(window.management.fixture.products)))
  await page.evaluate(()=>{window.management.fixture.productFailure=true})
  await page.locator('[data-test=refresh-product]').click()
  await page.locator('.product-results__footer button').filter({hasText:/重\s*试/}).waitFor({timeout:5000})
  assert.equal(await page.locator('.product-results').getByRole('button',{name:/重\s*试/}).count(),1)
  await page.evaluate(()=>{window.management.fixture.productFailure=false})
  assert.ok(await page.locator('.product-directory-card').count()>0)
  await page.locator('.product-results__footer button').filter({hasText:/重\s*试/}).click();await waitProducts()
  await page.evaluate(()=>{window.management.fixture.products=[];window.management.revision.value++})
  await page.locator('.product-results__empty').getByText('没有产品',{exact:true}).waitFor()
  await page.evaluate(rows=>{window.management.fixture.products=rows;window.management.revision.value++},original);await waitProducts()
  await page.locator('[data-test=permissions]').click()
  assert.equal(await page.locator('[data-test=create]').isDisabled(),true)
  await page.locator('[data-test=permissions]').click()
  console.log('PASS error retry, empty results and actual permission button')

  const form=page.locator('.product-save')
  await page.locator('[data-test=create]').click();await form.waitFor()
  await form.locator('input[placeholder="请输入名称"]').fill('架构回归新增')
  await form.locator('.j-card-select-item').first().click()
  await page.evaluate(()=>{window.management.fixture.saveDelay=350})
  const modal=page.locator('.ant-modal-content').filter({has:form})
  await modal.getByRole('button',{name:/确\s*定/}).evaluate(button=>{button.click();button.click()})
  await page.waitForFunction(()=>window.management.saved.value===1)
  assert.equal(await page.evaluate(()=>window.management.fixture.requests.filter(call=>call.method==='post'&&call.path==='/device-product').length),1)
  await page.getByRole('button',{name:'稍后处理',exact:true}).click()
  await page.locator('.product-directory-card a[data-translate]').first().click();await form.waitFor()
  const name=form.locator('input[placeholder="请输入名称"]'), originalName=await name.inputValue()
  await name.fill('失败后保留草稿')
  await page.evaluate(()=>{window.management.fixture.saveFailure=true})
  await modal.getByRole('button',{name:/确\s*定/}).click()
  await page.waitForFunction(()=>window.management.fixture.submissions===2)
  assert.equal(await name.inputValue(),'失败后保留草稿')
  await page.evaluate(()=>{window.management.fixture.saveFailure=false})
  await modal.getByRole('button',{name:/取\s*消/}).click()
  await page.locator('.product-directory-card a[data-translate]').first().click();await form.waitFor()
  assert.equal(await name.inputValue(),originalName)
  await name.fill('编辑保存')
  await modal.getByRole('button',{name:/确\s*定/}).click()
  await page.waitForFunction(()=>window.management.saved.value===2)
  console.log('PASS production create/edit, duplicate prevention, failed draft and cancellation')

  for(const verify of [verifyProductKeepAlive,verifyProductQueryDisposal]) {
    try {await verify(page)} catch(error) {lifecycleFailures.push(error);console.error('FAIL',verify.name,error)}
  }

  await page.evaluate(()=>{window.management.width.value=1100})
  await page.locator('[data-test=devices]').click()
  await page.waitForFunction(()=>!window.management.state.loading.value)
  await page.waitForSelector('.device-results__name',{timeout:5000})
  assert.equal(await page.locator('.device-results__cards').count(),0)
  const tableActions=page.locator('.device-results .ant-table-cell-fix-right .table-actions').first()
  const cardActions=page.locator('.device-results__card-actions .table-actions').first()
  const panel=page.locator('.table-actions__panel:visible')
  const verifyInline=async(actions,edit,more,blocked=false)=>{
    await actions.waitFor({timeout:5000})
    assert.deepEqual(await actions.locator('button').allTextContents(),['',''])
    const editButton=actions.getByRole('button',{name:edit,exact:true})
    assert.equal(await editButton.isDisabled(),blocked)
    assert.equal(await editButton.locator('.anticon-edit').count(),1)
    assert.equal(await actions.getByRole('button',{name:more,exact:true}).locator('.anticon-ellipsis').count(),1)
    // 两个按钮尺寸不同，比较中心线和容器边界才能同时捕获错位、换行与裁切。
    assert.ok(await actions.evaluate(el=>{
      const [edit,more]=[...el.querySelectorAll('button')].map(button=>button.getBoundingClientRect())
      const [pencil,dots]=[...el.querySelectorAll('button svg')].map(icon=>icon.getBoundingClientRect())
      const box=el.closest('td,footer').getBoundingClientRect()
      const center=r=>r.y+r.height/2
      return Math.abs(center(edit)-center(more))<=1 && Math.abs(center(pencil)-center(dots))<=1 && edit.right<=more.left
        && [edit,more,pencil,dots].every(r=>r.width>0 && r.height>0 && r.left>=box.left && r.right<=box.right && r.top>=box.top && r.bottom<=box.bottom)
    }),'编辑和更多按钮应在同一行居中且完整可见')
  }
  const openMenu=async(actions,labels,disabled)=>{
    await actions.locator('button[aria-expanded]').click()
    await panel.waitFor({timeout:3000})
    const buttons=panel.locator('button')
    assert.deepEqual((await buttons.allTextContents()).map(text=>text.trim()),labels)
    assert.deepEqual(await buttons.evaluateAll(nodes=>nodes.map(node=>node.disabled)),disabled)
    assert.equal(await panel.locator('.table-actions__item--separated .anticon-delete').count(),1)
    assert.ok(await buttons.evaluateAll(nodes=>nodes.every(node=>{
      const range=document.createRange()
      range.selectNodeContents(node.lastElementChild)
      return range.getClientRects().length===1 && node.scrollWidth<=node.clientWidth
    })),'菜单文案应单行完整显示')
  }
  const waitMenuClosed=async()=>panel.waitFor({state:'hidden',timeout:3000})
  await verifyInline(tableActions,'编辑','更多操作')
  const editButton=tableActions.getByRole('button',{name:'编辑'})
  await editButton.hover()
  await page.getByText('编辑',{exact:true}).waitFor({timeout:3000})
  await editButton.click()
  await openMenu(tableActions,['禁用','删除'],[false,true])
  await panel.locator('.table-actions__item--separated .ant-tooltip-disabled-compatible-wrapper').hover({timeout:3000})
  await page.getByText('请先禁用设备，再删除',{exact:true}).waitFor({timeout:3000})
  await panel.locator('button:has(.anticon-stop)').click()
  await waitMenuClosed()
  await page.evaluate(()=>{window.management.rows.value[0].connectionStatus='disabled'})
  await openMenu(tableActions,['启用','删除'],[false,false])
  await panel.locator('button:has(.anticon-check-circle)').click()
  await waitMenuClosed()
  await openMenu(tableActions,['启用','删除'],[false,false])
  await panel.locator('button:has(.anticon-delete)').click()
  await waitMenuClosed()
  assert.deepEqual(await page.evaluate(()=>window.management.deviceEvents),[['edit','d-0'],['toggle','d-0'],['toggle','d-0'],['remove','d-0']])
  await page.evaluate(()=>{window.management.rows.value[0].connectionStatus='online'})
  await page.locator('[data-test=permissions]').click()
  await verifyInline(tableActions,'编辑','更多操作',true)
  await tableActions.locator('.table-actions__item--inline').hover()
  await page.getByText('暂无权限，请联系管理员',{exact:true}).waitFor({timeout:3000})
  await openMenu(tableActions,['禁用','删除'],[true,true])
  await page.locator('[data-test=permissions]').click()
  await waitMenuClosed()
  await page.locator('.device-results__footer button').click()
  await page.waitForFunction(()=>window.management.rows.value.length===100)
  await page.locator('.ant-table-selection-column .ant-checkbox-input').first().check()
  await page.waitForFunction(()=>window.management.selectedIds.value.length>0)
  await page.locator('[data-test=narrow]').click()
  await page.locator('.device-results__cards').waitFor()
  await verifyInline(cardActions,'编辑','更多操作',true)
  await openMenu(cardActions,['禁用','删除'],[true,true])
  await cardActions.locator('button[aria-expanded]').click()
  await waitMenuClosed()
  const before=await page.evaluate(()=>window.management.selectedIds.value.length)
  await page.locator('.device-results__card input[type=checkbox]').first().click()
  await page.waitForFunction(count=>window.management.selectedIds.value.length!==count,before)
  await page.locator('[data-test=locale]').click()
  await page.waitForFunction(()=>window.management.locale.value==='en')
  for (const width of [480,360,280]) {
    await page.evaluate(width=>{window.management.width.value=width},width)
    await page.waitForFunction(width=>{
      const article=document.querySelector('.device-results__card')
      const cards=article?.closest('.device-results__card-scroll')
      return cards?.offsetWidth===width && article.clientWidth===cards.clientWidth && article.scrollHeight<=article.clientHeight
    },width,{timeout:3000})
    await verifyInline(cardActions,'Edit','More actions',true)
    assert.ok(await cardActions.evaluate(el=>{
      const article=el.closest('article')
      return article.scrollWidth<=article.clientWidth && article.getBoundingClientRect().bottom>=el.getBoundingClientRect().bottom
    }))
  }
  await page.evaluate(()=>{window.management.selectedIds.value=[]})
  await openMenu(cardActions,['Disable','Delete'],[false,true])
  await panel.getByRole('button',{name:'Disable'}).click()
  await waitMenuClosed()
  assert.deepEqual(await page.evaluate(()=>window.management.deviceEvents.at(-1)),['toggle','d-0'])
  const verifyTableLayout=async(label,edit,more)=>{
    // 夹具容器有独立宽度，必须同步调整视口和容器，才能覆盖窄屏滚动及宽屏剩余空间分配。
    for(const width of [800,920,1080,1280,1304,1440,1600]){
      await page.setViewportSize({width,height:960})
      await page.evaluate(width=>{window.management.width.value=width},width)
      const header=page.locator('.device-results th.ant-table-cell-fix-right').filter({hasText:label})
      await header.waitFor({timeout:3000})
      // Ant Table 分开渲染表头和表体，等 ResizeObserver 将产品列实测宽度同步到表头。
      await page.waitForFunction(width=>{
        const body=document.querySelector('.device-results .ant-table-body')
        const product=body?.querySelector('.device-results__product-name')?.closest('td')
        const head=body?.closest('.ant-table').querySelector('thead tr')
        return body?.offsetWidth===width && product && head?.cells[product.cellIndex]?.offsetWidth===product.offsetWidth
      },width,{timeout:3000})
      await verifyInline(tableActions,edit,more)
      const layout=await header.evaluate(th=>{
        const body=th.closest('.ant-table').querySelector('.ant-table-body')
        const td=body.querySelector('td.ant-table-cell-fix-right')
        const head=th.getBoundingClientRect(),cell=td.getBoundingClientRect()
        const aligned=[...td.parentElement.cells].every(column=>{
          const title=th.parentElement.cells[column.cellIndex].getBoundingClientRect()
          const value=column.getBoundingClientRect()
          return Math.abs(title.left-value.left)<=1 && Math.abs(title.right-value.right)<=1
        })
        const range=document.createRange()
        // 表头文字外层可能有 span，检查文字本身是否换行。
        const text=document.createTreeWalker(th,NodeFilter.SHOW_TEXT).nextNode()
        range.selectNodeContents(text)
        const title=range.getBoundingClientRect()
        return {
          head:head.width,cell:cell.width,aligned,
          singleLine:range.getClientRects().length===1 && th.scrollWidth<=th.clientWidth
            && title.left>=head.left && title.right<=head.right && title.top>=head.top && title.bottom<=head.bottom,
          product:body.querySelector('.device-results__product-name').closest('td').getBoundingClientRect().width,
          available:body.clientWidth,scroll:body.scrollWidth,vertical:body.scrollHeight>body.clientHeight,
        }
      })
      const detail=label+' '+width+'px '+JSON.stringify(layout)
      assert.ok(Math.abs(layout.head-80)<=1 && Math.abs(layout.cell-80)<=1 && layout.aligned,detail)
      assert.ok(layout.singleLine && layout.vertical,detail)
      assert.equal(layout.scroll,Math.max(904,layout.available),detail)
      assert.ok(layout.product>=176 && (width<1280 || layout.product>176),detail)
      console.log('PASS',detail)
    }
  }
  await verifyTableLayout('Actions','Edit','More actions')
  await openMenu(tableActions,['Disable','Delete'],[false,true])
  await tableActions.locator('button[aria-expanded]').click()
  await waitMenuClosed()
  await page.locator('[data-test=locale]').click()
  await verifyTableLayout('操作','编辑','更多操作')
  console.log('PASS real device table/cards, edit icon, more menu, permissions, selection, continuation, locale and responsive layout')
  await page.evaluate(()=>{window.management.fixture.deviceFailure=true;window.management.state.reload()})
  await page.locator('.device-results .ant-result-error').waitFor()
  await page.evaluate(()=>{window.management.fixture.deviceFailure=false})
  await page.locator('.device-results .ant-result-error button').click()
  await page.waitForSelector('.device-results__name')
  await page.evaluate(()=>{window.management.fixture.deviceCount=0;window.management.state.reload()})
  await page.locator('.device-results__empty').waitFor()
  console.log('PASS real device failed request retry and empty state')
  assert.deepEqual(errors,[])
  console.log(`Browser verification complete, 11 scenario groups, ${errors.length} browser exceptions, ${lifecycleFailures.length} lifecycle assertion failures`)
  assert.equal(lifecycleFailures.length,0,lifecycleFailures.map(error=>error.stack).join('\n'))
  if(process.env.MANAGEMENT_DEBUG==='1') {console.log(await page.locator('body').innerText());console.log(errors);await page.screenshot({path:join(temp,'initial.png')});console.log(temp)}
  assert.deepEqual(errors,[])
} catch(error){console.error('Browser exceptions',errors);throw error}
finally {await browser?.close();await server.close();if(process.env.MANAGEMENT_DEBUG!=='1')await rm(temp,{recursive:true,force:true})}
