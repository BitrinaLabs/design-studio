import assert from 'node:assert/strict'
import {launch} from './browser-check.mjs'
import {spawnSync} from 'node:child_process'
import {mkdirSync,writeFileSync as write,readFileSync as read} from 'node:fs'

const [url,dir]=process.argv.slice(2)
assert(/^http:\/\/localhost:(?!48761)\d+\/$/.test(url))
mkdirSync(dir,{recursive:true})
const browser=await launch(),report=[],errors=[]
const state=p=>p.locator('#view').evaluate(n=>JSON.parse(n.dataset.context))
const log=entry=>{report.push(entry);console.log(entry);write(dir+'/routes.json',JSON.stringify(report,null,2))}
function capture(view,action,intent,expectError=false){
  const res=spawnSync(process.execPath,[import.meta.dirname+'/capture.mjs',action,intent],{input:JSON.stringify(view),encoding:'utf8'})
  if(expectError){assert.notEqual(res.status,0);log({intent,refused:res.stderr.split('\n').find(l=>l.startsWith('Error:'))});return}
  assert.equal(res.status,0,res.stderr)
  const {snapshot}=JSON.parse(res.stdout)
  const result=JSON.parse(read(snapshot))
  log({intent,target:result.target,sources:result.sources,step:view.visible[0].state})
  return snapshot
}
let p
try{
  for(const width of [360,390]){
    p=await browser.newPage({viewport:{width,height:812},reducedMotion:'reduce'})
    p.setDefaultTimeout(9500)
    p.on('pageerror',e=>errors.push(e.message))
    await p.goto(url+'#mobile:mobile/A.html')
    const f=p.frameLocator('article.live iframe')
    await f.locator('#review').waitFor()
    await p.click('#more')
    await p.getByRole('button',{name:'Править',exact:true}).click()
    await p.selectOption('#layer','action')
    const radius=p.getByLabel('Радиус',{exact:true})
    await p.waitForFunction(()=>document.querySelector('[aria-label="Радиус"]')?.value==='13')
    await radius.fill('32')
    await p.click('#saveVersion')
    await p.waitForFunction(()=>document.querySelector('#results').open||(!document.querySelector('#saveVersion').disabled&&document.querySelector('#editChecks').innerText))
    assert(await p.isVisible('#results'),await p.innerText('#editChecks'))
    await p.keyboard.press('Escape')
    const readRadius=()=>f.locator('#review').evaluate(n=>getComputedStyle(n).borderRadius)
    const radii=[await readRadius()]
    await p.reload()
    radii.push(await readRadius())
    const route=JSON.parse(read('workshop.json'))
    const text=async s=>(await f.locator(s||'body').innerText()).replace(/\s/g,'')
    for(const [i,s] of route.entries()){
      await f.locator(s.click).click()
      if(s.disabled)assert(await f.locator(s.disabled).isDisabled())
      assert((await text(s.within)).includes(s.text.replace(/\s/g,'')),s.name)
      if([0,1,3].includes(i))radii.push(await readRadius())
      if([2,9,13].includes(i))await p.screenshot({path:dir+'/workshop-'+width+'-'+i+'.png'})
      if(i===1){
        await p.waitForFunction(()=>JSON.parse(document.querySelector('#view').dataset.context).visible[0].state.includes('2 человека'))
        const view=await state(p)
        const path=capture(view,'edit','упрости этот экран')
        if(await p.isVisible('#variants'))await p.getByRole('tab',{name:'Сетка дат',exact:true}).click()
        else await p.selectOption('#pickers select','mobile/A.html')
        assert.equal(JSON.parse(read(path)).target,view.active)
        const now=await state(p)
        assert.notEqual(now.active,view.active)
        if(await p.isVisible('#variants'))await p.getByRole('tab',{name:view.visible[0].name,exact:true}).click()
        else await p.selectOption('#pickers select',view.active)
        assert((await text('footer')).includes('4800'))
        const recipe=view.visible[0].recipe
        write(dir+'/recipe-'+width+'.json',JSON.stringify(recipe))
        const proc=spawnSync(process.execPath,[import.meta.dirname+'/materialize.mjs',dir+'/recipe-'+width+'.json'],{encoding:'utf8'})
        assert.equal(proc.status,0,proc.stderr)
        assert.equal(proc.stdout.trim().split(' ')[1],recipe.hash)
      }
    }
    assert(radii.every(r=>r==='32px'))
    log({width,radii,steps:route.length,final:await text('.big'),total:await text('.total')})
    await p.close()
  }
  p=await browser.newPage({viewport:{width:964,height:989}})
  p.setDefaultTimeout(9500)
  await p.goto(url+'#film:film/lake-C.html')
  const choose=file=>p.selectOption('#pickers select',file)
  await p.frameLocator('article.live iframe').locator('#times').waitFor()
  await choose('film/park-B.html')
  await p.frameLocator('article.live iframe').getByText('18:40',{exact:true}).click()
  await choose('film/lake-C.html')
  const single=await state(p)
  const prev=capture(single,'previous','верни предыдущий')
  assert.equal(JSON.parse(read(prev)).target,'film/park-B.html')
  capture(single,'more','покажи ещё три')
  await p.click('#split')
  const dual=await state(p)
  const frozen=capture(dual,'merge','возьми кнопку справа и оставь остальное слева')
  assert.deepEqual(JSON.parse(read(frozen)).sources.map(s=>s.file),['film/lake-C.html','film/park-B.html'])
  capture(dual,'edit','упрости этот экран',true)
  capture({...dual,origin:'http://localhost:53848'},'merge','Чужая копия',true)
  await p.getByLabel('Справа',{exact:true}).selectOption('film/hill-A.html')
  assert.equal((await state(p)).candidate,'film/hill-A.html')
  assert.equal(JSON.parse(read(frozen)).sources[1].file,'film/park-B.html')
  await p.getByLabel('Справа',{exact:true}).selectOption('film/park-B.html')
  await p.click('#more')
  await p.locator('#menu').getByText('Объединить',{exact:true}).click()
  await p.click('#preview')
  await p.click('#saveVersion')
  await p.waitForSelector('#results')
  await p.keyboard.press('Escape')
  const f=p.frameLocator('article.live iframe')
  await f.getByText('18:40',{exact:true}).click()
  await f.locator('.action').click()
  assert.match(await f.locator('.summary').innerText(),/590/)
  await f.locator('.action').click()
  await f.getByText('16:20',{exact:true}).click()
  assert.match(await f.locator('.action').innerText(),/450/)
  assert(await f.locator('.session').filter({hasText:'21:10'}).isDisabled())
  await p.click('#split')
  await p.screenshot({path:dir+'/merge.png'})
  log({film:['18:40','590','back','16:20','450','21:10 blocked'],locks:(await state(p)).visible[0].locks})
  assert.deepEqual(errors,[])
}catch(e){console.error(errors);if(p&&!p.isClosed())await p.screenshot({path:dir+'/failure.png'});throw e}
finally{await browser.close()}
