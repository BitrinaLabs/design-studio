import assert from 'node:assert/strict'
import {launch} from './browser-check.mjs'
import {mkdirSync,writeFileSync} from 'node:fs'

const [url,dir]=process.argv.slice(2)
assert(/^http:\/\/localhost:(?!48761)\d+\/$/.test(url||''))
mkdirSync(dir,{recursive:true})
const b=await launch(),report=[],errors=[]
const state=p=>p.locator('#view').evaluate(el=>JSON.parse(el.dataset.context))
const frame=p=>p.frameLocator('article.live iframe')
import {play,open,pair,pane} from './fixtures/ui.mjs'
const shot=(p,id)=>p.screenshot({path:dir+'/'+id+'.png'})
async function choose(p,label){
  const f=(await state(p)).canvas.items.find(x=>x.name===label)?.file
  assert(f,label)
  await open(p,url,f)
  await play(p)
}
const project=async(p,id)=>{
  await p.click('#more')
  await p.selectOption('#projects',id)
  await p.waitForFunction(id=>JSON.parse(document.querySelector('#view').dataset.context).project===id&&JSON.parse(document.querySelector('#view').dataset.context).exploration,id)
  await p.goto(url+'#'+id+':board')
  await p.waitForFunction(id=>JSON.parse(document.querySelector('#view').dataset.context).project===id&&JSON.parse(document.querySelector('#view').dataset.context).canvas,id)
}
const inspect=async(p,id)=>{
  await p.click('#props')
  await p.selectOption('#layer',id)
  await p.waitForSelector('article.chosen iframe:last-child')
}
try{
for(const width of [964,377,476,762,893,1280,1440]){
  const height=width===377?812:width===1280?720:width===1440?900:989
  const p=await b.newPage({viewport:{width,height},colorScheme:width===964||width===476?'dark':'light',reducedMotion:'reduce'})
  p.setDefaultTimeout(10500)
  p.on('pageerror',e=>errors.push(e.message))
  const row={width,height}
  try{
    await p.goto(url+'#atlas:atlas/round-01-cards.html')
    await play(p)
    const action=frame(p).getByRole('button',{name:'Открыть маршрут',exact:true})
    await action.waitFor()
    await p.waitForFunction(()=>JSON.parse(document.querySelector('#view').dataset.context).visible[0]?.state)
    row.layout=await p.locator('header').evaluate(n=>[n.scrollWidth,n.clientWidth,n.clientHeight,document.querySelector('iframe').clientWidth])
    assert.equal(row.layout[0],width)
    assert.equal(row.layout[3],1366)
    row.font=await action.evaluate(n=>parseFloat(getComputedStyle(n).fontSize))
    await shot(p,'after-'+width)
    await action.click()
    await frame(p).getByText('Путь вдоль реки',{exact:true}).waitFor()
    await choose(p,'Сводка')
    await action.click()
    await frame(p).getByText('Путь вдоль реки',{exact:true}).waitFor()
    await frame(p).locator('body').evaluate(()=>window.scrollTo(0,320))
    const y=await frame(p).locator('body').evaluate(()=>scrollY)
    await choose(p,'Колонки')
    await action.waitFor()
    await choose(p,'Сводка')
    await frame(p).getByText('Путь вдоль реки',{exact:true}).waitFor()
    row.scroll=[y,await frame(p).locator('body').evaluate(()=>scrollY)]
    assert.equal(...row.scroll)
    await p.waitForFunction(()=>JSON.parse(document.querySelector('#view').dataset.context).visible[0]?.state?.includes('Путь вдоль реки'))
    row.step=(await state(p)).visible[0].state
    assert.match(row.step,/Путь вдоль реки/)
    if(width>=760){
      const files=(await state(p)).canvas.items
      await pair(p,url,['Сводка','Колонки'].map(label=>files.find(x=>x.name===label).file))
      await pane(p,1).getByRole('button',{name:'Открыть маршрут',exact:true}).click()
      await pane(p,1).getByText('Путь вдоль реки',{exact:true}).waitFor()
      assert.equal(await p.locator('.deskPane:visible').count(),2)
      row.pair=(await state(p)).visible.map(x=>[x.name,x.width])
      assert.deepEqual(row.pair.map(([name])=>name),['Сводка','Колонки'])
      await shot(p,'pair-'+width)
      await p.click('.deskBack')
    }
    await p.reload()
    await p.waitForSelector('article.chosen .play:enabled')
    await play(p)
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
    await choose(p,'Билет')
    assert.equal(await p.locator('article.live iframe').evaluate(n=>n.clientWidth),390)
    await frame(p).getByText('18:40',{exact:true}).click()
    await choose(p,'Календарь у моря')
    await choose(p,'Билет')
    assert.match(await frame(p).locator('#continue').innerText(),/590/)
    await project(p,'print')
    await open(p,url,'print/lake-C.html')
    await play(p)
    assert.equal(await p.locator('article.live iframe').evaluate(n=>n.clientWidth),1120)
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
