import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { compileTemplate, parse } from 'vue/compiler-sfc'

const sourcePath = new URL('../views/link/AccessConfig/index.vue', import.meta.url)

test('AccessConfig gateway card template compiles and avoids clipped titles or narrow channel labels', async () => {
  const source = await readFile(sourcePath, 'utf8')
  const { descriptor, errors } = parse(source, { filename: 'AccessConfig/index.vue' })
  assert.deepEqual(errors, [])

  const templateResult = compileTemplate({
    id: 'access-config-index',
    filename: 'AccessConfig/index.vue',
    source: descriptor.template.content,
  })
  assert.deepEqual(templateResult.errors, [])

  const template = descriptor.template.content
  const styles = descriptor.styles.map(block => block.content).join('\n')

  // 不再使用 calc(100% - 100px) 压缩标题与半栏通道名
  assert.doesNotMatch(template, /calc\(100%\s*-\s*100px\)/)
  // 地址行改用独立 flex 容器与单行省略，避免 display: flex 破坏 j-ellipsis 换行截断
  assert.doesNotMatch(template, /<j-ellipsis[^>]*display:\s*flex/s)
  assert.match(template, /class="card-item-address"/)
  assert.match(template, /class="item card-item-address__text"/)
  assert.doesNotMatch(template, /<a-tooltip[^>]*>\s*<div[^>]*v-for=/s)

  // 卡片内容区使用 min-height 且保护标题不被 flex 压缩截断
  assert.match(styles, /\.card-item-content\s*\{[^}]*min-height:\s*120px;/s)
  assert.doesNotMatch(styles, /\.card-item-content\s*\{[^}]*(?<!min-)height:\s*120px;/s)
  assert.match(styles, /\.card-title-ellipsis\s*\{[^}]*flex-shrink:\s*0;[^}]*width:\s*100%;/s)
  assert.match(styles, /\.card-item-address__text\s*\{[^}]*flex:\s*1;[^}]*min-width:\s*0;[^}]*text-overflow:\s*ellipsis;[^}]*white-space:\s*nowrap;/s)
})
