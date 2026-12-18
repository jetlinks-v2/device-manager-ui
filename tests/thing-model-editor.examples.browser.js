async page => {
  const assert=(value,message)=>{if(!value)throw new Error(message)},errors=[],results=[];
  page.on('pageerror',error=>errors.push(error.message));
  const choose=(label,value)=>page.getByLabel(label,{exact:true}).selectOption(value);
  const row=id=>page.locator(`.model-row[data-model-id="${id}"]`);
  const reset=async scenario=>{await choose('场景','empty');await choose('模型类别','properties');await choose('场景',scenario);await choose('语言','zh');};
  const settle=()=>page.waitForFunction(()=>!document.querySelector('.metadata-layer-enter-active,.metadata-layer-leave-active,.metadata-fold-enter-active,.metadata-fold-leave-active'));
  await page.reload();await page.getByLabel('模型类别',{exact:true}).waitFor();
  await page.setViewportSize({width:1400,height:985});await reset('examples');
  assert(await row('temperature').locator('.model-type code').innerText()==='double','type label is not concise');
  assert(await row('temperature').locator('.model-example').innerText()==='示例：21.5','numeric format example is missing');
  assert(await row('enabled').locator('.model-example').innerText()==='示例：false','false mapping is lost');
  assert(await row('mode').locator('.model-example').innerText()==='示例：0','zero enum is lost');
  for(const id of ['mapping','choices','items','legacy','payload'])assert(await row(id).locator('.model-example').count()===0,`${id}: invented example`);
  assert((await row('mapping').innerText()).includes('映射'),'incomplete boolean lacks a configuration hint');
  assert((await row('items').innerText()).includes('每项'),'incomplete array lacks a configuration hint');
  assert(await row('legacy').locator('.model-type code').innerText()==='legacy-type','unknown type identifier was hidden');
  const type=row('temperature').locator('.model-type .model-cell-value');
  await type.focus();await page.getByRole('tooltip').waitFor();
  const details=await page.getByRole('tooltip').innerText();
  assert(details.includes('double(')&&details.includes('2')&&details.includes('21.5'),'keyboard tooltip lacks full type, precision or example');
  await page.getByLabel('搜索名称、标识或分组',{exact:true}).focus();
  await row('payload').locator('.model-type .model-cell-value').focus();
  await page.getByRole('tooltip').filter({hasText:'"count":21'}).waitFor();
  await page.getByLabel('搜索名称、标识或分组',{exact:true}).focus();
  await page.mouse.move(0,0);
  for(const hint of await page.getByRole('tooltip').all())await hint.waitFor({state:'hidden'});
  results.push('short identifiers, complete keyboard hints, false/zero mappings and honest incomplete states');

  const layouts=[];
  for(const width of [320,390,736,1400,1920])for(const language of ['zh','en','ja']){
    await page.setViewportSize({width,height:985});await choose('语言',language);
    await page.waitForFunction(()=>document.documentElement.scrollWidth<=innerWidth+1);
    for(const id of ['temperature','enabled','mode']){
      const value=row(id).locator('.model-type .model-cell-value');
      assert(await value.evaluate(node=>node.scrollWidth<=node.clientWidth+1),`${language}/${width}: short type truncated`);
    }
    const boxes=await page.locator('.model-row').evaluateAll(nodes=>nodes.map(node=>{const box=node.getBoundingClientRect();return {width:box.width,height:box.height};}));
    assert(Math.max(...boxes.map(box=>box.width))-Math.min(...boxes.map(box=>box.width))<2,`${language}/${width}: card widths differ`);
    assert(boxes.every(box=>box.height<=192),`${language}/${width}: summary is oversized`);
    assert(await row('longMode').locator('.model-example').evaluate(node=>node.clientHeight<=40),`${language}/${width}: long example takes more than two lines`);
    layouts.push({width,language,cardWidth:Math.round(boxes[0].width)});
  }
  results.push({layouts});
  await page.setViewportSize({width:1400,height:985});await choose('语言','zh');
  await page.screenshot({path:'/Users/zhouhao/IdeaProjects/cloud.jetlinks/runtime-ui/output/playwright/thing-model-type-examples-1400.png'});

  await reset('empty');await choose('模型类别','functions');await choose('场景','incomplete');
  await page.locator('.signature-argument').first().click();
  const popup=page.getByRole('dialog');await popup.waitFor();await settle();
  const current=popup.locator('.metadata-field.is-current-field');
  assert(await current.count()===1,'more than one field is emphasized');
  assert(await current.getByRole('textbox',{name:'名称',exact:true}).isVisible()&&await current.getByRole('textbox',{name:'标识',exact:true}).isVisible(),'identity fields are missing');
  assert(await current.locator('.metadata-identity-type [aria-label="数据类型"]').count()>0,'accessible type label is missing');
  assert(!/请选择数据类型.*请选择数据类型/.test(await current.innerText()),'duplicate type prompt remains');
  await current.getByRole('textbox',{name:'名称',exact:true}).press('ControlOrMeta+s');
  await page.getByText('请检查未完成的字段',{exact:true}).waitFor();
  await page.screenshot({path:'/Users/zhouhao/IdeaProjects/cloud.jetlinks/runtime-ui/output/playwright/thing-model-type-missing-1400.png'});
  results.push('name/id/type sections remain identifiable with a missing type and validation errors');
  assert(errors.length===0,errors.join('\n'));
  return {results,errors};
}
