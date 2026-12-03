async page=>{
  const assert=(value,message)=>{if(!value)throw new Error(message)},errors=[],requests=[],results=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.routeWebSocket(/localhost:9200/,socket=>{const server=socket.connectToServer();server.onMessage(message=>{try{if(['full-reload','update'].includes(JSON.parse(String(message)).type))return}catch{}socket.send(message)})});
  const schema=[{name:'协议选项',properties:[{property:'timeout',name:'等待时长',description:'等待调用结果的时间，单位毫秒。',type:{type:'int'}}]}];let failures=0;
  await page.route(/\/device\/product\/thing-model-preview\/config-metadata\//,async route=>{
    requests.push(route.request().url());
    await route.fulfill({json:route.request().url().includes('/function/retry/')&&failures++===0?{success:false,status:500,message:'模拟定义读取失败'}:{success:true,status:200,result:schema}});
  });
  await page.reload();await page.getByLabel('模型类别',{exact:true}).waitFor();
  const choose=(label,value)=>page.getByLabel(label,{exact:true}).selectOption(value);
  const reset=async(scenario='product')=>{await choose('场景','empty');await choose('语言','zh');await choose('模型类别','functions');await choose('场景',scenario)};
  const frame=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(resolve)));
  const card=()=>page.locator('.model-item').first(),description=()=>card().locator('.model-description-editor');
  const input=()=>card().locator('.function-signature-name input');
  const expanded=()=>card().getAttribute('class').then(value=>value.split(' ').includes('is-active'));
  await page.setViewportSize({width:1400,height:985});await reset('dynamic');
  await card().locator('.model-configure').click();await page.mouse.move(0,0);
  const timeout=()=>card().getByRole('spinbutton',{name:'等待时长',exact:true});await timeout().waitFor();
  assert(await card().locator('.metadata-layer-enter:visible').count()===0,'duplicate parameter/return entry remains');
  await timeout().fill('99');await input().focus();await frame();
  const initial=await description().boundingBox(),before=requests.length;
  for(const value of ['', 't','te','test','StartPushStreaming','A'.repeat(64)]){
    await input().fill(value);await frame();
    assert(requests.length===before,'a keystroke reloaded dynamic settings');
    assert(await timeout().inputValue()==='99','typing reset the settings draft');
    assert(Math.abs((await description().boundingBox()).y-initial.y)<1,'typing moved the description');
  }
  await input().fill('test');const refreshed=page.waitForResponse(response=>response.url().includes('/function/test/object'));
  await input().press('Tab');await refreshed;await frame();
  assert(requests.length===before+1,'identifier acceptance did not refresh exactly once');
  assert(await timeout().inputValue()==='99','refresh reset the settings draft');
  await input().focus();await input().fill('retry');await input().press('Tab');
  await card().getByText('模拟定义读取失败',{exact:true}).waitFor();
  assert(await timeout().inputValue()==='99','failed refresh reset the settings draft');
  await card().getByRole('button',{name:'重试',exact:true}).click();
  await card().getByText('模拟定义读取失败',{exact:true}).waitFor({state:'hidden'});
  assert(await timeout().inputValue()==='99','retry reset the settings draft');
  results.push('production editor and dynamic settings preserve description position and unapplied drafts while typing');

  await card().locator('.model-function-mode .ant-select-selector').click();
  const menu=()=>page.locator('.ant-select-dropdown:visible');await menu().waitFor();
  assert(await menu().locator('.select-option__icon').count()===2,'return candidates lack icons');
  assert(await menu().getByText('本次调用直接返回结果',{exact:true}).isVisible(),'sync explanation missing');
  assert(await menu().getByText('设备稍后回复执行结果',{exact:true}).isVisible(),'async explanation missing');
  for(const value of ['异步返回','同步返回']){
    if(!await menu().count())await card().locator('.model-function-mode .ant-select-selector').click();
    await menu().getByText(value,{exact:true}).click();await menu().waitFor({state:'hidden'});await frame();
    assert(await expanded(),'return selection exited the card editor');
    assert(await timeout().inputValue()==='99','return selection lost the settings draft');
    assert(!await card().locator('.model-function-mode').innerText().then(text=>text.includes('本次调用直接返回结果')||text.includes('设备稍后回复执行结果')),'option explanation occupies the collapsed value');
  }
  const beforePopup=await description().boundingBox();
  await card().locator('.signature-argument button').first().click();await page.getByRole('dialog').waitFor();await frame();
  assert(await expanded(),'opening a parameter collapsed the card');
  assert(Math.abs((await description().boundingBox()).y-beforePopup.y)<1,'opening a parameter moved the description');
  const field=page.getByRole('dialog').getByRole('textbox',{name:'名称',exact:true});await field.fill('目标值');
  await page.getByRole('dialog').getByRole('button',{name:'收起编辑',exact:true}).click();await frame();
  assert(await expanded(),'closing the parameter collapsed the card');
  await card().locator('.signature-return').click();await page.getByRole('dialog').waitFor();
  assert(await expanded(),'opening the result collapsed the card');
  await page.getByRole('dialog').getByRole('button',{name:'收起编辑',exact:true}).click();
  results.push('rich return choices, parameter/result popovers and closing retain the whole-card editor');
  await page.screenshot({path:'/Users/zhouhao/IdeaProjects/cloud.jetlinks/runtime-ui/output/playwright/thing-model-unified-editor-1400.png'});

  const layouts=[];
  for(const width of [320,390,736,1400,1920])for(const language of ['zh','en','ja']){
    await reset();await choose('语言',language);await page.setViewportSize({width,height:985});
    await card().locator('.model-configure').click();await page.mouse.move(0,0);
    await input().fill('');await frame();const position=await description().boundingBox();
    await input().fill('A'.repeat(64));await frame();
    assert(Math.abs((await description().boundingBox()).y-position.y)<1,`${width}/${language}: identifier moved the description`);
    await card().locator('.model-function-mode .ant-select-selector').click();await menu().waitFor();
    const menuBox=await menu().boundingBox();assert(menuBox.x>=-1&&menuBox.x+menuBox.width<=width+1,`${width}/${language}: candidates exceed viewport`);
    const beforeMode=await description().boundingBox();
    await menu().locator('.ant-select-item-option-content').first().click();await menu().waitFor({state:'hidden'});await frame();assert(await expanded(),`${width}/${language}: return choice closed card`);
    assert(Math.abs((await description().boundingBox()).y-beforeMode.y)<1,`${width}/${language}: return choice moved the description`);
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),`${width}/${language}: page overflow`);
    layouts.push({width,language});
    if(width===390&&language==='zh')await page.screenshot({path:'/Users/zhouhao/IdeaProjects/cloud.jetlinks/runtime-ui/output/playwright/thing-model-unified-editor-390.png'});
  }
  results.push({layouts});assert(errors.length===0,errors.join('\n'));return {results,requests:requests.length,errors};
}
