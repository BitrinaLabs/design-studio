// Run against an isolated demo, like exploration-check.mjs.
import assert from 'node:assert/strict'
import {mkdirSync} from 'node:fs'
import {launch} from './browser-check.mjs'

const [url,dir]=process.argv.slice(2)
assert(/^http:\/\/localhost:(?!48761)\d+\/$/.test(url||'')&&dir,'Укажите адрес копии и папку снимков')
mkdirSync(dir,{recursive:true})
const browser=await launch(),errors=[]
let p
import {play,action,card,ctx} from './fixtures/ui.mjs'
const context=()=>ctx(p)
async function inspect(label){
  await p.mouse.move(1,1)
  await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))
  const overflow=await p.evaluate(()=>[...document.querySelectorAll('header,#tools,.island,#workspace,#view')].filter(n=>n.offsetWidth&&n.id!=='view'&&n.scrollWidth>n.clientWidth+1).map(n=>n.id||n.className))
  assert.deepEqual(overflow,[],label)
  await p.screenshot({path:dir+'/'+label+'.png'})
}
const key=k=>p.keyboard.press(k)
const wait=async n=>{
  await p.waitForFunction(count=>JSON.parse(document.querySelector('#view').dataset.context||'{}').exploration?.items.filter(t=>t.hash).length===count,n)
  return (await context()).exploration.items
}
async function pair(first){
  const files=[first[1].file,first[4].file]
  await p.keyboard.press('Control+k')
  for(const file of files)await p.locator('#list input[data-file="'+file+'"]').press('Space')
  assert.deepEqual((await context()).selection,files)
  await key('Escape')
  const resume=p.getByRole('button',{name:'Сравнить 2',exact:true})
  await resume.press('Enter')
  await p.locator('#desk[open]').waitFor()
  assert.deepEqual((await context()).workspace.items.map(i=>i.file),files)
  await key('Escape')
  await p.locator('#desk').waitFor({state:'hidden'})
  assert(await resume.evaluate(n=>n===document.activeElement))
  const back=await context()
  assert.deepEqual(back.exploration.items.map(i=>i.file),first.map(i=>i.file))
  assert.deepEqual(back.exploration.pins,[])
  assert.deepEqual(back.approved,[])
  await p.click('#context [data-icon=close]')
}
try{
  for(const width of [319,377,719,720,1366,1440]){
    const colorScheme=[377,720,1440].includes(width)?'dark':'light'
    p=await browser.newPage({viewport:{width,height:812},colorScheme,reducedMotion:'reduce'})
    p.setDefaultTimeout(7500)
    p.on('pageerror',e=>errors.push(e.message))
    await p.goto(url+'#film:ideas')
    const first=await wait(6)
    assert.deepEqual((await context()).visible,[])
    const cells=p.locator('article:not([hidden])')
    assert.deepEqual(await cells.evaluateAll(ns=>ns.map(n=>[n.dataset.file,n.querySelector('.name').textContent.split(' · ')[0]])),
      first.map((t,i)=>[t.file,'№'+(i+1)]))
    const visible=await cells.evaluateAll(ns=>ns.map(n=>{
      const r=n.getBoundingClientRect(),c=n.querySelector('.caption').getBoundingClientRect()
      const bounds=n.closest('#view').getBoundingClientRect()
      return c.top>=bounds.top&&c.bottom<=r.top&&r.bottom<=bounds.bottom&&r.x>=0&&r.right<=innerWidth?r.width:0
    }).filter(Boolean))
    assert.equal(visible.length,width<690?1:width<900?2:3)
    assert(visible[0]>=Math.min(width-30,310))
    await inspect('first-'+width)
    const second=card(p,first[1].file)
    if(width===319){
      await p.mouse.move(150,300)
      await p.mouse.wheel(250,0)
      await p.waitForFunction(()=>document.querySelector('article:not([hidden])').getBoundingClientRect().x<0)
      assert.deepEqual((await context()).visible,[])
      assert.deepEqual((await context()).exploration.history,[])
    }
    await key('2')
    assert.equal((await context()).active,first[1].file)
    await inspect('second-'+width)
    await key('Shift+1')
    await inspect('compact-'+width)
    assert(await cells.evaluateAll(ns=>ns.every(n=>{
      const r=n.getBoundingClientRect()
      return r.x>=0&&r.right<=innerWidth&&r.y>=0&&r.bottom<=innerHeight
    })))
    await p.locator('#view').click({position:{x:1,y:1}})
    await pair(first)
    await key('2')
    await second.locator('.name').press('Enter')
    assert(await p.locator('#layer').evaluate(n=>n===document.activeElement))
    await key('Escape')
    assert(await second.locator('.name').evaluate(n=>n===document.activeElement))
    await action(p,'Сценарий')
    await p.locator('#desk[open]').waitFor()
    assert.equal((await context()).workspace.items[0].file,first[1].file)
    await key('Escape')
    await p.locator('#desk').waitFor({state:'hidden'})
    assert.deepEqual((await context()).exploration.path,[])
    const film=second.locator('iframe').first().contentFrame()
    const time=film.locator('[data-slot="1"]')
    const centre=await time.boundingBox()
    await p.mouse.click(centre.x+15,centre.y+12)
    await p.waitForSelector('#inspector')
    assert.equal(await time.getAttribute('aria-pressed'),'false')
    await key('Escape')
    await key('2')
    const placement=await second.boundingBox()
    await play(p)
    await time.click()
    assert.equal(await time.getAttribute('aria-pressed'),'true')
    assert.equal(await film.locator('header').evaluate(el=>el.clientHeight),319)
    await inspect('play-'+width)
    await second.locator('.play').click()
    assert.deepEqual(await second.boundingBox(),placement)
    await play(p,first[1].file,true)
    assert.equal(await time.getAttribute('aria-pressed'),'true')
    await inspect('full-'+width)
    await second.locator('.play').click()
    assert.deepEqual(await second.boundingBox(),placement)
    const heading=await film.locator('h1').boundingBox()
    await p.mouse.dblclick(heading.x+15,heading.y+12)
    await p.locator('.inlineText').fill('Новый ветер')
    await key('Enter')
    await p.click('[data-layer=content]')
    await p.fill('input[aria-label="Интервал"]','14')
    await p.click('#editUndo')
    await p.click('#editRedo')
    assert.equal(await p.inputValue('input[aria-label="Интервал"]'),'14')
    await inspect('properties-'+width)
    await key('Escape')
    await p.reload()
    await wait(6)
    await p.click('#props')
    await p.click('[data-layer=title]')
    assert.equal(await p.inputValue('#fields textarea'),'Новый ветер')
    await key('Escape')
    await key('2')
    await p.getByRole('button',{name:'Развить',exact:true}).click()
    await p.waitForFunction(()=>JSON.parse(document.querySelector('#view').dataset.context).exploration.path.length===1)
    const branch=(await context()).exploration
    assert.equal(branch.base.file,first[1].file)
    assert.equal(branch.path[0].number,2)
    await inspect('branch-'+width)
    await p.locator('#view').click({position:{x:1,y:1}})
    await pair(branch.items)
    await key('Escape')
    await p.waitForFunction(()=>JSON.parse(document.querySelector('#view').dataset.context).exploration.path.length===0)
    assert.equal((await context()).active,first[1].file)
    const resized=width===319?1366:319
    await p.setViewportSize({width:resized,height:812})
    await inspect('resized-'+width)
    assert.equal((await context()).panel,resized)
    assert.equal((await context()).active,first[1].file)
    assert(await second.evaluate(n=>n.getBoundingClientRect().top>=0&&n.getBoundingClientRect().bottom<=innerHeight))
    console.log(width,colorScheme,visible.map(Math.round),'· выбор, сравнение и возврат')
    await p.close()
  }
  // Only the manifest response on this page is changed. The demo files stay intact.
  const book=await (await fetch(url+'board.json')).json()
  const project=book.projects.find(v=>v.id==='film')
  project.title='Северный ветер'
  const variants=project.rounds[0].variants
  variants[0].name='Завершение регистрации и проверка данных заказа при переносе времени вручную'
  variants[1].name='Сверхдлинныйидентификаторбезпробеловисокращенийномердва'
  p=await browser.newPage({colorScheme:'dark'})
  p.on('pageerror',e=>errors.push(e.message))
  await p.route('**/board.json',route=>route.fulfill({json:book}))
  await p.goto(url+'#film:board')
  await p.waitForSelector('article iframe[srcdoc]')
  for(const width of [319,1366]){
    await p.setViewportSize({width,height:812})
    await key('1')
    await inspect('long-first-'+width)
    assert.equal(await p.locator('#more').getAttribute('title'),project.title)
    assert(await card(p).evaluate(n=>n.getBoundingClientRect().bottom<=n.closest('#view').getBoundingClientRect().bottom))
    assert.equal(await card(p).locator('.name').innerText(),'№1 · '+variants[0].name)
    await p.goto(url+'#film:desk/compare+'+variants.slice(0,2).map(v=>v.file).join('+'))
    await p.waitForSelector('#desk[open]')
    await inspect('long-compare-'+width)
    await key('Escape')
    await play(p,variants[0].file,true)
    await inspect('long-full-'+width)
    await key('Escape')
  }
  // A project with plain HTML, a static revision and opt-in movement rules.
  p=await browser.newPage({viewport:{width:1366,height:900},reducedMotion:'reduce'})
  p.setDefaultTimeout(5000)
  p.on('pageerror',e=>errors.push(e.message))
  const parts={
    row:{name:'Ряд',selector:'main',fields:['gap']},
    left:{name:'Утро',selector:'#a',parent:'row',move:'row',fields:['text','order']},
    right:{name:'Вечер',selector:'#b',parent:'row',move:'row',fields:['text','order']},
    free:{name:'Метка',selector:'strong',move:'free',fields:['left','top']}
  }
  const editable={focus:'row',states:['Начало'],parts}
  const files=['demo/one.html','demo/two.html','demo/three.html']
  const html='<html><style>body{margin:0}main{display:flex;gap:6px}span{width:96px;padding:8px}strong{position:absolute;left:40px;top:80px}</style><main><span id=a>Утро</span><span id=b>Вечер</span></main><strong>Метка</strong></html>'
  const items=files.map((file,i)=>({name:'День '+(i+1),file,idea:'Проверить выбор',editable:i===0?editable:undefined}))
  const demo={id:'demo',title:'Дни',width:320,height:480,brief:'Время суток',rounds:[{name:'Дни',variants:items}]}
  await p.route('**/board.json',r=>r.fulfill({json:{active:'demo',projects:[demo]}}))
  for(const file of files)await p.route('**/'+file,r=>r.fulfill({body:file===files[2]?'<html><button onclick="this.textContent=2">1</button></html>':html}))
  await p.goto(url+'#demo:board')
  await p.waitForFunction(()=>JSON.parse(document.querySelector('#view').dataset.context||'{}').canvas?.items.every(v=>v.hash))
  const legacy=card(p,files[2])
  await legacy.locator('.cover').click()
  assert(await p.isDisabled('#props'))
  await play(p)
  await legacy.locator('iframe').contentFrame().locator('button').click()
  assert.equal(await legacy.locator('iframe').contentFrame().locator('button').innerText(),'2')
  await legacy.locator('.play').click()
  await card(p,files[1]).locator('.cover').click()
  assert(await p.isDisabled('#props'))
  assert(await card(p,files[1]).locator('.play').isHidden())
  await card(p,files[0]).locator('.name').press('Enter')
  const design=card(p).locator('iframe:last-child').contentFrame()
  const drag=async(selector,dx,dy)=>{
    const {x,y}=await design.locator(selector).boundingBox()
    await p.mouse.move(x+8,y+8)
    await p.mouse.down()
    await p.mouse.move(x+dx+8,y+dy+8,{steps:6})
    await p.mouse.up()
  }
  await p.click('[data-layer=left]')
  await design.locator('#a[data-ds-focus]').waitFor()
  await drag('#a',116,0)
  await p.waitForFunction(()=>document.querySelector('[aria-label="Порядок"]')?.value==='1')
  assert((await design.locator('#a').boundingBox()).x>(await design.locator('#b').boundingBox()).x)
  await p.click('[data-layer=free]')
  await design.locator('strong[data-ds-focus]').waitFor()
  await drag('strong',23,46)
  await p.waitForFunction(()=>document.querySelector('[aria-label="X"]')?.value==='63')
  assert.equal(await p.inputValue('[aria-label="Y"]'),'126')
  await p.click('#saveVersion')
  await p.waitForSelector('#results[open]')
  await key('Escape')
  const saved=(await context()).visible[0]
  assert.equal(saved.parent,files[0])
  assert.equal(await card(p).locator('iframe').contentFrame().locator('strong').evaluate(el=>el.offsetTop),126)
  await p.close()
  assert.deepEqual(errors,[])
}catch(e){
  if(p&&!p.isClosed())await p.screenshot({path:dir+'/failure.png'})
  throw e
}finally{await browser.close()}
