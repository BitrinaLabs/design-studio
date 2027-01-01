// Exercise the actual archive from two unrelated repositories, with one browser origin.
import {strict as assert} from 'node:assert'
import {execFileSync,spawn,spawnSync} from 'node:child_process'
import {mkdtempSync,mkdirSync,writeFileSync as write,readFileSync as read,rmSync,realpathSync,existsSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {once} from 'node:events'
import {createInterface} from 'node:readline'
import {launch} from './browser-check.mjs'

const lab=realpathSync(mkdtempSync(join(tmpdir(),'studio-install-')))
const tools=join(lab,'tools')
const cli=join(tools,'node_modules','.bin','design-studio')
const git=(cwd,...args)=>execFileSync('git',args,{cwd,encoding:'utf8'}).trim()
const run=(cwd,...args)=>execFileSync(cli,args,{cwd,encoding:'utf8'})
const project={id:'film',title:'Профиль',brief:'Частные данные',width:600,height:620,narrow:360,
  route:[{name:'Дальше',click:'#save',text:'Готово'},{name:'Назад',click:'#back',text:'Профиль'}]}
const html=`<!doctype html><html data-choice=""><head><meta charset="utf-8">
<style>[data-choice="wide"] button{width:100%}button{height:48px}</style>
<script id="directions" type="application/json">
{"project":"film","facts":"Профиль","layers":[{"title":"Вид","items":[["wide","Широкая","По ширине"],["small","Малая","По содержимому"]]}]}
</script></head><body>
<h1>Профиль</h1><button id="save">Дальше</button><button id="back" hidden>Назад</button>
<script>for(const b of document.querySelectorAll('button'))b.onclick=()=>{
document.querySelector('h1').textContent=b.id==='save'?'Готово':'Профиль'
for(const item of document.querySelectorAll('button')) item.hidden=!item.hidden
}</script></body></html>`
function prepare(name){
  const root=join(lab,name),dir=join(root,'.design-studio')
  mkdirSync(root)
  git(root,'init','-q')
  mkdirSync(join(root,'components'))
  write(join(root,'components/Button.tsx'),'export const Button=1')
  write(join(root,'AGENTS.md'),'Existing instructions')
  write(join(root,'DESIGN.md'),'Local design')
  write(join(root,'theme.css'),'button{color:navy}')
  write(join(root,'.env'),'PRIVATE_INPUT=private')
  write(join(root,'.gitignore'),'.env\n')
  git(root,'add','.')
  const original=git(root,'write-tree')
  run(join(root,'components'),'init')
  const info=JSON.parse(run(root,'context'))
  assert.equal(info.root,root)
  // Both positions must resolve the requested folder from a different cwd.
  assert.deepEqual(JSON.parse(run(tools,'--project',root,'context')),info)
  assert.deepEqual(JSON.parse(run(tools,'context','--project',root)),info)
  assert(!existsSync(join(tools,'.design-studio')))
  const local=join(dir,'WORKFLOW.md')
  assert.deepEqual(info.workflow,{engine:join(tools,'node_modules','design-studio','WORKFLOW.md'),local,status:'same'})
  write(local,'Правила этого проекта')
  run(root,'init')
  assert.equal(JSON.parse(run(root,'context')).workflow.status,'different')
  assert.equal(read(local,'utf8'),'Правила этого проекта')
  assert.deepEqual(info.components,['components/Button.tsx'])
  assert.deepEqual(info.themes,['theme.css'])
  assert(info.instructions.includes('DESIGN.md'))
  assert(!existsSync(join(root,'package.json')))
  write(join(dir,'project.json'),JSON.stringify(project))
  write(join(dir,'directions.html'),html)
  return {root,dir,original}
}
let service,browser
async function start(root,port=0){
  service=spawn(cli,['start'],{cwd:root,env:{...process.env,STUDIO_PORT:String(port)},stdio:['ignore','pipe','inherit']})
  for await(const line of createInterface({input:service.stdout})){
    if(line.startsWith('http://localhost:'))return line
  }
  throw Error('Нет адреса сервера')
}
async function stop(){
  if(service&&service.exitCode===null&&service.signalCode===null){
    const closed=once(service,'exit')
    service.kill()
    await closed
  }
}
try{
  const npm=(cwd,...args)=>execFileSync('npm',args,{cwd,encoding:'utf8'})
  mkdirSync(tools)
  const [pack]=JSON.parse(npm(process.cwd(),'pack','--json','--ignore-scripts','--pack-destination',tools))
  npm(tools,'install','--prefer-offline','--ignore-scripts','--no-fund','--no-audit','./'+pack.filename)
  const one=prepare('product A'),two=prepare('product B')
  const url=await start(one.root)
  assert(run(one.root,'start').includes(url))
  browser=await launch()
  const p=await browser.newPage()
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  p.setDefaultTimeout(10500)
  const state=()=>p.locator('#view').evaluate(el=>JSON.parse(el.dataset.context))
  await p.goto(url)
  await p.locator('#welcome').waitFor()
  assert.equal((await state()).mode,'empty')
  assert.equal((await state()).project,null)
  assert.deepEqual((await state()).approved,[])
  await p.click('#startBrief')
  await p.fill('#prompt','Тарифы')
  await p.getByText('Команда',{exact:true}).click()
  await p.click('#finishBrief')
  assert.match(await p.innerText('#briefReview'),/Команда/)
  await p.keyboard.press('Escape')
  await p.click('#welcomeDrafts')
  await p.getByText('Бриф проекта · Тарифы',{exact:true}).click()
  assert.equal(await p.inputValue('#prompt'),'Тарифы')
  await p.keyboard.press('Escape')
  for(const path of ['.env','workspace.json','project.json','AGENTS.md','published.json','components/Button.tsx'])
    assert.equal((await fetch(url+path)).status,404,path)
  // Follow the publisher's link while its gallery is still loading.
  const gallery=Promise.withResolvers()
  await p.route('**/ideas/film.html',async request=>{
    await gallery.promise
    await request.continue()
  },{times:1})
  for(const {root,dir,original} of [one,two]){
    const style=root===two.root
    run(root,'create-project','project.json','directions.html','candidate.json',...style?['--focus=style']:[])
    const series=JSON.parse(read(join(dir,'candidate.json'))).projects[0].rounds[0]
    assert.equal(series.exploration.focus,style?'style':'open')
    run(root,'check','candidate.json','--review')
    run(root,'check','candidate.json','--browser','--publish')
    const manifest=read(join(dir,'board/board.json'),'utf8')
    run(root,'init','--demo')
    assert.equal(read(join(dir,'board/board.json'),'utf8'),manifest)
    assert.equal(JSON.parse(manifest).projects.length,1)
    git(root,'add','.')
    assert.equal(git(root,'write-tree'),original)
    assert.equal(git(root,'status','--porcelain','--untracked-files=all').includes('.design-studio'),false)
  }
  await p.locator('#welcome').waitFor({state:'hidden'})
  await p.waitForFunction(()=>document.querySelector('#status').textContent==='Загрузка…')
  assert.equal(p.url(),url+'#film:ideas')
  assert.equal((await state()).mode,'ideas')
  const first=JSON.parse(read(join(one.dir,'board/board.json'))).projects[0].rounds[0].variants[0].file
  assert.match((await fetch(url+first)).headers.get('content-type'),/^text\/plain/)
  const open=async()=>{
    await p.goto(url+'#film:'+first)
    gallery.resolve()
    await p.frameLocator('article.chosen iframe').locator('#save').waitFor()
    if(!await p.locator('article.live').count()){
      await p.click('article.chosen .play')
      await p.click('#launch button:first-of-type')
    }
    await p.waitForFunction(()=>JSON.parse(document.querySelector('#view').dataset.context).visible[0]?.hash)
  }
  await open()
  await p.click('#pinNote')
  await p.locator('article.live .cover').click({position:{x:50,y:50}})
  await p.fill('#comment','Только в проекте А')
  await p.click('#saveNote')
  await p.reload()
  await open()
  const view=await state()
  assert.equal(view.visible[0].notes[0].text,'Только в проекте А')
  for(const {dir} of [one,two])write(join(dir,'view.json'),JSON.stringify(view))
  run(one.root,'capture','edit','Проверить','view.json')
  git(one.root,'add','.')
  assert.equal(git(one.root,'write-tree'),one.original)
  await stop()
  assert.equal(await start(two.root,new URL(url).port),url)
  await p.reload()
  await open()
  const other=await state()
  assert.notEqual(other.studio,view.studio)
  assert.equal(other.visible[0].notes?.length??0,0)
  assert.notEqual(spawnSync(cli,['capture','edit','Чужая вкладка','view.json'],{cwd:two.root}).status,0)
  assert.deepEqual(errors,[])
  git(two.root,'add','-f','.design-studio/project.json')
  assert.match(spawnSync(cli,['init'],{cwd:two.root,encoding:'utf8'}).stderr,/Git отслеживает/)
  console.log('Архив, пустой старт, подключение, публикация, Git и изоляция двух проектов проверены.')
}finally{
  await browser?.close()
  await stop()
  rmSync(lab,{recursive:true,force:true})
}
