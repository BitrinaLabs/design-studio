import assert from 'node:assert/strict'
import {launch} from './browser-check.mjs'
import {readFileSync as read,writeFileSync as write,mkdtempSync,mkdirSync,cpSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
import {digest} from './board/design.js'
import {resolve} from 'node:path'

const [url,dir]=process.argv.slice(2)
assert(/^http:\/\/localhost:(?!48761)\d+\/$/.test(url))
mkdirSync(dir,{recursive:true})
const lab=mkdtempSync(resolve(dir,'profiles-'))
const card='atlas/round-01-cards.html'
const run=async(profile,fn)=>{
  const ctx=await launch(lab+'/'+profile)
  const p=await ctx.newPage()
  p.setDefaultTimeout(15500)
  try{
    await p.goto(url+'#atlas:'+card)
    await p.locator('article.chosen iframe').contentFrame().locator('main h1').waitFor()
    await fn(p)
  }catch(e){await p.screenshot({path:dir+'/error.png'});throw e}
  finally{await ctx.close()}
}
const menu=async(p,name)=>{
  if(name==='Править')return p.click('#props')
  await p.click('#more')
  await p.locator('#menu').getByRole('button',{name,exact:true}).click()
}
async function backup(p){
  await menu(p,'Система проекта')
  const download=p.waitForEvent('download')
  await p.getByText('Экспорт проекта',{exact:true}).click()
  const file=await (await download).path()
  await p.keyboard.press('Escape')
  return read(file,'utf8')
}
const report=[]
for(let trial=1;trial<=3;trial++){
  let exported
  const profile='original-'+trial
  const row={trial,versions:[]}
  await run(profile,async p=>{
    for(let i=1;i<=3;i++){
      await menu(p,'Править')
      await p.selectOption('#layer','title')
      await p.frameLocator('article.chosen iframe:last-child').locator('main h1').waitFor()
      await p.fill('#versionName','Правка '+i)
      await p.fill('#fields textarea','Прогулка '+i)
      await p.click('#saveVersion')
      await p.waitForFunction(()=>document.querySelector('#results').open||(!document.querySelector('#saveVersion').disabled&&document.querySelector('#editChecks').innerText))
      assert(await p.isVisible('#results'),await p.innerText('#editChecks'))
      assert.match(await p.innerText('#report'),/Сохранено в этом браузере/)
      await p.keyboard.press('Escape')
      await p.frameLocator('article.chosen iframe').getByText('Прогулка '+i,{exact:true}).waitFor()
      console.log(trial,i,'saved')
    }
    await menu(p,'Править')
    await p.selectOption('#layer','title')
    await p.fill('#fields textarea','Черновик без сохранения')
    await p.keyboard.press('Escape')
    exported=await backup(p)
    const v=JSON.parse(exported)
    row.units=exported.length
    assert(JSON.stringify(v.edits).includes('Черновик без сохранения'))
    assert.equal(v.versions.length,3)
    const dest=lab+'/materialize-'+trial+'/.design-studio'
    for(const f of ['board','published.json','workspace.json','.gitignore','.studio'])cpSync(f,dest+'/'+f,{recursive:true})
    let parent=card,expected=await digest(read('board/'+parent,'utf8'))
    for(const [i,x] of v.versions.entries()){
      assert.equal(x.parent,parent)
      assert.equal(x.sources[0].hash,expected)
      assert.equal(x.sources[0].file,parent)
      assert.equal(x.root,card)
      assert.equal(x.hash,await digest(x.html))
      assert.equal(x.values.title.text,'Прогулка '+(i+1))
      write(dest+'/recipe.json',JSON.stringify(x.recipe))
      const proc=spawnSync(process.execPath,[import.meta.dirname+'/materialize.mjs','recipe.json'],{cwd:dest,encoding:'utf8'})
      assert.equal(proc.status,0,proc.stderr)
      assert.equal(read(dest+'/board/'+x.file,'utf8'),x.html)
      parent=x.file
      expected=x.hash
      row.versions.push({file:x.file,hash:x.hash,parent:x.parent,source:x.sources[0].hash,materialized:true})
    }
  })
  async function check(p,stage){
    const v=JSON.parse(await backup(p))
    assert.deepEqual(v.versions,JSON.parse(exported).versions)
    assert.deepEqual(v.edits,JSON.parse(exported).edits)
    for(const [i,x] of v.versions.entries()){
      await p.goto(url+'#atlas:'+x.file)
      await p.waitForFunction(f=>JSON.parse(document.querySelector('#view').dataset.context).active===f,x.file)
      await p.frameLocator('article.chosen iframe').getByText('Прогулка '+(i+1),{exact:true}).waitFor()
    }
    await menu(p,'Править')
    assert.equal(await p.inputValue('#fields textarea'),'Черновик без сохранения')
    row[stage]=v.versions.length
    console.log(trial,stage,row[stage])
  }
  await run(profile,p=>check(p,'restart'))
  const copy='restore-'+trial
  const input=lab+'/backup.json'
  write(input,exported)
  await run(copy,async p=>{
    await menu(p,'Система проекта')
    await p.setInputFiles('#import',input)
    await p.waitForSelector('article.chosen[data-file*="edit-"] iframe[srcdoc]')
    await check(p,'imported')
  })
  await run(copy,p=>check(p,'importedAfterRestart'))
  report.push(row)
  write(dir+'/recovery.json',JSON.stringify(report,null,2))
}
