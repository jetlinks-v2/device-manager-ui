async (page) => {
  const results = [], errors = [];
  const assert = (condition, message) => { if (!condition) throw new Error(message); };
  const settle = async () => { await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))); };
  const choose = (label, value) => page.getByLabel(label, {exact:true}).selectOption(value);
  const dialog = () => page.getByRole('dialog');
  const reset = async (kind = 'functions', scenario = 'nested') => {
    await choose('场景', 'empty');
    await choose('模型类别', kind);
    await choose('场景', scenario);
    await choose('语言', 'zh');
    await choose('模型规模', '3');
    await page.getByLabel('模拟保存失败',{exact:true}).uncheck();
    await settle();
  };
  const openResult = async () => { await page.locator('.signature-return').first().click(); await dialog().waitFor(); await settle(); };
  const field = (name) => dialog().getByRole('textbox', {name, exact:true}).last();
  const data = () => page.evaluate(async () => {
    let owner = document.querySelector('.thing-model-editor').__vueParentComponent;
    while (owner && !owner.exposed?.validate) owner = owner.parent;
    return await owner.exposed.validate();
  });
  page.on('pageerror', error => errors.push(error.message));
  await page.reload();
  await page.getByLabel('模型类别',{exact:true}).waitFor();
  await page.setViewportSize({width:1400, height:900});
  await reset();
  await openResult();
  assert(await page.locator('.model-row-shell.is-editing').count() === 0, 'A signature fragment expanded the full card');
  assert(await dialog().count() === 1, 'More than one editor bubble opened');
  await dialog().getByRole('button', {name:'展开或收起视频参数', exact:true}).click();
  await dialog().getByRole('button', {name:'展开或收起分辨率', exact:true}).click();
  await dialog().getByRole('button', {name:'编辑宽度', exact:true}).click();
  await field('名称').fill('视频宽度');
  await field('标识').fill('videoWidth');
  await dialog().getByRole('button', {name:'收起字段', exact:true}).click();
  await dialog().getByRole('button', {name:'编辑视频宽度', exact:true}).click();
  assert(await field('名称').inputValue() === '视频宽度', 'Deep field name draft was lost');
  assert(await field('标识').inputValue() === 'videoWidth', 'Deep field identifier draft was lost');
  await page.screenshot({path:'/private/tmp/thing-model-tree-deep-final.png'});
  await dialog().getByRole('button', {name:'完成配置', exact:true}).click();
  await dialog().waitFor({state:'hidden'});
  const saved = await data();
  const output = saved[0].output.elementType;
  assert(output.properties[1].valueType.properties[0].valueType.properties[0].id === 'videoWidth', 'Full validation omitted the deep draft');
  const tracks = output.properties[1].valueType.properties[1].valueType.elementType.properties;
  assert(tracks[0].valueType.trueValue === false && tracks[0].valueType.falseValue === 0 && tracks[1].valueType.scale === 0, 'False or zero was changed');
  assert(output.properties[1].expands.custom === false, 'Unknown extension was removed');
  results.push({case:'deep tree, drafts and complete validation', passed:true});

  await openResult();
  const videoToggle=dialog().getByRole('button',{name:'展开或收起视频参数',exact:true});
  if(await videoToggle.getAttribute('aria-expanded')!=='true')await videoToggle.click();
  const resolutionToggle=dialog().getByRole('button',{name:'展开或收起分辨率',exact:true});
  if(await resolutionToggle.getAttribute('aria-expanded')!=='true')await resolutionToggle.click();
  const widthRow=dialog().locator('.metadata-tree-row').filter({has:page.getByRole('button',{name:'编辑视频宽度',exact:true})});
  const heightRow=dialog().locator('.metadata-tree-row').filter({has:page.getByRole('button',{name:'编辑高度',exact:true})});
  await widthRow.hover();
  const handle=await widthRow.locator('.metadata-tree-drag').boundingBox(),target=await heightRow.boundingBox();
  await page.mouse.move(handle.x+handle.width/2,handle.y+handle.height/2);
  await page.mouse.down();
  await page.mouse.move(target.x+target.width-14,target.y+target.height-3,{steps:12});
  await page.waitForFunction(()=>!!document.querySelector('.metadata-tree-ghost'));
  assert(await page.locator('.metadata-tree-ghost').first().evaluate(node=>getComputedStyle(node).outlineStyle)==='dashed','Tree drag has no dashed insertion feedback');
  await page.screenshot({path:'/private/tmp/thing-model-tree-drag-final.png'});
  await page.mouse.up();
  await settle();
  assert(await videoToggle.getAttribute('aria-expanded')==='true' && await resolutionToggle.getAttribute('aria-expanded')==='true','Sorting collapsed the current branch');
  await dialog().getByRole('button',{name:'完成配置',exact:true}).click();
  const reordered=(await data())[0].output.elementType.properties[1].valueType.properties[0].valueType.properties;
  assert(reordered[1].id==='videoWidth','Tree drag did not reorder siblings');
  results.push({case:'tree drag feedback and retained expansion',passed:true});

  await openResult();
  await dialog().getByRole('button', {name:'编辑录像名称', exact:true}).click();
  await field('名称').fill('新录像名称');
  await field('名称').press('ControlOrMeta+s');
  await page.getByText('组件验证保存成功（未调用业务 API）', {exact:true}).waitFor();
  assert((await data())[0].output.elementType.properties[0].name === '新录像名称', 'Shortcut did not commit the teleported input');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.getByLabel('模拟保存失败', {exact:true}).check();
  await openResult();
  await dialog().getByRole('button', {name:'编辑新录像名称', exact:true}).click();
  await field('名称').fill('失败后保留的录像');
  await field('名称').press('ControlOrMeta+s');
  await page.getByText('模拟保存失败，草稿保留', {exact:true}).waitFor();
  assert(await field('名称').inputValue() === '失败后保留的录像', 'Failed save discarded the active draft');
  results.push({case:'teleported shortcut and failed-save draft', passed:true});

  await reset();
  await page.getByRole('button', {name:'同步返回：本次调用直接返回结果', exact:true}).click();
  assert(await page.locator('.model-row-shell.is-editing').count() === 0, 'Return mode expanded the full card');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.locator('.signature-add').first().click();
  await dialog().waitFor();
  await field('名称').fill('');
  await dialog().getByRole('button', {name:'完成配置', exact:true}).click();
  assert(await dialog().count() === 1, 'An invalid new parameter was accepted');
  await field('名称').fill('页码');
  await field('标识').fill('page');
  if (!await page.locator('.ant-select-dropdown:visible').count()) await dialog().locator('.metadata-identity-type:visible .ant-select-selector').click();
  await page.locator('.ant-select-dropdown:visible').waitFor();
  await page.keyboard.press('Escape');
  await page.locator('.ant-select-dropdown:visible').waitFor({state:'hidden'});
  assert(await dialog().count() === 1 && await page.locator('.ant-select-dropdown:visible').count() === 0, 'Escape did not close the candidate before its editor');
  assert(await field('标识').inputValue() === 'page', 'Escape left the active field');
  await dialog().locator('.metadata-identity-type:visible .ant-select-selector').click();
  await page.locator('.ant-select-dropdown:visible').waitFor();
  await page.locator('.ant-select-dropdown:visible').getByText('int(整数型)', {exact:true}).click();
  await dialog().getByRole('button', {name:'完成配置', exact:true}).click();
  await dialog().waitFor({state:'hidden'});
  assert((await data())[0].inputs.some(row => row.id === 'page'), 'New parameter was not saved');
  results.push({case:'return mode and invalid-new-field correction', passed:true});

  const geometry = async () => page.evaluate(() => {
    const panel = document.querySelector('[role=dialog]'), box = panel?.getBoundingClientRect();
    const footer = panel?.querySelector('.metadata-editor-footer')?.getBoundingClientRect();
    return {width:innerWidth, scroll:document.documentElement.scrollWidth, box:box && {x:box.x,y:box.y,width:box.width,height:box.height}, footer:footer && {y:footer.y,bottom:footer.bottom}, inputs:[...panel?.querySelectorAll('input:not([type=hidden]):not(.ant-select-selection-search-input)')||[]].filter(node=>node.getClientRects().length).map(node=>({width:node.getBoundingClientRect().width}))};
  });
  const matrix = [];
  for (const width of [320,390,736,1400,1920]) {
    for (const language of ['zh','en','ja']) {
      await reset();
      await choose('语言', language);
      await page.setViewportSize({width, height:width < 400 ? 560 : 900});
      await openResult();
      const g = await geometry();
      assert(g.scroll <= width+1, `${language}/${width}: page overflow`);
      assert(g.box.x >= -1 && g.box.x+g.box.width <= width+1, `${language}/${width}: bubble overflow`);
      assert(g.footer.y >= 0 && g.footer.bottom <= (width < 400 ? 560 : 900)+1, `${language}/${width}: footer unreachable`);
      await dialog().locator('.metadata-field-preview:visible .metadata-field-cell--name').first().click();
      const single = await geometry();
      assert(single.inputs.every(input=>input.width>=48), `${language}/${width}: input was squeezed`);
      if (language === 'zh' && [390,1920].includes(width)) await page.screenshot({path:`/private/tmp/thing-model-tree-${width}-final.png`});
      matrix.push({language,width,popupWidth:Math.round(g.box.width)});
    }
  }
  results.push({case:'responsive bubble and single field', matrix});

  await page.setViewportSize({width:390,height:280});
  await reset();
  await openResult();
  const short = await geometry();
  assert(short.footer.bottom <= 281 && short.footer.y >= 0, 'Short viewport hid completion');
  const stage = dialog().locator('.metadata-editor-stage');
  await stage.evaluate(node=>node.scrollTop=node.scrollHeight);
  results.push({case:'short viewport', popupHeight:Math.round(short.box.height)});

  await page.setViewportSize({width:1400,height:900});
  for (const kind of ['properties','functions','events','tags']) {
    for (const scenario of ['readonly','inherited','empty','incomplete']) {
      await reset(kind,scenario);
      if (scenario === 'empty') {
        assert(await page.locator('.model-row').count() === 0, `${kind}: empty fixture has records`);
      } else if (scenario === 'readonly' || scenario === 'inherited') {
        const card = page.locator('.model-row').first();
        await card.getByRole('button',{name:/查看|View/}).click();
        await settle();
        assert(await card.locator('input,textarea,select,.row-drag,.metadata-tree-drag').count() === 0, `${kind}/${scenario}: readonly controls leaked`);
      } else {
        assert(!await data(), `${kind}: incomplete fixture passed validation`);
      }
    }
  }
  results.push({case:'four kinds: readonly, inherited, empty and incomplete', passed:true});

  const cards=[];
  for(const kind of ['properties','functions','events','tags']){
    for(const width of [320,736,1400,1920]){
      await reset(kind,kind==='properties'?'product':'nested');
      await page.setViewportSize({width,height:560});
      const card=page.locator('.model-row').first();
      const beforeWidth=await card.evaluate(node=>node.closest('.model-item').getBoundingClientRect().width),heading=await card.locator('.model-heading').boundingBox();
      const widths=await page.locator('.model-row').evaluateAll(nodes=>nodes.map(node=>node.getBoundingClientRect().width));
      assert(Math.max(...widths)-Math.min(...widths)<1,`${kind}/${width}: grid card widths are inconsistent`);
      if(kind==='properties'){
        assert(await card.locator('.model-name-primary .model-unit').textContent()==='°C',`${width}: unit is not beside the property name`);
        const type=await card.locator('.model-type').boundingBox(),source=await card.locator('.model-access').boundingBox();
        assert(Math.abs(type.y-source.y)<1,`${width}: type and source do not share a row`);
        assert(!/°C|celsius/.test(await card.locator('.model-type').innerText()),`${width}: unit is duplicated in type metadata`);
      }
      await card.getByRole('button',{name:'配置',exact:true}).click();
      await settle();
      const editor=page.locator('.model-item.is-active');
      const name=editor.getByRole('textbox',{name:'名称',exact:true});
      await name.fill(`编辑${kind}`);
      const box=await editor.boundingBox();
      const afterHeading=await editor.locator('.model-heading').boundingBox();
      assert(Math.abs(box.width-beforeWidth)<1&&Math.abs(afterHeading.height-heading.height)<1,`${kind}/${width}: editing changed card width or heading rhythm (${beforeWidth}/${box.width}, ${heading.height}/${afterHeading.height})`);
      assert(box.x>=-1&&box.x+box.width<=width+1,`${kind}/${width}: card editor overflows`);
      const collapse=editor.locator('.model-panel-footer').getByRole('button',{name:'收起',exact:true});
      await collapse.scrollIntoViewIfNeeded();
      const footer=await collapse.boundingBox();
      assert(footer.y>=0&&footer.y+footer.height<=561,`${kind}/${width}: card footer is unreachable`);
      await collapse.click();
      await card.getByRole('button',{name:'配置',exact:true}).click();
      assert(await name.inputValue()===`编辑${kind}`,`${kind}/${width}: collapse lost draft`);
      cards.push({kind,width,cardWidth:Math.round(box.width)});
    }
  }
  results.push({case:'four kinds: full-card layout, bottom scrolling and draft',matrix:cards});

  await reset('functions');
  await page.evaluate(() => {
    let owner=document.querySelector('.thing-model-editor').__vueParentComponent;
    while(owner&&!owner.exposed?.replace)owner=owner.parent;
    owner.exposed.replace([{id:'large',name:'大结构',async:false,inputs:[],output:{type:'object',properties:Array.from({length:1000},(_,index)=>({id:`field${index}`,name:`字段 ${index}`,valueType:{type:'int'},expands:{custom:false}}))},expands:{}}]);
  });
  await openResult();
  const mounts = await dialog().locator('input,select,textarea').count();
  assert(mounts < 10, `A 1000-field tree mounted ${mounts} controls`);
  await dialog().getByRole('button',{name:'编辑字段 999',exact:true}).click();
  await field('名称').fill('最后一个字段');
  assert((await data())[0].output.properties.length === 1000, 'Large structure was truncated');
  results.push({case:'1000-field lazy structure', inputsBeforeEdit:mounts,inputsAfterEdit:await dialog().locator('input,select,textarea').count()});

  await reset('properties','product');
  await choose('模型规模','10000');
  await settle();
  await page.waitForFunction(()=>JSON.parse(document.querySelector('.preview-performance').textContent).loadMs>0);
  const initial = JSON.parse(await page.locator('.preview-performance').textContent());
  assert(initial.mounted < 100, `Large model mounted ${initial.mounted} full cards`);
  await page.locator('.model-row').first().getByRole('button',{name:'配置',exact:true}).click();
  const name = page.locator('.model-item.is-active').getByRole('textbox',{name:'名称',exact:true});
  await name.fill('首个测点已编辑');
  await name.press('ControlOrMeta+s');
  await page.getByText('组件验证保存成功（未调用业务 API）',{exact:true}).waitFor();
  const performance = JSON.parse(await page.locator('.preview-performance').textContent());
  assert(performance.savedRows === 10000, 'Full save omitted offscreen rows');
  results.push({case:'10000 models',initial,performance});
  assert(errors.length === 0, `Browser errors: ${errors.join('; ')}`);
  return {results,errors};
}
