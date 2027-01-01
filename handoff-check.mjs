// node handoff-check.mjs · only a disposable workspace, never a product checkout.
import assert from 'node:assert/strict'
import {mkdtempSync,mkdirSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {initialize} from './workspace.mjs'
import {serve} from './server.mjs'
import {launch} from './browser-check.mjs'
import {sourceVersions} from './board/design.js'

const root=mkdtempSync(resolve('.studio-test-handoff-')),workspace=initialize(root,true)
const out=resolve('evidence/handoff')
const file=path=>join(workspace.dir,path)
const json=path=>JSON.parse(readFileSync(file(path)))
const put=(path,data)=>writeFileSync(file(path),typeof data==='string'?data:JSON.stringify(data))
const cli=async(...args)=>(await promisify(execFile)(process.execPath,['studio.mjs',...args,'--project',root])).stdout
const capture=async(view,...args)=>{
  put('view.json',view)
  const result=JSON.parse(await cli('capture','build','Реализуй эти три','view.json',...args))
  const task=json(result.snapshot)
  assert.deepEqual(result.sources.map(v=>v.file),view.approved.map(v=>v.file))
  assert.equal(result.status,view.handoff.status)
  assert.deepEqual(task.view.approved,view.approved)
  return {...result,task}
}
const calendar='film/lake-C.html',ticket='film/park-B.html',third='film/park-C.html'
const river=['boat','seat','window','ticket'].map(k=>'river/'+k+'.html')
const binding='src/ui/Fare.tsx',rule='При возврате оставить выбранный рейс.'
const decision={approach:'Места у окна',reason:'Видно, какие кресла свободны.',facts:'Место 7Б на верхней палубе.'}
const customer='Личный номер 999',note='Комментарий для проверки',draft='Текст черновика'
const errors=[]
let p,browser,server,url
const state=()=>p.locator('#view').evaluate(el=>JSON.parse(el.dataset.context))
const hit=selector=>p.locator(selector).click()
const pick=(parent,name)=>p.locator(parent).getByRole('button',{name,exact:true}).click()
const menu=async name=>{
  if(name==='Порядок передачи')return hit('#approved')
  if(name==='Править')return hit('#props')
  if(name==='Объединить'){
    await hit('#desk .deskBar [data-icon=more]')
    return pick('#options','Объединить 2')
  }
  if(['Система проекта','Черновики'].includes(name)){await hit('#more');return pick('#menu',name)}
  await hit('article.chosen .options')
  if(name!=='Действия с экраном')await pick('#options',name)
}
const play=async()=>{
  if(await p.locator('article.live').count())return
  await hit('article.chosen .play')
  await hit('#launch button:first-of-type')
}
const esc=()=>p.keyboard.press('Escape')
const live=()=>p.frameLocator('article.live iframe')
async function studio(action,token,extra){
  const result=await p.webmcp.callTool('studio_workspace',{action,...token&&{token},...extra})
  if(result.isError)throw Error(result.content[0].text)
  return JSON.parse(result.content[0].text)
}
const inspect=()=>studio('inspect')
async function readHandoff(){
  const view=await state(),s=await inspect()
  const result=await studio('handoff',s.token)
  assert.deepEqual(s.approved,view.approved)
  assert.deepEqual(result.approved,s.approved)
  assert.deepEqual(result.handoff,view.handoff)
  assert.equal((await inspect()).token,s.token)
  assert.deepEqual(await state(),view)
  return result
}
async function fresh(width,theme='light'){
  await p?.close()
  p=await browser.newPage({viewport:{width,height:830},colorScheme:theme,reducedMotion:'reduce'})
  p.setDefaultTimeout(7500)
  p.on('pageerror',e=>errors.push(e.message))
}
async function wait(file){
  await p.waitForFunction(f=>{
    const v=JSON.parse(document.querySelector('#view').dataset.context||'{}')
    return v.mode==='board'&&v.active===f&&v.visible[0].hash&&v.visible[0].branch.every(s=>s.hash)
  },file)
}
async function open(f){
  await p.goto(url+'#'+f.split('/')[0]+':'+f)
  await wait(f)
}
async function mark(f){
  if(f)await open(f)
  const before=await inspect()
  await menu('Действия с экраном')
  await pick('#options','В список')
  assert.notEqual((await inspect()).token,before.token)
  await assert.rejects(studio('handoff',before.token),/изменился/)
}
async function shot(name,selector='#handoff'){
  await p.mouse.move(1,1)
  await p.screenshot({path:join(out,name+'.png')})
  assert(await p.locator(selector).evaluate(el=>el.clientWidth>=el.scrollWidth),name)
  if(selector==='#handoff')assert(await p.locator('#build').evaluate(el=>{
    const {x,y,width,height}=el.getBoundingClientRect()
    return x>=0&&y>=0&&x+width<=innerWidth&&y+height<=innerHeight&&el.contains(document.elementFromPoint(x+width/2,y+height/2))
  }),name)
}
async function alternatives(){
  await fresh(319,'dark')
  await p.setViewportSize({width:319,height:640})
  await open(calendar)
  await assert.rejects(capture(await state()),/нет версий/)
  for(const name of [calendar,ticket,third])await mark(name)
  await menu('Порядок передачи')
  const before=await inspect()
  await p.locator('#steps [title="Выше"]').nth(1).press('Enter')
  assert(await p.locator('#steps button:focus').count())
  await assert.rejects(studio('handoff',before.token),/изменился/)
  const after=await readHandoff()
  assert.equal(after.handoff.status,'separate')
  assert.match(await p.innerText('#warnings'),/отдельные экраны/)
  const files=after.approved.map(r=>r.file)
  assert.deepEqual(files,[ticket,calendar,third])
  const view=await state()
  const {snapshot,task}=await capture(view)
  assert.equal(task.status,'separate')
  await assert.rejects(capture(view,'--pick=1'),/--pick/)
  await assert.rejects(capture({...view,studio:'other'}),/другой копии/)
  await assert.rejects(capture({...view,approved:view.approved.toReversed()}),/Порядок/)
  await assert.rejects(studio('handoff',after.token,{items:[third]}),/токен/)
  await shot('independent-319')
  await hit('#build')
  await p.fill('#product','apps/cinema')
  await p.fill('#prompt',draft)
  await p.waitForSelector('#copy:enabled')
  const text=await p.textContent('#message')
  assert(text.indexOf(ticket)<text.indexOf(calendar)&&text.indexOf(calendar)<text.indexOf(third))
  assert(text.includes('отдельные экраны'))
  await esc()
  await menu('Порядок передачи')
  const token=(await inspect()).token
  await hit('#steps [title="Исключить · '+ticket+'"]')
  const next=await readHandoff()
  assert.notEqual(next.token,token)
  assert.deepEqual(next.approved.map(v=>v.file),[calendar,third])
  await esc()
  await menu('Черновики')
  await p.locator('#options').getByRole('button',{name:/Реализация/}).click()
  assert(await p.isDisabled('#copy'))
  assert.match(await p.innerText('#problem'),/порядок/)
  await esc()
  await p.reload()
  await wait(third)
  assert.deepEqual((await inspect()).approved,next.approved)
  assert.deepEqual(json(snapshot),task)
}
async function seedRiver(){
  const book=json('board/board.json')
  const variants=['Рейс','Место','Место рядом с панорамным окном на верхней палубе','Билет'].map((name,i)=>{
    const text=['Рейс 18:40 выбран','Место 5А выбрано','Место 7Б выбрано','Вернуться к ряду 5'][i]
    put('board/'+river[i],'<html lang="ru"><body><h1>'+name+'</h1><input><button onclick="this.textContent=\''+text+'\'">Выбрать</button></body></html>')
    return {name,file:river[i],idea:name,route:[{name:i===3?'Изменить место':'Выбрать',click:'button',text}]}
  })
  variants[1].previousScreen=river[0]
  variants[2].parent=river[1]
  variants[2].decision=decision
  variants[2].route[0].goal='seat'
  variants[3].previousScreen=river[1]
  book.projects.push({id:'river',title:'Река',brief:'Купить билет на катер',width:390,narrow:360,height:580,
    design:{required:[rule],tokens:{'Цвет кресла':'#19553d'},components:[['Цена',binding,'fare','Передать сумму в рублях']]},
    rounds:[{name:'Прогулка',variants}]})
  put('candidate.json',book)
  await cli('check','candidate.json','--browser','--publish')
}
async function path(){
  await fresh(377)
  await mark(river[0])
  await open(river[2])
  // The new revision takes the place of its original. It inherits the
  // incoming step but has no ticket pointing at this particular revision.
  const inherited=await studio('journey',(await inspect()).token,{items:[river[2]]})
  assert.deepEqual(inherited.items.map(r=>r.file),[river[0],river[2]])
  assert.deepEqual(inherited.path.map(r=>r.file),[river[0],river[2]])
  assert.equal(await p.locator('#desk .deskCopy button').innerText(),'В список · 2')
  await studio('back',(await inspect()).token)
  assert.equal((await state()).active,river[2])
  await play()
  await live().locator('input').fill(customer)
  await hit('#pinNote')
  await p.locator('article.live .cover').click({position:{x:120,y:150}})
  await p.fill('#comment',note)
  await hit('#saveNote')
  await mark()
  await mark(river[3])
  const {handoff}=await readHandoff()
  assert.equal(handoff.status,'conflict')
  assert.deepEqual(handoff.items.map(v=>v.transition.status),['start','linked','version'])
  const mismatch=handoff.items[2].transition.message
  assert(mismatch.includes('5А')&&mismatch.includes('7Б'))
  await menu('Порядок передачи')
  await shot('conflict-377')
  await p.locator('#steps summary').nth(1).click()
  for(const field of [binding,rule,'сумму в рублях','7Б',river[2],handoff.items[1].hash])
    assert((await p.innerText('#steps')).includes(field),field)
  const checkDetails=async selector=>{
    const text=await p.innerText(selector)
    for(const field of [...Object.values(decision),'Цвет кресла','#19553d',river[0],river[1]])assert(text.includes(field),field)
    assert.doesNotMatch(text,/\{"|\[object Object\]/)
  }
  await checkDetails('#steps section:nth-child(2) details')
  await shot('details-377')
  await hit('#build')
  await p.fill('#product','apps/river')
  await p.fill('#prompt',draft)
  const message=await p.textContent('#message')
  for(const field of [rule,binding,'5А','7Б','Вернуться к ряду 5','Уточни'])assert(message.includes(field),field)
  assert(!message.includes(note))
  await p.locator('#sources input[type="checkbox"]').check()
  assert((await p.textContent('#message')).includes(note))
  await p.locator('#constraints>details>summary').nth(1).click()
  await checkDetails('#constraints>details:nth-of-type(2)')
  assert.deepEqual(handoff.items[1].decision,decision)
  assert.equal(handoff.items[1].steps[0].goal,'seat')
  const checked=await readHandoff(),frozen=await capture(await state())
  for(const field of [customer,note,draft,'apps/river'])assert(!JSON.stringify([checked,frozen]).includes(field),field)
  await shot('form-377','#draft')
  await esc()
  await menu('Порядок передачи')
  await hit('#steps [title="Исключить · '+river[2]+'"]')
  assert.equal((await readHandoff()).handoff.items[1].transition.status,'missing')
  await esc()
  await mark(river[1])
  await menu('Порядок передачи')
  assert.equal((await readHandoff()).handoff.items[1].transition.status,'order')
  await p.locator('#steps [title="Выше"]').last().click()
  assert.equal((await readHandoff()).handoff.status,'linked')
  await p.setViewportSize({width:720,height:830})
  await shot('linked-720')
  await esc()
  await open(river[2])
  const view=await state()
  assert.equal((await capture(view)).status,'linked')
  const source='board/'+river[1],code=readFileSync(file(source),'utf8')
  put(source,code+'\n')
  await assert.rejects(studio('handoff',(await inspect()).token),/seat.html/)
  await assert.rejects(capture(view),/seat.html/)
  await menu('Порядок передачи')
  await p.waitForSelector('#build:disabled')
  await esc()
  rmSync(file(source))
  await assert.rejects(capture(view),/seat.html/)
  put(source,code)
}
async function saveVersion(){
  await hit('#saveVersion')
  await p.waitForSelector('#results[open]')
  await esc()
  const {active:file,mode}=await state()
  if(mode==='compare')await open(file)
  else await wait(file)
  return file
}
async function edit(gap){
  await menu('Править')
  await p.selectOption('#layer','times')
  await p.locator('#inspector').getByLabel('Интервал',{exact:true}).fill(String(gap))
  await p.fill('#versionName','Расстояние '+gap+' px')
  return saveVersion()
}
async function local(){
  await fresh(1366)
  await open(ticket)
  const ref=await edit(13)
  await open(ticket)
  const donor=await edit(7)
  await p.keyboard.press('Shift+1')
  await p.waitForFunction(()=>JSON.parse(document.querySelector('#view').dataset.context).mode==='board')
  for(const [i,f] of [calendar,donor,ref].entries())
    await p.locator('article[data-file="'+f+'"] .name').click({modifiers:i?['Shift']:[]})
  await p.getByRole('button',{name:'Объединить',exact:true}).click()
  await p.getByLabel('Роль · Расстояние 13 px').selectOption('reference')
  await hit('#preview')
  const merged=await saveVersion(),last=await edit(9)
  const choose=async i=>{
    await live().locator('.session').nth(i).click()
    await live().locator('.action').click()
    await p.waitForFunction(time=>JSON.parse(document.querySelector('#view').dataset.context).visible[0].state==='Сводка · '+time,
      i?'18:40':'16:20')
  }
  await play()
  await choose(1)
  await mark()
  const approved=(await state()).approved
  await live().locator('.action').click()
  await choose(0)
  const result=await readHandoff()
  assert.deepEqual(result.approved,approved)
  const step=result.handoff.items[0]
  assert.equal(step.atApproval.waypoint.detail,'18:40 · Зал 2 · 590 ₽')
  assert.equal(step.current.waypoint.detail,'16:20 · Зал 1 · 450 ₽')
  await open(third)
  await menu('Порядок передачи')
  const text=await p.innerText('#steps')
  assert.match(text,/При отметке.*18:40/)
  assert.match(text,/Сейчас.*16:20/)
  await shot('local-1366')
  await hit('#steps section>details>summary')
  const conditions=await p.innerText('#steps section>details')
  for(const field of ['Деталь',donor,'Ориентир',ref,step.branch[1].sources[1].note])assert(conditions.includes(field),field)
  await shot('sources-1366')
  await hit('#build')
  assert.equal(await p.locator('#sources input').first().inputValue(),'Сводка · 18:40')
  const message=await p.textContent('#message')
  for(const field of [donor,ref,merged,last,'18:40','16:20'])assert(message.includes(field),field)
  await esc()
  await p.goto(url+'#film:ideas/all')
  await p.waitForFunction(()=>JSON.parse(document.querySelector('#view').dataset.context).exploration?.items.length===6)
  await p.reload()
  await p.waitForFunction(()=>JSON.parse(document.querySelector('#view').dataset.context||'{}').handoff?.items[0]?.hash)
  const gallery=await state()
  assert.deepEqual(gallery.approved,approved)
  assert.equal(gallery.mode,'ideas')
  assert.deepEqual((await readHandoff()).approved,approved)
  const {task}=await capture(gallery)
  const versions=sourceVersions(task.view.handoff.items[0]).filter(v=>v.recipe)
  assert.deepEqual(versions.map(v=>v.file),[donor,ref,merged,last])
  assert.deepEqual(versions[2].sources.map(s=>s.role),['base','detail','reference'])
  assert.deepEqual(task.sources.map(v=>v.file),[last])
  for(const v of versions){
    put('recipe.json',v.recipe)
    assert((await cli('materialize','recipe.json')).includes(v.hash))
  }
  const bad=structuredClone(gallery)
  bad.handoff.items[0].localDetails[0].recipe.hash='0'.repeat(64)
  await assert.rejects(capture(bad),/рецепт/)
  put('board/'+donor,'<html>Подмена</html>')
  await assert.rejects(capture(gallery),/Путь занят/)
  await open(third)
  const download=p.waitForEvent('download')
  await menu('Система проекта')
  await pick('#catalog','Экспорт проекта')
  const backup=JSON.parse(readFileSync(await (await download).path()))
  for(const legacy of [false,true]){
    await fresh(319,'dark')
    await open(calendar)
    if(legacy)delete backup.approvedStates
    await p.setInputFiles('#import',{name:'backup.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(backup))})
    await wait(last)
    const loaded=(await readHandoff()).approved[0]
    assert.equal(loaded.hash,step.hash)
    assert.equal(loaded.atApproval?.state,legacy?undefined:'Сводка · 18:40')
  }
}
try{
  mkdirSync(out,{recursive:true})
  mkdirSync(file('board/river'))
  await seedRiver()
  server=await serve(workspace)
  url='http://localhost:'+server.address().port+'/'
  browser=await launch(undefined,['--enable-features=WebMCP'])
  await alternatives()
  console.log('Порядок, токены, независимые экраны и старый черновик проверены.')
  await path()
  console.log('Проверены связь с другой версией, пропуск, порядок, компоненты, приватность и изменение исходника.')
  await local()
  console.log('Состояния, скрытые правки, локальный источник детали, рецепты и прежний экспорт проверены.')
  assert.deepEqual(errors,[])
}catch(error){
  if(p&&!p.isClosed())await p.screenshot({path:join(out,'handoff-failure.png')})
  if(errors.length)console.error(errors)
  throw error
}finally{
  await browser?.close()
  server?.close()
  rmSync(root,{recursive:true,force:true})
}
