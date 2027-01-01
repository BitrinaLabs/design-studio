// UI exercises only. Test data and comments stay in a fresh browser context.
import {play,open,pair,pane,action,replaceCandidate} from './fixtures/ui.mjs'
import {launch} from './browser-check.mjs'
import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'

const [url,dir]=process.argv.slice(2)
assert(/^http:\/\/localhost:(?!48761)\d+\/$/.test(url||''),'Используйте копию на отдельном порту')
if(dir)mkdirSync(dir,{recursive:true})
const browser=await launch(),errors=[]
const pos=async n=>n.boundingBox()
const state=p=>p.locator('#view').evaluate(el=>JSON.parse(el.dataset.context))
const testPage=async(width=964,height=989,theme='dark')=>{
  const p=await browser.newPage({viewport:{width,height},colorScheme:theme,reducedMotion:'reduce'})
  p.setDefaultTimeout(7500)
  p.on('pageerror',err=>errors.push(err.message))
  return p
}
const rendered=p=>p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))
const shot=async(p,id)=>{
  if(dir){
    await rendered(p)
    await p.screenshot({path:dir+'/'+id+'.png'})
  }
}
const a='film/lake-C.html',b='film/park-B.html'
const card=(p,f)=>p.locator('article[data-file="'+f+'"]')
const content=(p,f)=>card(p,f).locator('iframe').contentFrame()
const key=(p,k)=>p.keyboard.press(k)
async function drag(p,n,dx,dy,finish){
  const r=await pos(n),x=r.x+r.width/2,y=r.y+r.height/2
  await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(x+dx,y+dy,{steps:5})
  if(finish)await finish()
  await p.mouse.up()
}
async function ready(p){
  await p.waitForFunction(()=>document.querySelectorAll('article').length>0&&[...document.querySelectorAll('article')].every(e=>e.querySelector('iframe[srcdoc]')))
}
async function rects(p){
  return p.locator('article').evaluateAll(ns=>ns.map(n=>n.style.transform))
}
let p
try{
  p=await testPage()
  const shell=new Map()
  p.on('response',response=>{
    const u=new URL(response.url())
    if(/\.(css|js)$/.test(u.pathname))shell.set(u.pathname,u.searchParams.get('ui'))
  })
  await p.goto(url+'#film:'+a)
  await ready(p)
  // Loading old styles from the embedded browser once made the project
  // header 317 px tall. Check the real requests, including nested imports.
  const release=shell.get('/studio.js')
  assert(release&&shell.get('/studio.css')===release)
  assert([...shell.values()].every(version=>version===release))
  await play(p,a)
  await content(p,a).getByText('18:40',{exact:true}).click()
  const backTo=await pos(card(p,a).locator('iframe'))
  await p.click('#pinNote')
  assert.deepEqual(await pos(card(p,a).locator('.cover')),backTo)
  await drag(p,card(p,a).locator('.cover'),66,21,()=>key(p,'Escape'))
  assert(await p.isHidden('#note')&&await p.isHidden('#rubber'))
  assert.equal(await p.getAttribute('#pinNote','aria-pressed'),'false')
  await p.click('#pinNote')
  await drag(p,card(p,a).locator('.cover'),110,52)
  await p.fill('#comment','Сохранить цену')
  await shot(p,'note')
  await p.click('#saveNote')
  const s=await state(p)
  assert.equal(s.active,a)
  assert.equal(s.visible[0].notes[0].width,390)
  assert(s.visible[0].notes[0].w>0)
  assert.equal(await p.locator('article.live iframe').evaluate(n=>n.inert),false)
  await p.click('#pinNote')
  await shot(p,'pin')
  await p.click('.notePin')
  assert.equal(await p.inputValue('#comment'),'Сохранить цену')
  await p.click('#resolveNote')
  assert.equal((await state(p)).visible[0].notes.length,0)
  await card(p,a).locator('.play').click()
  await card(p,a).locator('.star').click()
  assert.equal(await card(p,a).locator('.star').getAttribute('aria-pressed'),'true')
  const tidy=async()=>{await p.click('#percent');await p.click('#tidy')}
  await tidy()
  assert.equal((await state(p)).mode,'board')
  assert((await pos(p.locator('header'))).height<=40)
  assert((await pos(p.locator('header #more svg'))).width<22)
  const n=card(p,a).locator('.name'),m=card(p,b).locator('.name')
  const before=await rects(p)
  await drag(p,n,32,1,async()=>{
    assert(await p.isVisible('#guideY'))
    await shot(p,'alignment')
    await key(p,'Escape')
  })
  assert(await p.isHidden('#guideY'))
  assert.deepEqual(await rects(p),before)
  await drag(p,n,36,37)
  const moved=await rects(p)
  assert.equal(moved.filter((v,i)=>v!==before[i]).length,1)
  await p.click('#undo');assert.deepEqual(await rects(p),before)
  await p.click('#redo');assert.deepEqual(await rects(p),moved)
  await p.reload();await ready(p)
  assert.deepEqual(await rects(p),moved)
  await tidy();assert.deepEqual(await rects(p),before)
  await p.click('#undo');assert.deepEqual(await rects(p),moved)
  await p.click('#redo')
  await n.click();await m.click({modifiers:['Shift']})
  const start=[await pos(n),await pos(m)]
  await m.press('Alt+Shift+ArrowLeft')
  for(const [i,r] of [await pos(n),await pos(m)].entries()){
    assert(Math.abs(start[i].x-r.x-10)<.1)
    assert.equal(start[i].y,r.y)
  }
  await key(p,'Control+z')
  assert.deepEqual(await rects(p),before)
  await drag(p,n,15,20)
  assert.equal((await rects(p)).filter((v,i)=>v!==before[i]).length,2)
  await p.click('#undo')
  await p.locator('#context .primary').click()
  await p.waitForSelector('#desk[open]')
  assert.deepEqual((await state(p)).sources.map(s=>s.file),[a,b])
  await replaceCandidate(p,/После заката/)
  await p.waitForFunction(()=>JSON.parse(document.querySelector('#view').dataset.context).sources[0]?.file==='film/hill-A.html')
  assert.deepEqual((await state(p)).sources.map(s=>s.file),['film/hill-A.html',b])
  await key(p,'Escape')
  const group=p.locator('.group button').first()
  await drag(p,group,34,32)
  assert.equal((await rects(p)).filter((v,i)=>v!==before[i]).length,3)
  await p.click('#undo')
  await key(p,'Control+k');await p.fill('#query','Билет')
  await shot(p,'find')
  await key(p,'Escape')
  await open(p,url,b)
  await play(p,b)
  await content(p,b).getByText('16:20',{exact:true}).click()
  await p.click('#pinNote')
  await card(p,b).locator('.cover').click({position:{x:120,y:380}})
  await p.fill('#comment','Только правый')
  await p.click('#saveNote')
  await pair(p,url,[b,a])
  assert.deepEqual((await state(p)).visible.map(x=>x.file),[b,a])
  await p.click('#desk [data-icon=swap]')
  assert.deepEqual((await state(p)).visible.map(x=>x.file),[a,b])
  const compared=await state(p)
  assert.equal(compared.visible[1].notes[0].text,'Только правый')
  assert.equal(compared.visible[0].notes.length,0)
  assert.match(await pane(p).locator('.action').innerText(),/590/)
  await key(p,'Escape')
  assert.deepEqual((await state(p)).visible.map(x=>x.file),[b])
  await p.close()
  console.log('Пометки в макете и паре, перетаскивание кадра, группы, серии, отмена, восстановление, обмен сторонами OK')

  for(const w of [377,1366,719,720,741]){
    p=await testPage(w,w<720?740:860,w===377?'dark':'light')
    if([377,1366].includes(w)){
      await p.goto(url+'#film:board')
      await ready(p)
      await key(p,'Shift+1')
      await key(p,'Control+k')
      for(const f of [a,b])await p.locator('#list input[data-file="'+f+'"]').click()
      await p.locator('#list').evaluate(n=>n.scrollTop=n.scrollHeight)
      await shot(p,'nav-'+w)
      assert(await p.locator('#list').evaluate(n=>n.lastElementChild.getBoundingClientRect().bottom<=n.getBoundingClientRect().bottom+1))
      const nav=await pos(p.locator('#nav'))
      assert(nav.y+nav.height<=p.viewportSize().height)
      await key(p,'Escape')
      await p.getByRole('button',{name:'Сравнить 2',exact:true}).click()
    }else await p.goto(url+'#film:'+a+'+'+b)
    await p.waitForSelector('#desk[open]')
    assert.equal(await p.isVisible('.deskSwitch'),w<720)
    assert.deepEqual((await state(p)).visible.map(x=>x.file),w<720?[a]:[a,b])
    const frames=p.frames()
    if(w<720)await p.locator('.deskSides button').nth(1).click()
    await pane(p,1).getByText('16:20',{exact:true}).click()
    if(w<720)await p.locator('.deskSides button').first().click()
    await pane(p).getByText('18:40',{exact:true}).click()
    const fit=async(width,files)=>{
      await p.setViewportSize({width,height:width<720?740:860})
      await rendered(p)
      const current=await state(p)
      assert.equal(current.panel,width)
      assert.equal(current.active,a)
      assert(frames.every(frame=>p.frames().includes(frame)))
      assert.deepEqual(current.visible.map(x=>x.file),files)
      const view=await pos(p.locator('#desk'))
      for(const f of files){
        const r=await pos(p.locator('.deskPane iframe').nth([a,b].indexOf(f)))
        assert(r.x>=view.x-1&&r.y>=view.y-1&&r.x+r.width<=view.x+view.width+1&&r.y+r.height<=view.y+view.height+1)
      }
    }
    await fit(720,[a,b])
    await fit(377,[a])
    await shot(p,'single-from-'+w)
    await p.getByRole('button',{name:'Рядом',exact:true}).click()
    await fit(319,[a,b])
    await shot(p,'pair-from-'+w)
    assert.match(await pane(p).locator('.action').innerText(),/590/)
    assert.match(await pane(p,1).locator('#continue').innerText(),/450/)
    await p.getByRole('button',{name:'По одному',exact:true}).click()
    await fit(1366,[a])
    await p.close()
  }
  p=await testPage(1280,720)
  await open(p,url,'atlas/round-02-list.html')
  await action(p,/Ширина/)
  await tidy()
  for(const name of ['mixed','mixed-reload']){
    if(name==='mixed-reload'){await p.reload();await ready(p)}
    await p.mouse.move(1,1)
    await shot(p,name)
    const row=await p.locator('article[data-file*="round-02-"]').evaluateAll(nodes=>nodes.map(el=>el.getBoundingClientRect().toJSON()))
    assert(row[1].width<row[0].width/2)
    const gaps=[row[1].left-row[0].right,row[2].left-row[1].right]
    console.log(name,gaps)
    assert(Math.min(...gaps)>0&&Math.abs(gaps[0]-gaps[1])<1)
  }
  await p.close()
  const checks=[]
  for(const [w,h] of [[377,812],[476,989],[762,989],[893,989],[964,989],[1280,720],[1440,900]]){
    p=await testPage(w,h,w===964||w===476?'dark':'light')
    await p.goto(url+'#atlas:atlas/round-03-status.html')
    await ready(p)
    await p.frameLocator('article.chosen iframe').locator('main h1').waitFor()
    await key(p,'Shift+1')
    await p.mouse.move(1,1)
    await shot(p,'canvas-'+w)
    const result=await p.evaluate(()=>{
      const view=document.querySelector('#view').getBoundingClientRect()
      const frames=[...document.querySelectorAll('article')].map(n=>n.getBoundingClientRect())
      const hits=(b,c)=>c.right>b.left&&c.left<b.right&&c.top<b.bottom&&c.bottom>b.top
      return {zoom:document.querySelector('#percent').textContent,
        frames:frames.length,width:Math.round(frames[0].width),
        overlap:frames.some((b,i)=>frames.slice(0,i).some(c=>hits(b,c))),
        outside:frames.some(b=>b.left<view.left||b.top<view.top||b.right>view.right||b.bottom>view.bottom)}
    })
    assert.equal(result.outside,false)
    assert.equal(result.overlap,false)
    await p.locator('article .name').first().click()
    await shot(p,'selected-'+w)
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),w)
    await key(p,'Shift+2')
    await play(p)
    const first=p.frameLocator('article.live iframe')
    await first.getByRole('button',{name:'Открыть маршрут',exact:true}).click()
    await first.getByText('Путь вдоль реки',{exact:true}).waitFor()
    await p.close()
    checks.push({w,h,...result});console.log(w,result.zoom,result.width)
  }
  if(dir)writeFileSync(dir+'/canvas.json',JSON.stringify(checks,null,2))
  assert.deepEqual(errors,[])
}catch(e){
  if(p&&!p.isClosed())await shot(p,'failure')
  throw e
}finally{await browser.close()}
