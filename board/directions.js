import {digest} from './design.js'
import {validateHTML} from './manifest.js'

// Both the app and the CLI compile the same inert data. Template scripts only
// execute in a sandboxed prototype. Nothing in a project is imported as JS.
export async function readKit(project,source){
  validateHTML(source,project.id)
  const raw=source.match(/<script id="directions" type="application\/json">([\s\S]*?)<\/script>/)?.[1]
  if(!raw||!source.includes('data-choice=""'))throw Error('Не найдены слои идей')
  const kit=JSON.parse(raw)
  if(kit.project!==project.id||!Array.isArray(kit.layers)||!kit.layers.length)throw Error('Проверьте проект и слои')
  if(kit.preview&&(!Array.isArray(kit.preview)||kit.preview.length!==2||!kit.preview.every(n=>Number.isSafeInteger(n)&&n>0)))throw Error('Проверьте размер превью')
  for(const {title,items,names} of kit.layers){
    const unique=new Set()
    if(!title||!Array.isArray(items)||items.length<2)throw Error('Каждому слою нужны название и варианты')
    if(names&&!Object.values(names).every(list=>Array.isArray(list)&&list.length===items.length))throw Error('Не хватает названий у слоя '+title)
    for(const [id,name,idea] of items){
      if(typeof id!=='string'||!/^[a-z0-9-]+$/.test(id)||unique.has(id)||!name||!idea)throw Error('Проверьте вариант · '+id)
      unique.add(id)
    }
  }
  kit.source=source
  kit.hash=await digest(source)
  if(project.ideasHash&&project.ideasHash!==kit.hash)throw Error('Изменился исходник идей проекта')
  kit.route??=project.route
  for(const entry of kit.layers[0].items)resolve(kit,first(entry))
  return kit
}
export const first=entry=>[entry[0],...(entry[3]||[])].join('.')
export function resolve(kit,key){
  const values=key.split('.')
  const parts=kit.layers.map(({items,names},i)=>{
    const row=items.findIndex(([id])=>id===values[i])
    if(row<0)return
    const variation=names?.[values[0]]?.[row]
    return variation?[items[row][0],variation,items[row][2]]:items[row]
  })
  if(values.length!==parts.length||parts.includes(undefined))throw Error('Идея из другого набора · '+key)
  return parts
}
export function variants(kit,base='',axis=0){
  if(!base)return kit.layers[0].items.map(first)
  const ids=resolve(kit,base).map(row=>row[0])
  const firstRound=kit.layers[0].items.some(item=>first(item)===base)
  return kit.layers[axis].items.filter(([id])=>id!==ids[axis]).map(([id,,,defaults])=>{
    const choice=ids.with(axis,id)
    if(firstRound&&defaults)choice.splice(axis+1,defaults.length,...defaults)
    return choice.join('.')
  })
}
// One representative per decision. Keep the chosen prefix. Prefer combinations
// that show different parts, then ones that reuse a specifically liked part.
export function anotherRound(kit,base,axis,{seen,pins,excluded}){
  const taken=new Set([...seen,...pins,...excluded])
  const keep=base?base.split('.').slice(0,axis):[]
  const liked=pins.map(key=>key.split('.'))
  const avoided=excluded.map(key=>key.split('.'))
  const rows=kit.layers.slice(axis).reduce((a,l)=>a.flatMap(t=>l.items.map(([id])=>[...t,id])),[keep])
    .filter(ids=>!taken.has(ids.join('.')))
  const past=seen.map(k=>k.split('.')).filter(row=>keep.every((v,i)=>v===row[i]))
  const chosen=[]
  const overlap=(a,b)=>a.slice(axis).filter((id,i)=>b[i+axis]===id).length
  for(const [id] of kit.layers[axis].items){
    if(base&&id===base.split('.')[axis])continue
    const bucket=rows.filter(t=>t[axis]===id)
    if(!bucket.length)continue
    const same=(a,set)=>Math.max(0,...set.map(b=>overlap(a,b)))
    const here=past.filter(row=>row[axis]===id)
    const priority=a=>[
      here.filter(row=>row[axis+1]===a[axis+1]).length,
      same(a,avoided),same(a,here),same(a,chosen),
      here.reduce((n,row)=>n+overlap(a,row),0),
      -same(a,liked),same(a,base?[base.split('.')]:[])
    ]
    const sorted=bucket.map(a=>[a,priority(a)]).sort(([,a],[,b])=>{
      for(const i in a)if(a[i]!==b[i])return a[i]-b[i]
      return 0
    })
    chosen.push(sorted[0][0])
  }
  return chosen.map(t=>t.join('.'))
}
export function renderDirection(kit,key){
  resolve(kit,key)
  return kit.source.replace('data-choice=""','data-choice="'+key+'"')
}
export async function makeDirection(kit,key){
  const parts=resolve(kit,key)
  const html=renderDirection(kit,key)
  const hash=await digest(html)
  const file=kit.project+'/edit-'+hash+'.html'
  const recipe={renderer:4,project:kit.project,kitHash:kit.hash,key,hash,file}
  const name=parts.map(row=>row[1]).join(' · ')
  const idea=parts.map(row=>row[2]).join(' ')
  const route=kit.routes?.[parts.slice(0,2).map(p=>p[0]).join('.')]||kit.routes?.[parts[0][0]]||kit.route
  const decision={approach:name,reason:parts[0][2],facts:kit.facts}
  return {file,name,idea,tradeoff:kit.costs?.[parts[0][0]],decision,local:true,html,hash,recipe,route,editable:kit.editable}
}
export async function recoverDirection(project,source,recipe){
  const kit=await readKit(project,source)
  if(kit.hash!==recipe.kitHash||project.id!==recipe.project)throw Error('Изменился набор идей. Используйте сохранённый HTML.')
  const result=await makeDirection(kit,recipe.key)
  if(recipe.hash!==result.hash||recipe.file!==result.file)throw Error('Изменилась сборка идеи')
  return result
}
export function ideaSummary(kit,key){
  return {key,parts:resolve(kit,key).map(([,name,idea],i)=>({layer:kit.layers[i].title,name,idea}))}
}
export function planning(action,focus='open',count=6){
  if(!['more','new','explore'].includes(action))return []
  const target=focus==='style'?'Сохрани сценарий. Разведи масштаб, форму, типографику и визуальную иерархию.':
    focus==='branch'?'Сохрани выбранную идею и явные ограничения. Развивай разные способы выполнить её, включая один неожиданный.':
    'Разведи главные объекты экрана, способы взаимодействия и результаты первого шага. Сохрани данные и обязательные исходы.'
  return [target,
    'Наметь '+Math.max(10,count*2)+' гипотез. До кода рассмотри цель, ограничения, тревогу человека, нехватку времени и делегирование. Убери повторы истории.',
    'Попробуй начать с результата, заменить инструкцию работающим примером, сменить роль или единицу сравнения. Проверь применимость, отбрось чуждые задаче ходы.',
    'Отбери '+count+' различимых решений. Для одного возьми принцип из смежного продукта. Для самого непривычного объясни пользу и риск. Число можно уточнить в запросе.',
    'Укажи, что увидит человек, что он сделает, чем это поможет и каков компромисс. Пройди главные действия и возврат.',
    'Скрой подписи, проверь силуэты и последствия первого действия на двух ширинах. Назови ближайший аналог в истории. Замени повторы до показа.']
}
