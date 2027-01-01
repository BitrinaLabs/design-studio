// node memory-check.mjs · disposable workspace and fresh browser profiles.
import assert from 'node:assert/strict'
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,rmSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {spawn,spawnSync} from 'node:child_process'
import {createInterface} from 'node:readline'
import {initialize} from './workspace.mjs'
import {launch} from './browser-check.mjs'
import {addAtlas,atlas,directions} from './fixtures/atlas.mjs'
import {readKit,renderDirection} from './board/directions.js'
import {sourceVersions} from './board/design.js'

const root=mkdtempSync(resolve('.studio-test-memory-')),lab=initialize(root,true).dir
const out=resolve('evidence/memory')
const json=file=>JSON.parse(readFileSync(join(lab,file)))
const put=(file,data)=>writeFileSync(join(lab,file),typeof data==='string'?data:JSON.stringify(data))
const run=(script,args,view)=>spawnSync(process.execPath,[resolve(script+'.mjs'),...args],{
  cwd:lab,encoding:'utf8',input:view&&JSON.stringify(view)})
function ok(r){
  assert.equal(r.status,0,r.stderr+'\n'+r.stdout)
  return r.stdout
}
const capture=(view,action,...args)=>{
  const intent=action==='merge'?'Возьми второй, навигацию из пятого, остальное сохрани':'Продолжи эту версию'
  const {snapshot}=JSON.parse(ok(run('capture',[action,intent,...args],view)))
  return {snapshot,task:json(snapshot)}
}
const merged='atlas/merged.html',note='Навигация · кнопка возврата again'
const rule='Оставить возврат по одной кнопке',binding='app/ui/Button.tsx',use='Передать идентификатор прогулки'
const address='Секретное значение поля',comment='Общая пометка предка'
const legacy='atlas/round-03-status.html',other='atlas/round-02-columns.html'
const errors=[]
let p,browser,server,url
const state=()=>p.locator('#view').evaluate(el=>JSON.parse(el.dataset.context))
const wait=async file=>{
  await p.waitForFunction(f=>{
    const s=JSON.parse(document.querySelector('#view').dataset.context||'{}')
    return s.mode==='board'&&s.active===f&&s.visible[0].branch.every(v=>v.hash)
  },file)
  return (await state()).visible[0]
}
const open=async file=>{await p.goto(url+'#atlas:'+file);return wait(file)}
const hit=s=>p.locator(s).click()
const pick=(parent,name)=>p.locator(parent).getByRole('button',{name,exact:true}).click()
const more=async name=>{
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
async function edit(part,label,value,name){
  const before=(await state()).active
  await more('Править')
  await p.selectOption('#layer',part)
  await p.locator('#inspector').getByLabel(label,{exact:true}).fill(value)
  await p.fill('#versionName',name)
  await hit('#saveVersion')
  await p.waitForFunction(()=>document.querySelector('#results').open||
    (!document.querySelector('#saveVersion').disabled&&document.querySelector('#editChecks').innerText))
  assert(await p.isVisible('#results'),await p.innerText('#editChecks'))
  await esc()
  const file=(await state()).active
  assert.notEqual(file,before)
  return wait(file)
}
async function publish(){
  await p.goto(url+'#atlas:ideas')
  await p.waitForFunction(()=>JSON.parse(document.querySelector('#view').dataset.context||'{}').exploration?.items.length===6)
  for(let i=0;i<4;i++){
    const n=(await state()).exploration.seen.length
    await hit('#nextIdeas')
    await p.waitForFunction(n=>JSON.parse(document.querySelector('#view').dataset.context).exploration.seen.length>n,n)
  }
  await p.keyboard.press('3')
  await hit('article.chosen .star')
  const view=await state(),[,{file:base},liked,,{file:detail}]=view.exploration.items
  const {snapshot,task}=capture(view,'merge','--pick=2,5')
  assert.deepEqual(task.sources.map(s=>[s.file,s.role]),[[base,'base'],[detail,'detail']])
  const tool=async input=>{
    const result=await p.webmcp.callTool('studio_workspace',input)
    assert(!result.isError,result.content[0].text)
    return JSON.parse(result.content[0].text)
  }
  const {token}=await tool({action:'inspect'})
  const receipt=await tool({action:'ackTask',token,snapshot})
  assert.deepEqual(receipt,{status:'acknowledged',project:'atlas',action:'merge',target:base,hash:task.hash,count:1})
  assert.match(await p.innerText('#toast'),/Codex принял задание/)
  assert.equal(task.sources[1].note,undefined)
  assert.deepEqual(task.explored.filter(s=>s.liked).map(s=>s.key),[liked.key])
  assert.deepEqual(task.view.approved,[])
  for(const s of task.prepared){
    put('recipe.json',s.recipe)
    ok(run('materialize',['recipe.json']))
  }
  const kit=await readKit(atlas,directions)
  assert.deepEqual(task.prepared.map(s=>s.recipe.key),['list.ride.row.all','price.nearest.row.again'])
  put('board/'+merged,renderDirection(kit,'list.ride.row.again'))
  const candidate=json('board/board.json'),project=candidate.projects.find(v=>v.id===atlas.id)
  const result={file:merged,name:'Возврат к прогулкам',idea:'Вернуться с маршрута к списку одним нажатием.',
    editable:task.prepared[0].editable,route:project.route,parent:base,sources:task.sources,tradeoff:'Нужен контекст маршрута.',
    decision:{approach:'Список с повторным выбором',reason:'Выбрать другую прогулку.',facts:'Северная набережная, утро.'}}
  project.rounds.push({name:'Источники',variants:task.prepared},{name:'Перенос',variants:[result]})
  const publish=()=>{
    put('candidate.json',candidate)
    return run('check',['candidate.json','--task='+snapshot,'--browser','--publish'])
  }
  const failed=publish()
  assert.notEqual(failed.status,0)
  assert.match(failed.stderr,/note/)
  result.sources[1].note=note
  ok(publish())
  await p.reload()
  return {base,detail}
}
async function check(width,{base,detail}){
  await open(merged)
  await play()
  await hit('#pinNote')
  await p.locator('article.live .cover').click({position:{x:120,y:150}})
  await p.fill('#comment',comment)
  await hit('#saveNote')
  await more('Система проекта')
  await p.locator('#catalog input').nth(0).fill('Обратный переход')
  await p.locator('#catalog input').nth(1).fill(rule)
  let frozen
  for(const [label,expected] of [['Подтвердить решение',true],['Отозвать',false],['Отменить отзыв',true]]){
    await pick('#catalog',label)
    const view=await state()
    assert.equal(view.visible[0].context.join().includes(rule),expected)
    const {snapshot,task}=capture(view,'edit')
    frozen??=snapshot
    assert.equal(task.view.visible[0].context.join().includes(rule),expected)
    assert(json(frozen).view.visible[0].context.join().includes(rule))
  }
  await esc()
  const first=await edit('action','Радиус','16','Скруглённая кнопка')
  const last=await edit('title','Кегль','36','Крупный заголовок')
  assert.equal(last.steps[0].goal,'walk')
  await play()
  assert.equal(await live().locator('#primary').evaluate(el=>getComputedStyle(el).borderRadius),'16px')
  assert.equal(await live().locator('h1').evaluate(el=>getComputedStyle(el).fontSize),'36px')
  await live().locator('#primary').click()
  assert.equal(await live().locator('#back').innerText(),'again')
  await p.waitForFunction(()=>JSON.parse(document.querySelector('#view').dataset.context).visible[0].waypoint?.goal==='walk')
  const viewed=(await state()).visible[0]
  assert.deepEqual(viewed.waypoint,{goal:'walk',name:'Маршрут',detail:'Путь вдоль реки',manual:true})
  assert.deepEqual(viewed.branch.map(v=>v.file),[base,merged,first.file,last.file])
  assert.deepEqual(viewed.branch[1].sources.map(s=>[s.file,s.role,s.note]),[[base,'base',undefined],[detail,'detail',note]])
  assert.equal(viewed.branch[2].recipe.hash,first.hash)
  assert.equal(viewed.parent,first.file)
  assert(!JSON.stringify(viewed).includes(comment))
  await more('Действия с экраном')
  await pick('#options','В список')
  const approved=(await state()).approved
  assert.deepEqual(approved.map(x=>x.file),[last.file])
  await more('Порядок передачи')
  await hit('#build')
  const message=await p.textContent('#message')
  for(const text of [note,detail,first.hash,last.hash,rule,binding,use,'Путь вдоль реки'])assert(message.includes(text),text)
  assert(!message.includes(comment))
  await esc()
  for(const file of [base,detail,merged]){
    await more('О версии')
    const info=await p.innerText('.versionInfo')
    for(const text of [rule,note,'Радиус 16','Кегль 36','Выбрано для реализации'])assert(info.includes(text),text)
    assert(await p.locator('#commands').evaluate(n=>n.scrollWidth<=n.clientWidth))
    if(file===base){
      await p.screenshot({path:join(out,'version-'+width+'.png')})
      await hit('.versionInfo summary')
      const conditions=await p.innerText('.versionInfo details')
      for(const text of [last.file,last.hash,binding,use])assert(conditions.includes(text),text)
      assert(await p.locator('#commands').evaluate(n=>n.scrollWidth<=n.clientWidth))
      await hit('.versionInfo summary')
    }
    await p.locator('.versionInfo button[title="'+file+'"]').press('Enter')
    await p.waitForFunction(f=>JSON.parse(document.querySelector('#view').dataset.context).active===f,file)
    const source=await state()
    assert.equal(source.visible[0].context.join().includes(rule),file===merged)
    assert.deepEqual(source.approved,approved)
    await pick('#desk','Назад')
    const restored=await wait(last.file)
    assert.deepEqual(restored.branch,viewed.branch)
    assert.deepEqual(restored.waypoint,viewed.waypoint)
  }
  await live().locator('#back').click()
  await live().locator('input').fill(address)
  await p.waitForFunction(()=>JSON.parse(document.querySelector('#view').dataset.context).visible[0].state===null)
  assert(!JSON.stringify(await state()).includes(address))
  const old=await open(legacy)
  assert(!old.context.join().includes(rule))
  await more('О версии')
  assert((await p.innerText('.versionInfo')).includes('Деталь не уточнена'))
  await esc()
  const sibling=await open(other)
  assert.equal(sibling.previousScreen,legacy)
  assert.equal(sibling.parent,undefined)
  assert(!sibling.context.join().includes(rule))
  await open(last.file)
  const returned=await state()
  assert.equal(capture(returned,'previous').task.target,other)
  assert.equal(returned.visible[0].parent,first.file)
  assert.deepEqual(returned.approved,approved)
  await p.goto(url+'#atlas:board')
  await p.waitForFunction(()=>JSON.parse(document.querySelector('#view').dataset.context).canvas?.items.length)
  const gallery=await state(),rows=gallery.canvas.items
  const n=rows.findIndex(s=>s.file===last.file)
  assert.deepEqual(rows[n].branch,viewed.branch)
  assert.deepEqual(rows[n].context,viewed.context)
  for(const action of ['edit','screen','merge']){
    const pick=action==='merge'?[n+1,rows.findIndex(s=>s.file===detail)+1]:[n+1]
    const {task}=capture(gallery,action,'--pick='+pick.join(','))
    assert.equal(task.target,last.file)
    assert.deepEqual(task.view.visible[0].branch,viewed.branch)
    assert.deepEqual(task.view.visible[0].context,viewed.context)
  }
  const path='board/'+detail,original=readFileSync(join(lab,path),'utf8')
  try{
    put(path,original+'\n')
    const changed=run('capture',['edit','Измени заголовок','--pick='+(n+1)],gallery)
    assert.notEqual(changed.status,0)
    assert(changed.stderr.includes(detail))
  }finally{put(path,original)}
  console.log(width,'· перенос, две версии, правила, передача, возврат, другая ветка и галерея')
}
async function localDonor(){
  const calendar='film/lake-C.html'
  await p.goto(url+'#film:film/park-B.html')
  await wait('film/park-B.html')
  const donor=await edit('times','Интервал','7','Билеты с интервалом')
  await p.goto(url+'#film:'+calendar+'+'+donor.file)
  await p.waitForSelector('#desk[open]')
  await more('Объединить')
  await hit('#preview')
  await hit('#saveVersion')
  await p.waitForSelector('#results')
  await esc()
  await wait((await state()).active)
  const liveView=await state()
  // An old snapshot could name the donor without its recipe. Keep the donor
  // mandatory and point to a fresh capture from the intact browser profile.
  const legacyView=structuredClone(liveView)
  delete legacyView.visible[0].localDetails
  const stale=run('capture',['edit','Сохранить навигацию'],legacyView)
  assert.notEqual(stale.status,0)
  assert(stale.stderr.includes(donor.file))
  assert.match(stale.stderr,/свежий снимок.*экспорт/)
  const {snapshot,task}=capture(liveView,'screen')
  const result=task.view.visible[0]
  assert.deepEqual(result.branch.map(v=>v.file),[calendar,result.file])
  assert.deepEqual(result.localDetails.map(v=>v.file),[donor.file])
  const variants=sourceVersions(result).filter(v=>v.recipe).map(v=>{
    put('recipe.json',v.recipe)
    assert(ok(run('materialize',['recipe.json'])).includes(v.hash))
    return {...v.recipe,...v}
  })
  const candidate=json('board/board.json')
  const next={file:'film/next.html',name:'Проверка',idea:'Уточнить сеанс',previousScreen:result.file,
    decision:{approach:'Подтверждение',reason:'Сверка времени',facts:'18:40'},tradeoff:'Дополнительный шаг',
    route:[{name:'Дальше',click:'button',text:'Сеанс выбран'}]}
  put('board/'+next.file,'<html><body><button onclick="this.textContent=\'Сеанс выбран\'">Подтвердить 18:40</button></body></html>')
  candidate.projects.find(v=>v.id==='film').rounds.push(...variants.map(v=>({name:v.name,variants:[v]})),{name:next.name,variants:[next]})
  const gate=()=>{put('next.json',candidate);return run('check',['next.json','--task='+snapshot])}
  ok(gate())
  variants.at(-1).sources.pop()
  const lost=gate()
  assert.notEqual(lost.status,0)
  assert.match(lost.stderr,/источник детали/)
  console.log('Локальный источник детали восстановлен отдельно. Потеря связи отклонена.')
}
async function retitledFilm(){
  const file='film/lake-C.html'
  await p.goto(url+'#film:'+file)
  await wait(file)
  const changed=await edit('title','Текст','Южный ветер','Другое название фильма')
  const selection=async expected=>{
    await p.waitForFunction(()=>JSON.parse(document.querySelector('#view').dataset.context).visible[0]?.waypoint?.manual)
    const item=(await state()).visible[0]
    assert.equal(item.file,changed.file)
    assert.equal(item.state,expected)
    // Saving a choice does not certify the facts of the original film.
    assert.equal(item.waypoint.goal,null)
    assert.equal(await live().locator('h1').innerText(),'Южный ветер')
  }
  await play()
  await live().locator('.session').filter({hasText:'16:20'}).click()
  await selection('Выбрано 16:20')
  for(let i=0;i<2;i++){
    await p.reload()
    await wait(changed.file)
    await play()
    await selection('Выбрано 16:20')
    assert.match(await live().locator('.action').innerText(),/16:20.*450/)
  }
  await live().locator('.action').click()
  await p.waitForFunction(()=>JSON.parse(document.querySelector('#view').dataset.context).visible[0].state==='Сводка · 16:20')
  await p.reload()
  await wait(changed.file)
    await play()
  await selection('Сводка · 16:20')
  assert.match(await live().locator('#summary').innerText(),/450/)
  console.log('Изменённый заголовок · выбор и сводка сохраняются, исходная цель не подтверждается')
}
async function savedIdea(){
  await p.goto(url+'#film:ideas')
  await p.waitForSelector('article:not([hidden]) iframe[srcdoc]')
  await p.keyboard.press('1')
  await hit('article.chosen .options')
  await pick('#options','Сохранить версию')
  await p.waitForFunction(()=>JSON.parse(document.querySelector('#view').dataset.context).visible[0]?.trace?.parts.length)
  const saved=(await state()).visible[0]
  await p.goto(url+'#film:'+saved.file)
  const shown=await wait(saved.file)
  assert.equal(shown.file,saved.file)
  assert.equal(shown.hash,saved.hash)
  assert.deepEqual(shown.trace,saved.trace)
  assert.deepEqual(shown.branch,saved.branch)
}
try{
  mkdirSync(out,{recursive:true})
  await addAtlas(lab)
  const book=json('board/board.json'),project=book.projects.find(v=>v.id===atlas.id),items=project.rounds.flatMap(r=>r.variants)
  book.active=project.id
  project.design={required:[],tokens:{},components:[['Переход',binding,'action',use]]}
  Object.assign(project.route[0],{goal:'walk',shows:[{within:'#detail h2',text:'Путь вдоль реки'}]})
  items.find(v=>v.file===legacy).sources=[{file:items[0].file,role:'base'},{file:items[2].file,role:'detail'}]
  const sibling=items.find(v=>v.file===other)
  delete sibling.parent
  Object.assign(sibling,{previousScreen:legacy,route:project.route})
  put('board/board.json',book)
  server=spawn(process.execPath,['studio.mjs','start',root],{
    env:{...process.env,STUDIO_PORT:'0'},stdio:['ignore','pipe','inherit']})
  for await(const line of createInterface({input:server.stdout}))if(line.startsWith('http://localhost:')){url=line;break}
  assert(url)
  browser=await launch(undefined,['--enable-features=WebMCP'])
  let pair
  for(const width of [1366,319]){
    p=await browser.newPage({viewport:{width,height:812},colorScheme:width===319?'dark':'light',reducedMotion:'reduce'})
    p.on('pageerror',e=>errors.push(e.message))
    p.setDefaultTimeout(7500)
    pair??=await publish()
    await check(width,pair)
    if(width===1366){
      await retitledFilm()
      await localDonor()
    }
    await savedIdea()
    await p.close()
  }
  assert.deepEqual(errors,[])
}catch(error){
  if(p&&!p.isClosed())await p.screenshot({path:join(out,'failure.png')})
  throw error
}finally{
  await browser?.close()
  server?.kill()
  rmSync(root,{recursive:true,force:true})
}
