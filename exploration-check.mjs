import {launch} from './browser-check.mjs'
import {readFileSync as read,writeFileSync as write,mkdirSync,cpSync,mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {spawnSync} from 'node:child_process'
import {strict as assert} from 'node:assert'
import {digest} from './board/design.js'

const [url,dir]=process.argv.slice(2)
assert(/^http:\/\/localhost:(?!48761)\d+\/$/.test(url||'')&&dir,'Запустите копию через STUDIO_PORT и укажите папку снимков')
mkdirSync(dir,{recursive:true})
const root=mkdtempSync(join(tmpdir(),'studio-rounds-'))
const lab=join(root,'.design-studio')
for(const f of ['board','published.json','workspace.json','.gitignore','.studio'])cpSync(f,join(lab,f),{recursive:true})
const b=await launch(),report={},errors=[]
const state=p=>p.locator('#view').evaluate(n=>JSON.parse(n.dataset.context))
const log=(k,v)=>{report[k]=v;console.log(k,JSON.stringify(v));write(dir+'/journey.json',JSON.stringify(report,null,2))}
const command=(args,options={})=>{
  const r=spawnSync(process.execPath,[join(import.meta.dirname,args[0]),...args.slice(1)],{encoding:'utf8',...options})
  assert.equal(r.status,0,r.stderr+' '+r.stdout)
  return r.stdout
}
function capture(data,action,intent,...flags){
  const res=JSON.parse(command(['capture.mjs',action,intent,...flags],{input:JSON.stringify(data)}))
  return JSON.parse(read(res.snapshot))
}
async function replay(v){
  write(join(lab,'recipe.json'),JSON.stringify(v.recipe))
  command(['materialize.mjs','recipe.json'],{cwd:lab})
  assert.equal(await digest(read(join(lab,'board',v.file),'utf8')),v.hash)
}
let p
async function start(width=741,project='atlas',route='ideas'){
  p=await b.newPage({viewport:{width,height:width<=400?812:989},colorScheme:[741,476,1440].includes(width)?'dark':'light',reducedMotion:'reduce'})
  p.setDefaultTimeout(10500)
  p.on('pageerror',err=>errors.push(err.message))
  await p.goto(url+'#'+project+':'+route)
  if(route==='ideas')await ready()
}
const ready=()=>p.waitForFunction(()=>document.querySelectorAll('#explorer .idea-cell:not([hidden])').length>0&&JSON.parse(document.querySelector('#view').dataset.context||'{}').exploration?.items?.length)
const ctx=async()=>{await ready();return state(p)}
const keys=async()=> (await ctx()).exploration.items.map(t=>t.key)
const hit=(s)=>p.locator(s).click()
const button=name=>p.locator('#explorer').getByRole('button',{name,exact:true}).click()
const tile=(n,part)=>p.locator('.idea-cell:visible').nth(n-1).locator(part).click()
const at=n=>tile(n,'.open-choice')
const pin=n=>tile(n,'.favorite')
const branch=async n=>{
  const prev=await keys()
  const key=prev[n-1]
  await tile(n,'.deepen')
  await p.waitForFunction(k=>JSON.parse(document.querySelector('#view').dataset.context).exploration?.base?.key===k,key)
  assert.equal((await ctx()).visible[0].key,key)
}
const shot=async label=>{
  await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))
  await p.screenshot({path:dir+'/'+label+'.png'})
}
const frame=()=>p.frameLocator('.idea-cell:visible iframe')
const esc=()=>p.keyboard.press('Escape')
async function fit(label){
  const over=await p.evaluate(()=>[...document.querySelectorAll('#explorer .idea-bar,#explorer .idea-mixer,#explorer .idea-intro,#explorer .idea-canvas,#explorer .idea-caption')].filter(n=>n.offsetWidth&&n.scrollWidth>n.clientWidth+1).map(n=>n.className+' '+n.scrollWidth+'/'+n.clientWidth))
  assert.deepEqual(over,[],label+' · '+over)
}
async function saved(){
  await hit('.save-choice')
  await p.waitForFunction(()=>document.querySelector('#explorer').hidden||
    document.querySelector('.idea-status').textContent&&!document.querySelector('.idea-status').innerText.includes('Проверяю'))
  if(!await p.isHidden('#explorer'))assert.fail(await p.textContent('.idea-status'))
  await p.locator('article.live iframe[srcdoc]').waitFor()
  await p.waitForFunction(()=>!!JSON.parse(document.querySelector('#view').dataset.context).visible[0]?.hash)
  const snap=await state(p)
  assert.equal(snap.visible[0].recipe.renderer,4)
  await replay(snap.visible[0])
  if(await p.isVisible('#toast'))await hit('#toast [data-icon=close]')
  return snap
}
try{
  for(const w of [741,377,476,762,893,964,1280,1440]){
    await start(w)
    const home=await keys()
    assert.equal(new Set(home).size,6)
    await fit('Галерея '+w)
    await shot('ideas-'+w)
    await pin(1);await pin(3)
    await at(1)
    await fit('Один вариант '+w)
    const search=frame().getByLabel('Поиск прогулок')
    await search.fill('набережная')
    await button('Следующая идея');await button('Предыдущая идея')
    assert.equal(await search.inputValue(),'набережная')
    await frame().locator('#primary').click()
    await frame().getByText('Путь вдоль реки',{exact:true}).waitFor()
    await button('Развить')
    await p.waitForFunction(()=>JSON.parse(document.querySelector('#view').dataset.context).exploration?.axis==='Способ')
    const ways=await keys()
    assert(ways.every(t=>t.startsWith('search.')))
    assert.equal(new Set(ways.map(v=>v.split('.')[1])).size,6)
    await fit('Продолжения '+w)
    await shot('ways-'+w)
    await at(1)
    await frame().getByText('Путь вдоль реки',{exact:true}).waitFor()
    await esc()
    await branch(2)
    const layouts=await keys()
    assert(layouts.every(t=>t.startsWith('search.pick.')))
    await fit('Компоновки '+w)
    await branch(3)
    const nav=await keys()
    const prefix=layouts[2].split('.').slice(0,3).join('.')
    assert(nav.every(t=>t.startsWith(prefix+'.')))
    await pin(2)
    await fit('Навигация '+w)
    await p.reload()
    assert.deepEqual(await keys(),nav)
    await hit('.my-ideas')
    assert.equal((await keys()).length,3)
    assert.deepEqual(await p.locator('.idea-cell:visible').evaluateAll(ns=>ns.map(n=>n.dataset.idea)),await keys())
    await fit('Мои '+w)
    await button('Сравнить первые два')
    const sides=await p.locator('.idea-cell:visible iframe').count()
    assert.equal(sides,w<720?1:2)
    await fit('Пара '+w)
    if(w===741||w===1280)await shot('compare-'+w)
    await button('Поменять местами')
    assert.deepEqual(await p.locator('.idea-cell:visible').evaluateAll(ns=>ns.map(n=>n.dataset.idea)),(await ctx()).visible.map(v=>v.key))
    await button('Один экран');await esc()
    await button('Собрать')
    await p.locator('.idea-mixer select').last().waitFor()
    await fit('Сборка '+w)
    await p.locator('.idea-mixer select').nth(1).selectOption({index:1})
    await p.waitForFunction(()=>JSON.parse(document.querySelector('#view').dataset.context).visible[0]?.key.startsWith('search.pick.'))
    await frame().locator('#primary').waitFor()
    const mixed=await ctx(),key=mixed.visible[0].key
    await shot('blend-'+w)
    if(w===741){
      const selected=capture(mixed,'more','Хочу ещё вариантов')
      assert.equal(selected.count,4)
      assert.equal(selected.target,mixed.visible[0].file)
      assert(selected.explored.some(x=>x.liked))
      assert.equal(selected.prepared.length,1)
      await p.reload()
      assert.equal((await ctx()).visible[0].key,key)
      assert.equal((await ctx()).exploration.blend.length,4)
      const live=await saved()
      assert.equal(live.active,selected.target)
      assert.equal(live.visible[0].trace.blend.length,4)
      await hit('#more');await p.locator('#menu').getByText('Править',{exact:true}).click()
      await p.selectOption('#layer','action')
      const radius=p.getByLabel('Радиус',{exact:true})
      await p.waitForFunction(()=>document.querySelector('[aria-label="Радиус"]')?.placeholder==='50%')
      await radius.fill('16');await p.click('#saveVersion')
      await p.waitForFunction(()=>document.querySelector('#results').open||(!document.querySelector('#saveVersion').disabled&&document.querySelector('#editChecks').innerText))
      assert(await p.isVisible('#results'),await p.innerText('#editChecks'))
      await esc()
      await p.waitForFunction(()=>JSON.parse(document.querySelector('#view').dataset.context).visible[0]?.recipe?.renderer===3)
      await p.locator('article.live iframe[srcdoc]').waitFor()
      const edit=await state(p)
      await replay(edit.visible[0])
      assert.equal((capture(edit,'edit','Только заголовок')).target,edit.active)
      await p.reload()
      await p.locator('article.live iframe[srcdoc]').waitFor()
      assert.equal((await state(p)).active,edit.active)
      log('edit',{mix:live.active,edit:edit.active,hash:edit.visible[0].hash})
    }
    log('width'+w,{first:home.length,ways:ways.length,layouts:layouts.length,nav:nav.length,compare:sides,mix:key})
    await p.close()
  }
  await start()
  const first=await ctx()
  assert.equal(capture(first,'more','Покажи ещё').count,6)
  const pick=capture(first,'more','Ещё три в этом духе','--pick=2')
  assert.equal(pick.count,3)
  assert.equal(pick.target,first.exploration.items[1].file)
  const pair=capture(first,'merge','Соединить вторую идею с первой','--pick=2,1')
  assert.deepEqual(pair.sources.map(s=>s.file),[first.exploration.items[1].file,first.exploration.items[0].file])
  await at(2)
  await button('Действия с идеями');await button('Не предлагать')
  const afterSkip=await keys()
  assert(!afterSkip.includes(first.exploration.items[1].key))
  const seen=new Set(first.exploration.items.map(t=>t.key))
  const rounds=[]
  for(let i=0;i<5;i++){
    await hit('#nextIdeas')
    await p.waitForFunction(n=>JSON.parse(document.querySelector('#view').dataset.context).exploration.seen.length>n,seen.size)
    const group=await keys()
    assert.equal(group.length,6)
    for(const k of group){assert(!seen.has(k));seen.add(k)}
    rounds.push(group)
  }
  assert.equal(new Set([...seen].map(k=>k.split('.').slice(0,2).join('.'))).size,36)
  const res=capture(await ctx(),'more','Другая идея','--pick=2','--count=5')
  assert(res.explored.some(v=>v.rejected))
  assert.equal(res.count,5)
  await button('Действия с идеями');await button('Скрыть названия')
  await p.getByText('Идея 1',{exact:true}).waitFor()
  await p.keyboard.press('2')
  assert.equal((await ctx()).visible[0].key,rounds.at(-1)[1])
  await esc()
  await button('Действия с идеями');await button('Вернуть названия')
  assert.deepEqual(await keys(),rounds.at(-1))
  log('rounds',{unique:seen.size,rounds,excluded:res.explored.filter(t=>t.rejected)})
  await p.close()
  for(const project of ['film','print','sloy']){
    await start(741,project)
    await fit(project)
    await shot(project)
    await branch(1)
    await branch(3)
    const k=(await keys())[2]
    await at(3)
    const live=await saved()
    assert.equal(live.visible[0].recipe.key,k)
    log(project,{key:k,hash:live.visible[0].hash})
    await p.close()
  }
  assert.deepEqual(errors,[])
}catch(e){
  console.log(errors)
  if(p&&!p.isClosed()){await shot('failure');console.log((await p.locator('body').innerText()).slice(0,360))}
  throw e
}finally{await b.close();rmSync(root,{recursive:true})}
