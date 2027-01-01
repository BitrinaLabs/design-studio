// node surface-check.mjs · actual WebMCP, frames and capture on a disposable board.
import assert from 'node:assert/strict'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {play} from './fixtures/ui.mjs'
import {launch} from './browser-check.mjs'
import {initialize} from './workspace.mjs'
import {serve} from './server.mjs'
import {addAtlas} from './fixtures/atlas.mjs'

const root=mkdtempSync(resolve('.studio-test-surfaces-')),lab=initialize(root,true)
let server,browser,p
const errors=[]
const context=()=>p.locator('#view').evaluate(el=>JSON.parse(el.dataset.context))
const press=(label,scope='body')=>p.locator(scope).getByRole('button',{name:label,exact:true}).press('Enter')
const escape=()=>p.keyboard.press('Escape')
const open=async hash=>p.goto('http://localhost:'+server.address().port+'/#'+hash)
const frame=()=>p.frameLocator('#desk .deskPane:not([hidden]) iframe').first()
const inspect=()=>studio({action:'inspect'})
const act=async(action,options={})=>studio({action,token:(await inspect()).token,...options})
async function studio(input){
  const result=await p.webmcp.callTool('studio_workspace',input)
  if(result.isError)throw Error(result.content[0].text)
  return JSON.parse(result.content[0].text)
}
async function gallery(project){
  await open(project+':ideas')
  await p.waitForFunction(id=>{
    const ctx=JSON.parse(document.querySelector('#view').dataset.context||'{}')
    return ctx.project===id&&ctx.exploration?.items.length===6
  },project)
  const {items}=await inspect()
  return [items[1].file,items[4].file]
}
async function comparison(){
  const pair=await gallery('film')
  await act('compare',{items:pair,goal:'review'})
  for(const name of [/Изменить/,/16:20/,/Продолжить/])await frame().getByRole('button',{name}).click()
  await p.waitForFunction(()=>{
    const point=JSON.parse(document.querySelector('#view').dataset.context).workspace?.items[0].waypoint
    return point?.goal==='review'&&point.detail.startsWith('16:20')
  })
  const back=await act('back')
  assert.deepEqual(back.selection,pair)
  assert.deepEqual(back.visible,[])
  const ctx=await context()
  assert.deepEqual(ctx.exploration.history,[])
  assert.deepEqual(ctx.approved,[])
  writeFileSync(join(lab.dir,'view.json'),JSON.stringify(ctx))
  const {stdout}=await promisify(execFile)(process.execPath,[resolve('capture.mjs'),'more','Ещё три','view.json'],{cwd:lab.dir})
  const capture=JSON.parse(stdout)
  assert.equal(capture.action,'explore')
  assert.deepEqual(capture.sources,[])
  const resume=p.getByRole('button',{name:'Сравнить 2',exact:true})
  const details=['16:20 · Зал 1 · 450 ₽','18:40 · Зал 2 · 590 ₽']
  const description=()=>resume.getAttribute('title')
  for(const detail of details)assert((await description()).includes(detail))
  assert(await resume.evaluate(n=>n.scrollWidth<=n.clientWidth+1))
  await resume.press('Enter')
  await p.locator('#desk[open]').waitFor()
  assert.deepEqual((await inspect()).items.map(v=>v.waypoint.detail),details)
  await press('Поменять стороны','#desk')
  await escape()
  assert.deepEqual((await inspect()).selection,pair.toReversed())
  assert.match(await description(),/№5.*18:40.*№2.*16:20/)
  await p.keyboard.press('4')
  const active=(await context()).active
  await resume.press('Enter')
  await p.locator('#desk[open]').waitFor()
  assert.deepEqual((await inspect()).items.map(v=>v.originPosition),[5,2])
  await act('back')
  assert.equal((await context()).active,active)
  assert(await p.locator('article.chosen').evaluate(n=>{
    const box=n.getBoundingClientRect(),area=n.closest('#view').getBoundingClientRect()
    return box.top>=area.top-1&&box.bottom<=area.bottom+1
  }))
  await p.click('article.chosen .options')
  await press('Сценарий','#options')
  await p.locator('#desk[open]').waitFor()
  // Inspect right after a keyboard shortcut, while example frames may still
  // be loading. The token must describe the verified path, just like journey.
  const path=await inspect()
  assert.deepEqual(path.path.map(step=>step.waypoint?.goal),['sessions','choice','review'])
  assert.equal((await context()).workspace.path.length,3)
  assert.equal(await p.locator('#desk').getByRole('button',{name:/В список/}).count(),0)
  await studio({action:'back',token:path.token})
  await act('favorites')
  assert.deepEqual((await inspect()).selection,[])
  assert(await resume.isHidden())
  const atlas=await gallery('atlas')
  const before=await act('compare',{items:atlas})
  const field=()=>frame().getByLabel('Поиск прогулок')
  await field().fill('Мой ввод')
  assert.equal((await inspect()).items[0].changedByUser,true)
  assert.equal((await context()).workspace.items[0].changedByUser,true)
  await assert.rejects(studio({action:'back',token:before.token}),/изменился/)
  assert.equal((await inspect()).view,'compare')
  await act('back')
  assert(!JSON.stringify(await context()).includes('Мой ввод'))
  await resume.press('Enter')
  assert.equal(await field().inputValue(),'Мой ввод')
  await act('back')
}
async function transfer(path,existing){
  await open('atlas:'+existing)
  await p.waitForFunction(()=>JSON.parse(document.querySelector('#view').dataset.context).visible[0]?.state==='Прогулки')
  await play(p)
  await p.frameLocator('article.live iframe').getByLabel('Поиск прогулок').fill('Личные данные')
  await p.waitForFunction(()=>JSON.parse(document.querySelector('#view').dataset.context).visible[0].state===null)
  await p.click('article.chosen .options')
  assert(await p.locator('#options').getByText('Сценарий',{exact:true}).isHidden())
  await press('В список','#options')
  await p.click('article.chosen .options')
  await press('Убрать из списка','#options')
  assert.deepEqual((await context()).approved,[])
  await p.click('article.chosen .options')
  await press('В список','#options')
  await p.click('#approved')
  assert.equal(await p.locator('#steps section').count(),1)
  await escape()
  await open('atlas:'+path[0])
  await p.waitForFunction(id=>JSON.parse(document.querySelector('#view').dataset.context).active===id,path[0])
  await p.click('article.chosen .options')
  await press('Сценарий','#options')
  await p.locator('#desk[open]').waitFor()
  assert.deepEqual((await inspect()).items.map(v=>v.file),path)
  assert.deepEqual((await context()).approved.map(v=>v.file),[existing])
  await p.locator('.deskCopy button:enabled').waitFor()
  await press('В список · 3','#desk')
  await p.locator('#handoff[open]').waitFor()
  assert.equal(await p.locator('#steps section').count(),4)
  const {approved,handoff}=await act('handoff')
  assert.deepEqual(approved.map(v=>v.file),[existing,...path])
  assert(!JSON.stringify(handoff).includes('Личные данные'))
  assert.deepEqual(handoff.items.slice(2).map(v=>v.transition.status),['linked','linked'])
  assert.deepEqual(approved.slice(1).map(v=>v.atApproval.state),path.map(()=>'Прогулки'))
  assert(await p.locator('#draft').isHidden())
  // Restore a partial path around existing anchors. Keep independent screens,
  // their positions and the previously recorded states intact.
  for(const removed of [1,0,2]){
    await press('Исключить · '+path[removed],'#handoff')
    assert.deepEqual((await context()).approved.map(v=>v.file),[existing,...path.filter((_,i)=>i!==removed)])
    await escape()
    await press('В список · 3','#desk')
    await p.locator('#handoff[open]').waitFor()
    assert.deepEqual((await context()).approved,approved)
  }
  // Deliberately changing the order must still be respected.
  await p.locator('#steps [title="Выше"]').last().press('Enter')
  await press('Исключить · '+path[0],'#handoff')
  await escape()
  await press('В список · 3','#desk')
  assert.deepEqual((await context()).approved.map(v=>v.file),[existing,path[0],path[2],path[1]])
  assert.equal((await context()).handoff.status,'conflict')
  await p.locator('#steps [title="Выше"]').last().press('Enter')
  await escape()
  await press('Список · 4','#desk')
  assert.deepEqual((await context()).approved,approved)
  await escape()
  await escape()
  // Read immediately after the prototype changes, without waiting for #view.
  await act('flow',{items:path,step:3})
  await frame().locator('#primary').click()
  assert.equal(await frame().locator('h2:visible').innerText(),'Путь вдоль реки')
  const walk=await inspect()
  assert.equal(walk.items[2].waypoint.goal,'walk')
  assert.equal((await context()).visible[0].state,'Путь вдоль реки')
  await frame().locator('#back').click()
  assert.equal(await frame().locator('h1:visible').innerText(),'Прогулки')
  await assert.rejects(studio({action:'handoff',token:walk.token}),/изменился/)
  assert.equal((await inspect()).items[2].waypoint.goal,null)
  assert.equal((await context()).visible[0].state,'Прогулки')
  await act('back')
}
try{
  await addAtlas(lab.dir)
  const file=join(lab.dir,'board/board.json')
  const book=JSON.parse(readFileSync(file))
  const atlas=book.projects.find(p=>p.id==='atlas')
  const variants=atlas.rounds.flatMap(r=>r.variants),path=variants.slice(0,3).map(v=>v.file)
  for(const i of [1,2]){
    delete variants[i].parent
    variants[i].previousScreen=path[i-1]
    variants[i].route=[{...atlas.route[0],goal:'walk'}]
  }
  delete atlas.route
  writeFileSync(file,JSON.stringify(book))
  process.env.STUDIO_PORT='0'
  server=await serve(lab)
  browser=await launch(undefined,['--enable-features=WebMCP'])
  for(const width of [319,1366]){
    p=await browser.newPage({viewport:{width,height:width===319?640:900},colorScheme:width===319?'dark':'light',reducedMotion:'reduce'})
    p.setDefaultTimeout(7500)
    p.on('pageerror',e=>errors.push(e.message))
    await comparison()
    await transfer(path,variants.at(-1).file)
    await p.close()
    console.log(width,'· возврат к сравнению, ручной ввод, прежний выбор и три самостоятельных экрана')
  }
  assert.deepEqual(errors,[])
}finally{
  await browser?.close()
  server?.close()
  rmSync(root,{recursive:true,force:true})
}
