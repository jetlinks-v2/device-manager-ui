async page=>{
  const assert=(value,message)=>{if(!value)throw new Error(message)},results=[],errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.reload();await page.getByLabel('模型类别',{exact:true}).waitFor();
  const choose=(label,value)=>page.getByLabel(label,{exact:true}).selectOption(value);
  const frame=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(resolve)));
  const measure=card=>card.evaluate(node=>{
    const box=selector=>{const element=node.querySelector(selector),rect=element.getBoundingClientRect();return {x:rect.x,y:rect.y,width:rect.width,height:rect.height}};
    return {input:box('.function-signature-name'),mode:box('.model-function-mode'),panel:box('.model-panel')};
  });
  for(const width of [320,390,736,1400,1920])for(const language of ['zh','en','ja'])for(const index of [0,1]){
    await page.setViewportSize({width,height:985});
    await choose('场景','empty');await choose('模型类别','functions');await choose('语言',language);await choose('场景','product');
    const card=page.locator('.model-item').nth(index);
    await card.locator('.model-configure').click();
    await page.mouse.move(0,0);
    const input=card.locator('.function-signature-name input');await input.waitFor();
    await card.locator('.model-name-primary input').fill('');
    await input.fill('');await frame();
    const initial=await measure(card),placeholder=await input.getAttribute('placeholder');
    assert(await input.getAttribute('aria-label'),`${language}/${width}: identifier lacks an accessible name`);
    assert(await input.evaluate((node,text)=>{const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');ctx.font=getComputedStyle(node).font;return ctx.measureText(text).width<=node.clientWidth;},placeholder),`${language}/${width}: empty identifier placeholder is clipped`);
    assert(Math.abs(initial.input.height-28)<1,`${language}/${width}: identifier height differs from signature controls`);
    for(const value of ['a','123123','StartPushStreaming','A'.repeat(64),'']){
      await input.fill(value);await frame();
      const current=await measure(card);
      assert(Math.abs(initial.input.width-current.input.width)<1,`${language}/${width}: typing resized the identifier`);
      assert(Math.abs(initial.mode.x-current.mode.x)<1&&Math.abs(initial.mode.y-current.mode.y)<1,`${language}/${width}: typing moved the return mode`);
      assert(Math.abs(initial.panel.y-current.panel.y)<1,`${language}/${width}: typing moved lower content`);
    }
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),`${language}/${width}: page overflow`);
    results.push({width,language,parameters:index===0?1:0,inputWidth:Math.round(initial.input.width),lowerContentShift:0});
    if(language==='zh'&&index===1&&[390,1400].includes(width))await page.screenshot({path:`/Users/zhouhao/IdeaProjects/cloud.jetlinks/runtime-ui/output/playwright/thing-model-signature-empty-${width}.png`});
  }
  await page.setViewportSize({width:320,height:985});
  const card=page.locator('.model-item').last(),input=card.locator('.function-signature-name input');
  await input.fill('A'.repeat(64));await card.locator('.model-configure').click();await card.locator('.model-configure').click();
  await input.waitFor();await frame();const longInitial=await measure(card);
  await input.fill('');await frame();const cleared=await measure(card);
  assert(Math.abs(longInitial.input.width-cleared.input.width)<1&&Math.abs(longInitial.panel.y-cleared.panel.y)<1,'clearing an initially long identifier reflows its edit session');
  results.push({initialIdentifierLength:64,width:320,lowerContentShift:0});
  assert(errors.length===0,errors.join('\n'));
  return {results,errors};
}
