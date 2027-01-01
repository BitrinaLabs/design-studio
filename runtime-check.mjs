// Standalone proof on shipped fixtures. No board, profile or live server.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {launch} from './browser-check.mjs'
import {inspect} from './board/audit.js'
import {makeDirection,readKit,variants} from './board/directions.js'
import {indexProject} from './board/model.js'
import {validateRoute} from './board/manifest.js'
import {instrument,render} from './board/render.js'
import {sandbox} from './board/sandbox.js'
import {waypoints} from './board/waypoints.js'

const read=path=>readFileSync(path,'utf8')
const project=JSON.parse(read('examples/board/board.json')).projects.find(p=>p.example==='film')
const kit=await readKit(project,read('examples/board/ideas/film.html'))
const items=await Promise.all(variants(kit).map(key=>makeDirection(kit,key)))
for(const item of indexProject(project).items.values())items.push({...item,html:read('examples/board/'+item.file)})
const base=items[1]
for(const height of [52,56]){
  const recipe={renderer:3,root:base.file,rootRecipe:base.recipe}
  items.push({file:'film/edit-'+height+'.html',recipe,root:base.file,editable:base.editable,
    parent:height===52?base.file:items.at(-1).file,html:render(base.html,base,{primary:{height}})})
}
const browser=await launch()
const p=await browser.newPage({viewport:{width:950,height:900}})
const errors=[]
p.on('pageerror',err=>errors.push(err.message))
p.setDefaultTimeout(4000)
const frame=p.frameLocator('iframe')
const reach=goal=>p.evaluate(goal=>window.reach(row,goal,example),goal)
const state=()=>p.evaluate(()=>row.waypoint)
async function wait(goal,detail){
  await p.waitForFunction(([goal,detail])=>row.waypoint?.goal===goal&&
    (detail===undefined||row.waypoint.detail===detail),[goal,detail])
}
async function mount({html,...item},example,options={},hidden=false){
  const nonce=crypto.randomUUID()
  const srcdoc=sandbox(instrument(html,item,nonce,{interactive:true,example,...options}))
  await p.evaluate(({item,example,srcdoc,nonce,hidden})=>{
    const frame=document.createElement('iframe')
    frame.setAttribute('sandbox','allow-scripts')
    frame.width=390
    frame.height=740
    frame.hidden=hidden
    frame.srcdoc=srcdoc
    window.example=example
    window.row={frame,nonce,item,escapes:0,log:[]}
    document.body.replaceChildren(frame)
  },{item,example,nonce,srcdoc,hidden})
}
try{
  await p.route('http://localhost/',route=>route.fulfill({body:'<!doctype html><body></body>',contentType:'text/html'}))
  await p.route('http://localhost/waypoints.js',route=>route.fulfill({body:read('board/waypoints.js'),contentType:'text/javascript'}))
  await p.goto('http://localhost/')
  await p.evaluate(async()=>{
    const {reach,readWaypoint}=await import('./waypoints.js')
    window.reach=reach
    addEventListener('message',e=>{
      if(e.source!==row.frame.contentWindow||e.data?.nonce!==row.nonce)return
      if(e.data.escape)row.escapes++
      row.log.push(e.data)
      const state=readWaypoint(e,row,example)
      if(state)row.waypoint=state
    })
  })
  const evening='18:40 · Зал 2 · 590 ₽',early='16:20 · Зал 1 · 450 ₽'
  for(const item of items){
    try{
      assert.deepEqual(waypoints(item,'film').map(s=>s.goal),['sessions','choice','review'])
      await mount(item,'film')
      await wait('sessions')
      assert(await frame.getByText('21:10',{exact:true}).evaluate(el=>{
        const n=el.closest('label,button')
        return n.disabled||n.control.disabled
      }))
      const result=await reach('review')
      assert.deepEqual(result,{goal:'review',name:'Сводка',detail:evening,manual:false})
      const summary=frame.locator('#summary:visible,#review:visible,section.summary:visible,dialog[open]')
      assert.match(await summary.innerText(),/18:40/)
      await frame.getByRole('button',{name:/Изменить/}).click()
      await wait('choice',evening)
      await frame.locator('button,label').filter({hasText:'16:20'}).click()
      await wait('choice',early)
      assert.deepEqual(await reach('review'),{goal:'review',name:'Сводка',detail:early,manual:true})
      assert.match(await summary.innerText(),/16:20/)
      assert.match(await summary.innerText(),/450\s*₽/)
      assert.equal((await reach('review')).detail,early)
      await assert.rejects(reach('sessions'),/текущим выбором/)
      await assert.rejects(reach('purchase'),/не описан/)
      assert.equal((await reach('choice')).detail,early)
      await frame.getByRole('button',{name:/Продолжить/}).click()
      await wait('review',early)
      await p.keyboard.press('Escape')
      if(await frame.locator('dialog').count()){
        await wait('choice',early)
        assert.equal(await p.evaluate(()=>row.escapes),0)
        await p.keyboard.press('Escape')
      }
      await p.waitForFunction(()=>row.escapes===1)
    }catch(error){
      console.error(item.file,await state(),await frame.locator('body').innerText())
      throw error
    }
  }
  console.log('Лента ·',items.length,'версий · запуск, отказ, оба сеанса, возврат, ручной проход и Escape')
  await mount(base,'film')
  await p.evaluate(()=>row.frame.hidden=true)
  await assert.rejects(reach('review'),/Откройте макет/)
  await p.evaluate(()=>{row.frame.hidden=false;row.frame.style.visibility='hidden';row.frame.inert=true})
  assert.equal((await reach('review')).detail,evening)
  await p.evaluate(()=>{row.frame.style.visibility='';row.frame.inert=false})
  assert.match(await frame.locator('.summary').innerText(),/18:40/)
  // Like a newly opened background step, fully loaded before its first layout.
  await mount(base,'film',{route:waypoints(base,'film').at(-1).route},true)
  await frame.locator('#go').waitFor({state:'attached'})
  await p.frames()[1].waitForLoadState('load')
  assert.equal(await p.frames()[1].evaluate(()=>document.documentElement.getClientRects().length),0)
  await p.evaluate(()=>row.frame.hidden=false)
  await wait('review',evening)
  assert(!await p.evaluate(()=>row.log.some(e=>e.failure)))
  await mount(items[4],'film',{route:waypoints(items[4],'film').at(-1).route})
  await wait('review',evening)
  assert(await frame.locator('.summary').isVisible())
  await mount(base,'film')
  await wait('sessions')
  const valid=await p.evaluate(async()=>{
    const {readWaypoint}=await import('./waypoints.js')
    return [
      [window,row.nonce,{goal:'review',slot:0,manual:true}],
      [row.frame.contentWindow,'wrong',{goal:'review',slot:0,manual:true}],
      [row.frame.contentWindow,row.nonce,{goal:'review',slot:2,manual:true}],
      [row.frame.contentWindow,row.nonce,{goal:'purchase',slot:1,manual:true}],
      [row.frame.contentWindow,row.nonce,{goal:'review',slot:0,manual:true,detail:'Отправить'}]
    ].map(([source,nonce,waypoint])=>readWaypoint({source,data:{nonce,waypoint}},row,example))
  })
  assert.deepEqual(valid,[undefined,undefined,undefined,undefined,{goal:'review',name:'Сводка',detail:early,manual:true}])
  await p.evaluate(()=>row.frame.contentWindow.postMessage({nonce:'wrong',desk:'reach',request:'wrong',goal:'review'},'*'))
  await p.frames()[1].evaluate(()=>new Promise(resolve=>requestAnimationFrame(resolve)))
  assert(await frame.locator('#go').isDisabled())
  await frame.locator('[data-slot="0"]').click()
  await wait('choice',early)
  const trail=await p.evaluate(()=>row.log.at(-1).trail)
  await mount(base,'film',{trail})
  assert.equal((await reach('review')).detail,early)
  assert(await p.evaluate(()=>row.log.filter(s=>s.waypoint).every(s=>s.trail.length>0)))
  await p.frames()[1].locator('#sum').evaluate(el=>el.textContent='590 ₽')
  await wait(null)
  await assert.rejects(reach('review'),/текущим выбором/)
  assert.match(await frame.locator('.summary').innerText(),/16:20/)
  console.log('Скрытый кадр, отдельная копия, проверка источника, nonce, данных и восстановление выбора')
  const steps=JSON.parse(read('workshop.json')).slice(0,3)
  const review={...steps[2],goal:'review',shows:[
    {within:'.bill h2',text:'Проверьте запись'},{within:'.big',text:'12 марта, 10:00'},{within:'.total b:last-child',text:'4 800 ₽'}
  ]}
  const kitA={html:read('fixtures/workshop/mobile-A.html'),route:[steps[0],steps[1],review]}
  const kitB={html:read('fixtures/workshop/mobile-B.html'),route:[{...steps[1],disabled:'#prev'},review]}
  for(const item of [kitA,kitB]){
    validateRoute(item.route)
    await mount(item)
    assert.equal((await reach('review')).detail,'Проверьте запись · 12 марта, 10:00 · 4 800 ₽')
    assert.equal(await frame.locator('.bill h2').innerText(),'Проверьте запись')
    assert.equal(await frame.locator('.big').innerText(),'12 марта, 10:00')
    await frame.locator('#back').click()
    await wait(null)
    await assert.rejects(reach('review'),/текущим выбором/)
    assert(await frame.locator('#review').isVisible())
  }
  await mount(kitA)
  await frame.locator('#s0').click()
  await frame.locator('#n2').click()
  await frame.locator('#review').click()
  await wait('review')
  assert((await state()).manual)
  await frame.locator('#confirm').click()
  await wait(null)
  assert.equal(await frame.locator('.bill h2').innerText(),'Вы записаны')
  await mount({...kitA,route:steps})
  assert.deepEqual(waypoints({file:'film/unknown.html'},'film'),[])
  await assert.rejects(reach('review'),/не описан/)
  await mount({...kitA,route:[{...review,click:'#s2'}]})
  await assert.rejects(reach('review'),/текущим выбором/)
  assert(await frame.locator('#s2').isDisabled())
  await mount({...kitA,route:[{...steps[0],goal:'pick'}, {...review,within:'.total',shows:undefined,text:'2 400 ₽'}]})
  await assert.rejects(reach('review'),/текущим выбором/)
  await wait(null)
  assert.equal(await frame.locator('.bill h2').innerText(),'Проверьте запись')
  const wrong={...review,shows:[{within:'.total b:last-child',text:'800 ₽'}]}
  await mount({...kitA,route:[steps[0],steps[1],wrong]})
  await assert.rejects(reach('review'),/текущим выбором/)
  await wait(null)
  await mount(kitA)
  await frame.locator('#s0').waitFor()
  const audit=await p.frames()[1].evaluate(inspect,{project:'custom',width:390,route:[steps[0],steps[1],wrong]})
  assert(audit.errors.some(s=>s.includes('данные не совпадают')))
  assert.throws(()=>validateRoute([review,review]),/уникальный/)
  assert.throws(()=>validateRoute([{...review,goal:'https://example.org'}]),/ключ/)
  assert.throws(()=>validateRoute([{...review,shows:[{}]}]),/область/)
  console.log('Мастерская · сводка после трёх и двух действий, ручной путь, запрет, отсутствующая и неверная цели')
  const seat={goal:'seat',name:'Место',click:'#next',text:'7Б',within:'output',
    shows:[{within:'output',text:'Место 7Б'}]}
  const shown={route:[seat],html:'<html><body><output>Место 7Б</output>'+
    '<button id="next" onclick="document.querySelector(\'output\').textContent=\'Место 6Б\'">Изменить</button></body></html>'}
  await mount(shown)
  await wait('seat','Место 7Б')
  assert.equal((await reach('seat')).detail,'Место 7Б')
  assert.equal(await frame.locator('output').innerText(),'Место 7Б')
  await frame.locator('#next').click()
  await wait(null)
  assert.equal(await frame.locator('output').innerText(),'Место 6Б')
  await mount({...shown,route:[{...seat,shows:undefined}]})
  await wait(null)
  await mount({...shown,route:[seat,{...seat,goal:'ticket'}]})
  await wait(null)
  console.log('Начальное состояние · распознаётся только однозначное совпадение всех условий')
  const form={route:[{goal:'review',name:'Сводка',click:'button',within:'h2',text:'Готово'}],
    html:'<html><body><input oninput="document.querySelector(\'output\').textContent=this.value"><output></output><button onclick="document.querySelector(\'h2\').hidden=false">Далее</button><h2 hidden>Готово</h2></body></html>'}
  await mount(form)
  await frame.locator('input').fill('Личные данные')
  await p.keyboard.press('Escape')
  await assert.rejects(reach('review'),/текущим выбором/)
  assert.equal(await frame.locator('input').inputValue(),'Личные данные')
  assert(await frame.locator('h2').isHidden())
  assert.equal(await p.evaluate(()=>row.escapes),0)
  assert(!JSON.stringify(await p.evaluate(()=>row.log)).includes('Личные данные'))
  await mount({html:form.html})
  await p.waitForFunction(()=>row.log.some(e=>e.changedByUser===false))
  await frame.locator('input').fill('Только в форме')
  await p.waitForFunction(()=>row.log.some(e=>e.changedByUser===true))
  assert(!JSON.stringify(await p.evaluate(()=>row.log)).includes('Только в форме'))
  await mount({route:[{click:'#start',name:'Подготовка',within:'h1',text:'Можно'},
    {...form.route[0],click:'#next'}],
    html:'<html><body><button id="start" onclick="this.hidden=true;document.querySelector(\'input\').hidden=false">Начать</button>'+
      '<input hidden oninput="document.querySelector(\'h1\').textContent=\'Можно\'"><h1>Проверяем</h1>'+
      '<button id="next" onclick="document.querySelector(\'h2\').hidden=false">Далее</button><h2 hidden>Готово</h2></body></html>'})
  const stopped=assert.rejects(reach('review'),/текущим выбором/)
  await frame.locator('input').fill('Личные данные')
  await stopped
  assert(await frame.locator('h2').isHidden())
  assert.equal(await frame.locator('input').inputValue(),'Личные данные')
  assert.deepEqual(errors,[])
  console.log('Ввод сохранён в кадре и отсутствует в сообщениях')
}finally{await browser.close()}
