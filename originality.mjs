import {realpathSync,writeFileSync,readFileSync as read,rmSync,mkdtempSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
import {join,resolve} from 'node:path'
import {digest} from './board/design.js'
import assert from 'node:assert/strict'

// Publication regressions. Use a disposable copy even when run from a live installation.
import {initialize} from './workspace.mjs'
import {addAtlas} from './fixtures/atlas.mjs'
const root=mkdtempSync(join(process.cwd(),'.studio-test-diversity-'))
try{
  const dir=initialize(root,true).dir
  await addAtlas(dir)
  process.chdir(dir)
  const raw=read('board/board.json','utf8'),book=JSON.parse(raw)
  const project=book.projects.find(p=>p.id==='atlas')
  const v=project.rounds.flatMap(r=>r.variants).find(v=>v.file==='atlas/round-01-cards.html')
  const html=read('board/'+v.file,'utf8'),hash=await digest(html)
  const sources=[{file:v.file,hash,role:'base'}]
  const write=(name,body)=>writeFileSync(join(dir,name),body)
  const baseline=read('published.json')
  function check(variants,expected,label){
    const data=structuredClone(book)
    data.projects.find(p=>p.id==='atlas').rounds.push({name:'Контрольный раунд',variants})
    write('next.json',JSON.stringify(data))
    const result=spawnSync(process.execPath,[join(import.meta.dirname,'check.mjs'),'next.json','--task=task.json',...(expected?['--publish']:[])],{cwd:dir,encoding:'utf8'})
    if(expected){
      assert.equal(result.status,1,result.stdout)
      assert.match(result.stderr,expected)
    }else assert.equal(result.status,0,result.stderr)
    assert.equal(read(join(dir,'board/board.json'),'utf8'),raw)
    assert.deepEqual(read(join(dir,'published.json')),baseline)
    console.log(expected?result.stderr.split('\n')[0]:label)
  }
  const task={action:'more',focus:'open',sources,manifest:await digest(raw),target:v.file,root:realpathSync(resolve(dir,'board')),view:{project:project.id,visible:[{file:v.file,branch:[]}]},explored:[]}
  write('task.json',JSON.stringify({...task,count:3}))
  const copies=['Настройка','Репетиция','Запуск'].map((name,i)=>{
    const file='atlas/repeat-'+i+'.html'
    write('board/'+file,html+'\n<!-- invisible '+i+' -->')
    return {file,name,parent:v.file,sources,idea:name,decision:{approach:name,reason:'Контроль',facts:project.brief},tradeoff:'Тест',editable:v.editable}
  })
  check(copies,/Повтор экрана и сценария/)
  write('task.json',JSON.stringify({...task,count:1}))
  write('board/'+copies[0].file,html+'<style>main h1{color:#222446!important}</style>')
  check([copies[0]],/Совпадают композиция и действия/)
  write('task.json',JSON.stringify({...task,count:1,focus:'style'}))
  check([copies[0]],null,'Принято · явный запрос на визуальную вариацию')
  const alt=structuredClone(copies[0])
  const action=alt.editable.parts.action
  const routeButton=action.selector
  action.selector='#guide'
  alt.route=[{name:'Путеводитель',click:'#guide',text:'Городские прогулки'},{name:'Назад',click:'#back',text:'Открыть маршрут'},
    {name:'Маршрут',click:routeButton,text:'Путь вдоль реки'},{name:'Возврат',click:'#back',text:'Открыть маршрут'}]
  write('task.json',JSON.stringify({...task,count:1}))
  const start=html+'<style>#tools{flex-direction:column}#guide{order:-1}</style>'
  write('board/'+alt.file,start)
  check([alt],null,'Принято · путеводитель первым, маршрут и возврат доступны')
  write('board/'+alt.file,start+'<style>#primary{display:none!important}</style>')
  check([alt],/Маршрут · действие недоступно/)

}finally{process.chdir(import.meta.dirname);rmSync(root,{recursive:true})}
