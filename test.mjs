import './check.mjs'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {validate,validateHTML} from './board/manifest.js'
import {bounds,layout,fit,zoomAt,projectPoint,indexProject,intersects,comparisonColumns,snap} from './board/model.js'
import {placeBatch} from './board/canvas.js'
import {compose,channel,checkQuestions,initialQuestions,briefText} from './board/brief.js'

const data=JSON.parse(readFileSync(new URL('examples/board/board.json',import.meta.url)))
const sample={id:'test',title:'Пример',brief:'Сравнить',width:390,height:740,narrow:360,
  rounds:[{name:'Первая',variants:['a','b','c'].map(name=>({name,file:'test/'+name+'.html',idea:'Пример'}))}]}
const book={active:'test',projects:[sample]}
validate(book)
const [a,b,c]=sample.rounds[0].variants
const next=structuredClone(book)
const version={name:'Новая',file:'test/v.html',idea:'Версия',parent:a.file,
  sources:[{file:a.file,role:'base'},{file:b.file,role:'detail'}]}
next.projects[0].rounds.push({name:'Вторая',variants:[version]})
validate(next)
for(const patch of [{file:a.file},{file:'../outside.html'},{parent:c.file},{previousScreen:'missing'},
   {sources:[{file:a.file,role:'base'},{file:b.file,role:'base'}]},{parent:version.file,sources:undefined}]){
  const copy=structuredClone(next)
  Object.assign(copy.projects[0].rounds[1].variants[0],patch)
  assert.throws(()=>validate(copy))
}
const cycle=structuredClone(next)
cycle.projects[0].rounds[0].variants[1].parent=version.file
assert.throws(()=>validate(cycle),/Цикл/)
assert.throws(()=>validateHTML('<html><script src="https://invalid"></script>','bad'))
assert.throws(()=>validateHTML('<html><form method=dialog>','bad'))
const index=indexProject(sample)
const positions=layout(index)
positions[a.file]={x:0,y:8}
const placed=layout(indexProject(next.projects[0]),positions)
for(const f in positions)assert.deepEqual(placed[f],positions[f])
const result={...placed[version.file],w:390,h:740}
assert.equal(result.x,438)
for(const f in positions)assert(!intersects(result,{...positions[f],w:390,h:740}))
assert.equal(bounds([]),null)
assert.equal(fit(null,10,10,12),null)
for(const p of data.projects) {
  const idx=indexProject(p), arrangement=layout(idx)
  assert.equal(Object.keys(arrangement).length,idx.items.size)
  assert.deepEqual(layout(idx,arrangement),arrangement)
}
assert.equal(comparisonColumns(893),2)
assert.equal(comparisonColumns(476),1)
assert.deepEqual([719,720,1079,1080].map(comparisonColumns),[1,2,2,3])
const batch=[version.file,'test/w.html']
const extended=structuredClone(next.projects[0])
extended.rounds[1].variants.push({...version,file:batch[1]})
const combined=placeBatch(indexProject(extended),positions,batch,a.file)
for(const f in positions)assert.deepEqual(combined[f],positions[f])
assert.equal(combined[batch[0]].y,combined[batch[1]].y)
assert(combined[batch[0]].x+390<combined[batch[1]].x)
for(const f of batch)for(const other in positions)
  assert(!intersects({...combined[f],w:390,h:740},{...positions[other],w:390,h:740}))
const point={x:123,y:298,w:10,h:20}
let camera={x:2,y:4,z:.25}
for(const z of [.3,.4,.7,1,1.8,.25]){
  const r=projectPoint(point,camera,893,989)
  camera=zoomAt(camera,z,r.x-893/2,r.y-989/2)
  const after=projectPoint(point,camera,893,989)
  assert(Math.hypot(r.x-after.x,r.y-after.y)<1e-6)
}
assert.equal(snap([point],[{...point,x:150}],{x:26,y:0},1).x,27)
const sources=[{...a,width:360,role:'base'},{...b,width:390,role:'detail'}]
assert(!compose('new',sample,sources,'Пример').includes(a.file))
checkQuestions(initialQuestions)
assert.throws(()=>checkQuestions([{question:'Кто?',options:[{label:'Клиент'},{label:'Клиент'}]}]))
assert.throws(()=>checkQuestions([...initialQuestions,...initialQuestions]))
const brief={questions:initialQuestions,answers:initialQuestions.map(()=>({selected:[],text:''})),count:3}
brief.answers[2].selected.push('Оформление')
assert.match(compose('new',null,[],'Тарифы','',{brief}),/Сохрани компоновку и сценарий/)
assert.match(briefText('Тарифы',brief),/Оформление \(Шрифты, цвет и графику\)/)
brief.answers[2].selected.push('Компоновку')
assert.doesNotMatch(compose('new',null,[],'Тарифы','',{brief}),/Сохрани компоновку и сценарий/)
assert.match(compose('merge',sample,sources,'Правка'),/Основа.*test\/a.html.*360.*\nВзять отсюда.*test\/b.html/)
const task=compose('build',sample,sources,'Задача','Продукт')
assert(task.indexOf(a.file)<task.indexOf(b.file) && task.includes('Продукт'))
for(const n of [239,240,241,20000,20001]){
  const prefix=compose('edit',sample,[sources[0]],'Кино 🎬')
  const s=prefix.padEnd(n,'я')
  assert.equal(s.length,n)
  assert.equal(channel(s),n<=240?'element':n<=20000?'range':'copy')
}
console.log('Геометрия, сравнение, размещение, связи, задания и пороги UTF-16 проверены.')
