async (page) => {
  const failures=[],results=[]
  const settle=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
  const close=async()=>{const active=page.locator('.model-row.is-active');if(await active.count())await active.getByRole('button',{name:'收起',exact:true}).click()}
  await page.reload();await page.locator('.thing-model-editor').waitFor()
  for(const scenario of ['product','ungrouped','inherited','empty','readonly','incomplete']){
    for(const width of [1920,1280,1024,800,640,390,320]){
      await page.setViewportSize({width,height:960});await page.getByLabel('场景',{exact:true}).selectOption(scenario);await page.locator(scenario==='empty'?'.model-empty':'.model-row').first().waitFor();await settle()
      const geometry=await page.evaluate(()=>({viewport:innerWidth,width:document.documentElement.scrollWidth,cardColumns:document.querySelector('.model-rows')?getComputedStyle(document.querySelector('.model-rows')).gridTemplateColumns.split(' ').length:0,editorWidth:document.querySelector('.thing-model-editor')?.clientWidth,rows:[...document.querySelectorAll('.model-row')].map(element=>({width:element.getBoundingClientRect().width,columns:getComputedStyle(element).gridTemplateColumns}))}))
      if(geometry.cardColumns && geometry.cardColumns !== Math.max(1,Math.floor((geometry.editorWidth+8)/348)))failures.push(`${scenario}/${width}: incorrect card columns ${geometry.cardColumns}`)
      if(geometry.width>width+1)failures.push(`${scenario}/${width}: page overflow ${geometry.width}`)
      if(new Set(geometry.rows.map(row=>Math.round(row.width))).size>1)failures.push(`${scenario}/${width}: inconsistent row widths`)
      results.push({scenario,width,rowWidth:geometry.rows[0]?.width})
      if(scenario==='product'&&[1920,390,320].includes(width)){
        const footprint=await page.locator('.model-row-shell').first().boundingBox()
        await page.locator('.model-row').first().getByRole('button',{name:'配置',exact:true}).click();await page.locator('.inline-edit-surface__layer.is-active.is-ready').waitFor();await settle()
        const box=await page.locator('.inline-edit-surface__layer.is-active').boundingBox()
        if(box.x<0||box.x+box.width>width+1)failures.push(`${scenario}/${width}: editor exceeds container width`)
        const expandedFootprint=await page.locator('.model-row-shell').first().boundingBox()
        if(Math.abs(footprint.height-expandedFootprint.height)>1)failures.push(`${scenario}/${width}: expanding changed the reading footprint`)
        await page.screenshot({path:`runtime-ui/output/playwright/thing-model-production-${width}.png`})
        await close()
      }
    }
  }
  await page.setViewportSize({width:1600,height:960});await page.getByLabel('场景',{exact:true}).selectOption('product')
  await page.getByLabel('容器宽度',{exact:true}).selectOption('640px');await settle()
  await page.locator('.model-row').first().getByRole('button',{name:'配置',exact:true}).click();await page.locator('.inline-edit-surface__layer.is-active.is-ready').waitFor()
  if(await page.locator('.ant-select-dropdown:visible').count())failures.push('opening the card should not open a candidate popup')
  if(await page.locator('.model-item-fields [data-control="type"],.model-item-fields [data-control="source"]').count())failures.push('parameter area duplicates card controls')
  const columns=await page.locator('.inline-edit-surface__layer.is-active .model-item-fields').evaluate(element=>getComputedStyle(element).gridTemplateColumns)
  if(columns.split(' ').length!==1)failures.push('narrow editor did not stack its sections')
  await close()
  await page.getByLabel('容器宽度',{exact:true}).selectOption('100%');await page.setViewportSize({width:390,height:240})
  await page.locator('.model-row').last().getByRole('button',{name:'配置',exact:true}).click();await page.locator('.inline-edit-surface__layer.is-active.is-ready').waitFor();await settle()
  const shortPanel=page.locator('.inline-edit-surface__layer.is-active')
  const shortBox=await page.locator('.model-item.is-active').boundingBox()
  await page.mouse.move(shortBox.x+shortBox.width/2,Math.max(16,Math.min(220,shortBox.y+60)))
  await page.mouse.wheel(0,10000);await settle()
  const footerBox=await shortPanel.locator('.model-panel-footer').getByRole('button',{name:'收起',exact:true}).boundingBox()
  if(footerBox.y<0||footerBox.y+footerBox.height>241)failures.push('short viewport: wheel inside the last card cannot reach its footer')
  const beforeWheelUp=await page.evaluate(()=>window.scrollY)
  await page.mouse.move(footerBox.x+footerBox.width/2,Math.min(220,footerBox.y+footerBox.height/2))
  await page.mouse.wheel(0,-100);await settle()
  if(await page.evaluate(()=>window.scrollY)>=beforeWheelUp)failures.push('short viewport: the card traps upward wheel scrolling')
  await close()
  for(const kind of ['properties','functions','events','tags']){
    await page.getByLabel('模型类别',{exact:true}).selectOption(kind);await page.getByLabel('场景',{exact:true}).selectOption('empty');await settle()
    if(!await page.locator('.model-empty h3').textContent())failures.push(`${kind}: no empty guidance`)
    if(await page.locator('.model-row').count())failures.push(`${kind}: illustrative rows were inserted into an empty model`)
  }
  await page.getByLabel('场景',{exact:true}).selectOption('product');await page.getByLabel('模型类别',{exact:true}).selectOption('properties')
  await page.getByLabel('容器宽度',{exact:true}).selectOption('100%');await page.setViewportSize({width:1280,height:960})
  if(failures.length)throw new Error(failures.join('\n'))
  console.log(JSON.stringify({result:'passed',layouts:results,emptyKinds:4,containerAdaptation:true}))
}
