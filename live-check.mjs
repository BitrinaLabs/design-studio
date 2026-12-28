import assert from 'node:assert/strict'
import {launch} from './browser-check.mjs'
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs'

const [url,dir,before]=process.argv.slice(2)
for(const u of [url,before].filter(Boolean))assert(/^http:\/\/localhost:(?!48761)\d+\/$/.test(u))
mkdirSync(dir,{recursive:true})
const b=await launch(),report=[],errors=[]
const state=p=>p.locator('#view').evaluate(el=>JSON.parse(el.dataset.context))
const get=(p,name)=>p.getByRole('tab',{name,exact:true})
const frame=(p,which='')=>p.frameLocator('article.live'+which+' iframe')
const shot=(p,id)=>p.screenshot({path:dir+'/'+id+'.png'})
async function choose(p,label){
  if(await p.isVisible('#variants'))await get(p,label).click()
  else await p.selectOption('#pickers select',{label})
}
const project=async(p,id)=>{
  await p.click('#more')
  await p.selectOption('#jump',id)
  await p.waitForFunction(id=>JSON.parse(document.querySelector('#view').dataset.context).project===id,id)
}
const inspect=async(p,id)=>{
  await p.click('#more')
  await p.locator('#menu').getByText('Править',{exact:true}).click()
  await p.selectOption('#layer',id)
  await p.waitForSelector('#stage iframe')
}
try{
for(const width of [964,377,476,762,893,1280,1440]){
  const height=width===377?812:width===1280?720:width===1440?900:989
  const p=await b.newPage({viewport:{width,height},colorScheme:width===964||width===476?'dark':'light',reducedMotion:'reduce'})
  p.setDefaultTimeout(10500)
  p.on('pageerror',e=>errors.push(e.message))
  const row={width,height}
  try{
    if(before){
      await p.goto(before)
      await p.waitForFunction(()=>document.querySelectorAll('article iframe[srcdoc]').length===5)
      const card=p.locator('article').first()
      const cta=card.locator('iframe').contentFrame().getByRole('button',{name:'Открыть маршрут',exact:true})
      await cta.waitFor()
      await p.waitForFunction(()=>document.querySelectorAll('article iframe[srcdoc]').length===5)
      await shot(p,'before-'+width)
      row.beforeFont=await cta.evaluate(n=>parseFloat(getComputedStyle(n).fontSize))*await card.evaluate(n=>n.getBoundingClientRect().width/n.querySelector('iframe').clientWidth)
      await card.locator('.cover').click()
      await p.locator('#context [data-icon=play]').click()
      await cta.click()
      await card.locator('iframe').contentFrame().getByText('Путь вдоль реки',{exact:true}).waitFor()
      await p.getByRole('button',{name:'Доработать',exact:true}).click()
      await p.fill('#prompt','Упрости этот экран')
      await p.waitForSelector('#copy:enabled')
      row.before={first:3,form:1,copy:1}
      await p.keyboard.press('Escape')
    }
    await p.goto(url+'#atlas:atlas/round-01-cards.html')
    const action=frame(p).getByRole('button',{name:'Открыть маршрут',exact:true})
    await action.waitFor()
    await p.waitForFunction(()=>JSON.parse(document.querySelector('#view').dataset.context).visible[0]?.state)
    row.layout=await p.locator('#strip').evaluate(n=>[n.scrollWidth,n.clientWidth,n.clientHeight,document.querySelector('iframe').clientWidth])
    assert.equal(row.layout[0],width)
    assert.equal(row.layout[3],width)
    row.font=await action.evaluate(n=>parseFloat(getComputedStyle(n).fontSize))
    row.tabs=await p.getByRole('tab').count()
    await shot(p,'after-'+width)
    await action.click()
    await frame(p).getByText('Путь вдоль реки',{exact:true}).waitFor()
    row.after={first:1,form:0,copy:0}
    await choose(p,'Сводка')
    await action.click()
    await frame(p).getByText('Путь вдоль реки',{exact:true}).waitFor()
    await frame(p).locator('body').evaluate(()=>window.scrollTo(0,320))
    const y=await frame(p).locator('body').evaluate(()=>scrollY)
    await choose(p,'Колонки')
    await action.waitFor()
    if(row.tabs)await get(p,'Колонки').press('End')
    else await choose(p,'Сводка')
    await frame(p).getByText('Путь вдоль реки',{exact:true}).waitFor()
    row.scroll=[y,await frame(p).locator('body').evaluate(()=>scrollY)]
    assert.equal(...row.scroll)
    await p.waitForFunction(()=>JSON.parse(document.querySelector('#view').dataset.context).visible[0]?.state?.includes('Путь вдоль реки'))
    row.step=(await state(p)).visible[0].state
    assert.match(row.step,/Путь вдоль реки/)
    if(width>=760){
      await p.click('#split')
      await frame(p,'.right').getByRole('button',{name:'Открыть маршрут',exact:true}).click()
      await frame(p,'.right').getByText('Путь вдоль реки',{exact:true}).waitFor()
      assert.equal(await p.locator('article.live:visible').count(),2)
      row.pair=(await state(p)).visible.map(x=>[x.name,x.width])
      assert.equal(row.pair[0][0],'Сводка')
      assert.equal(row.pair[1][0],'Колонки')
      await shot(p,'pair-'+width)
      await p.click('#split')
    }
    await p.reload()
    await frame(p).getByText('Путь вдоль реки',{exact:true}).waitFor()
    row.reloaded=true
    if(width===964){
      await choose(p,'Карточки')
      await inspect(p,'lead')
      await p.waitForFunction(()=>document.querySelector('#fields input[type=color]')?.value==='#ebf2ff')
      await p.selectOption('#layer','action')
      await p.waitForFunction(()=>document.querySelector('#fields input[type=color]')?.value==='#101114')
      row.radius=await p.getByLabel('Радиус',{exact:true}).inputValue()
      assert.equal(row.radius,'999')
      await shot(p,'inspector')
      await p.keyboard.press('Escape')
      await p.click('#more')
      await shot(p,'menu')
      await p.keyboard.press('Escape')
    }
    await project(p,'film')
    assert.equal(await p.locator('article.live iframe').evaluate(n=>n.clientWidth),Math.min(width,390))
    await choose(p,'Билет')
    await frame(p).getByText('18:40',{exact:true}).click()
    await choose(p,'Календарь у моря')
    await choose(p,'Билет')
    assert.match(await frame(p).locator('#continue').innerText(),/590/)
    await project(p,'print')
    assert.equal(await p.locator('article.live iframe').evaluate(n=>n.clientWidth),Math.max(920,width))
    await frame(p).locator('#action').click()
    await frame(p).locator('#action').filter({hasText:'Отменить'}).click()
    await frame(p).locator('.job').filter({hasText:'1042'}).click()
    assert(await frame(p).locator('#action').isDisabled())
    report.push(row)
    console.log(JSON.stringify(row))
    writeFileSync(dir+'/widths.json',JSON.stringify(report,null,2))
  }catch(error){console.error(row,errors);await shot(p,'failure');throw error}
  finally{await p.close()}
}
assert.deepEqual(errors,[])
}finally{await b.close()}
