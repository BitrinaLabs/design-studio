import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {mkdtempSync,readFileSync as read,writeFileSync as write,existsSync,readdirSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {initialize} from './workspace.mjs'
import {launch,verifyScreens} from './browser-check.mjs'
import {digest} from './board/design.js'

const root=mkdtempSync(join(process.cwd(),'.studio-test-generation-'))
try{
  const {dir}=initialize(root)
  const path=file=>join(dir,file)
  const run=(...args)=>spawnSync(process.execPath,['studio.mjs',...args,'--project',root],{encoding:'utf8'})
  const create=(...flags)=>run('create-project','project.json','directions.html','candidate.json',...flags)
  const project={id:'trip',title:'Прогулка',brief:'Выбор маршрута',width:390,narrow:360,height:740,
    route:[{name:'Дальше',click:'#go',text:'Маршрут'},{name:'Назад',click:'#back',text:'Выбрать'}]}
  write(path('project.json'),JSON.stringify(project))
  // The pictures and buttons match. Only the visible result of the action differs.
  write(path('directions.html'),`<!doctype html><html data-choice=""><script id="directions" type="application/json">
  {"project":"trip","layers":[{"title":"Вид","items":[["time","Время","Срок"],["length","Длина","Расстояние"]]}]}
  </script><body><form><input placeholder="A &amp; B"><button type="button" id="go">Выбрать</button>
  <button type="button" id="back" hidden>Назад</button></form><output></output>
  <script>
  const result=document.querySelector('output')
  go.onclick=()=>{go.hidden=true;back.hidden=false;result.textContent='Маршрут · '+(document.documentElement.dataset.choice==='time'?'15 мин':'1 км')}
  back.onclick=()=>{go.hidden=false;back.hidden=true;result.textContent=''}
  </script></html>`)
  assert.match(create('--count=3').stderr,/Заказано направлений · 3.*2/)
  for(const flags of [['--count=2','--count=2'],['--count=0'],['--count=2.1'],['--focus=other'],['--unknown']])
    assert.match(create(...flags).stderr,/Проверьте параметры/)
  assert(!existsSync(path('candidate.json')))
  assert.deepEqual(readdirSync(path('board')),['board.json'])
  const made=create('--focus=style','--count=2')
  assert.equal(made.status,0,made.stderr)
  const book=JSON.parse(read(path('candidate.json')))
  const first=book.projects[0].rounds[0]
  assert.deepEqual(first.exploration,{focus:'style',count:2,files:first.variants.map(v=>v.file)})
  const before=read(path('board/board.json'))
  for(const change of [r=>r.exploration.count++,r=>r.exploration.files.reverse(),r=>{r.exploration.files.pop();r.variants.pop()},
    r=>{delete r.exploration.count;r.exploration.files.pop()},(r,p)=>delete p.ideasHash]){
    const copy=structuredClone(book)
    change(copy.projects[0].rounds[0],copy.projects[0])
    write(path('changed.json'),JSON.stringify(copy))
    for(const mode of ['--review','--publish']){
      const bad=run('check','changed.json',mode)
      assert.equal(bad.status,1,bad.stdout)
      assert.match(bad.stderr,/Первая серия/)
    }
    assert.deepEqual(read(path('board/board.json')),before)
  }
  assert.deepEqual(readdirSync(path('.studio')),[])
  const review=run('check','candidate.json','--review')
  assert.equal(review.status,0,review.stderr)
  const index=review.stdout.match(/Сравнение без подписей · (.*)/)[1]
  const browser=await launch()
  try{
    const p=await browser.newPage({viewport:{width:720,height:900}})
    await p.context().setOffline(true)
    await p.goto(pathToFileURL(index).href)
    assert.equal(await p.locator('iframe[sandbox="allow-scripts"]').count(),4)
    assert.doesNotMatch(await p.innerText('body'),/trip|edit-|Время|Длина/)
    await p.locator('#pick2').check()
    assert.deepEqual(await p.locator('figcaption:visible').allInnerTexts(),['Вариант 2','Вариант 2'])
    await p.locator('#pick1').check()
    for(const i of [0,1]){
      const row=p.locator('section').nth(i)
      const left=row.frameLocator('iframe').first(),right=row.frameLocator('iframe').last()
      assert.equal(await left.locator('body').evaluate(()=>innerWidth),[360,390][i])
      await left.locator('input').fill('Локальный ввод')
      await left.locator('#go').click()
      assert.equal(await right.locator('output').innerText(),'')
      await right.locator('#go').click()
      await p.locator('#shots').check()
      assert(await row.locator('img').first().evaluate(n=>n.naturalWidth>0))
      await p.locator('#shots').uncheck()
      assert.match(await left.locator('output').innerText(),/15 мин/)
      assert.match(await right.locator('output').innerText(),/1 км/)
      await left.locator('#back').click()
      assert.equal(await left.locator('input').inputValue(),'Локальный ввод')
    }
  }finally{await browser.close()}
  const published=run('check','candidate.json','--browser','--publish')
  assert.equal(published.status,0,published.stderr)
  const sweep=run('directions-test','trip','.studio/sweep','all')
  assert.equal(sweep.status,0,sweep.stdout+' '+sweep.stderr)
  // Negative control in the same disposable lab. The two routes now display
  // exactly the same distance. The picture alone did not catch the difference.
  const kit=path('board/ideas/trip.html')
  const duplicate=read(kit,'utf8').replace('15 мин','1 км')
  assert(!duplicate.includes('15 мин')&&duplicate.match(/1 км/g)?.length===2)
  write(kit,duplicate)
  const fixture=JSON.parse(read(path('board/board.json')))
  fixture.projects[0].ideasHash=await digest(duplicate)
  write(path('board/board.json'),JSON.stringify(fixture))
  const repeated=run('directions-test','trip','.studio/repeated','initial')
  assert.equal(repeated.status,1,repeated.stdout)
  assert.match(repeated.stderr,/одинаковый снимок и сценарий/)
  console.log('Первая серия · число, порядок, изоляция, результат действия, снимки и возврат')
}finally{rmSync(root,{recursive:true})}

const print=JSON.parse(read('examples/board/board.json')).projects.find(p=>p.example==='print')
const original=print.rounds[0].variants[0],file='print/copy.html'
const html=read('examples/board/'+original.file,'utf8')
print.rounds=[{name:'Контроль',variants:[original,{file,name:'Копия',idea:'Проверка'}]}]
const check=delta=>verifyScreens({projects:[print]},new Map([[original.file,html],[file,html+'<script>'+delta+'</script>']]),null,new Set([file]),true)
await assert.rejects(check(`document.querySelector('thead button').setAttribute('aria-label','Сортировать заказы')`),/Повтор экрана и сценария/)
await assert.rejects(check(`document.body.insertAdjacentHTML('beforeend','<svg style="position:absolute;top:0;width:8px;height:8px"></svg>')`),/Повтор экрана и сценария/)
await assert.rejects(check(`document.querySelector('tbody').rows[2].querySelector('button').disabled=true`),/1043 · недоступен запуск/)
console.log('Оттиск · невидимые правки имени и разметки, блокировка заказа 1043 отклонены')
