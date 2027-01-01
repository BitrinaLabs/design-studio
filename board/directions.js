import {digest} from './design.js'
import {validateHTML,validateRoute,validateLayers} from './manifest.js'

// Both the app and the CLI compile the same inert data. Template scripts only
// execute in a sandboxed prototype. Nothing in a project is imported as JS.
export function directionData(source){
  const raw=source.match(/<script id="directions" type="application\/json">([\s\S]*?)<\/script>/)?.[1]
  if(!raw)throw Error('Не найдены слои идей')
  const kit=JSON.parse(raw)
  if(kit.preview&&(!Array.isArray(kit.preview)||kit.preview.length!==2||!kit.preview.every(n=>Number.isSafeInteger(n)&&n>0)))throw Error('Проверьте размер превью')
  kit.phone=kit.preview?.[0]<=480?kit.preview:null
  return kit
}
export async function readKit(project,source){
  validateHTML(source,project.id)
  if(!source.includes('data-choice=""'))throw Error('Не найдены слои идей')
  const kit=directionData(source)
  if(kit.project!==project.id||!Array.isArray(kit.layers)||!kit.layers.length)throw Error('Проверьте проект и слои')
  for(const {title,items,names} of kit.layers){
    const unique=new Set()
    if(!title||!Array.isArray(items)||items.length<2)throw Error('Каждому слою нужны название и варианты')
    if(names&&!Object.values(names).every(list=>Array.isArray(list)&&list.length===items.length))throw Error('Не хватает названий у слоя '+title)
    for(const [id,name,idea] of items){
      if(typeof id!=='string'||!/^[a-z0-9-]+$/.test(id)||unique.has(id)||!name||!idea)throw Error('Проверьте вариант · '+id)
      unique.add(id)
    }
  }
  // The original film kit has an emphasised second word. Keep the published
  // template and its hash intact, including for exported recipes.
  if(project.example==='film'&&kit.editable?.parts.title?.selector==='h1'&&source.includes('Северный <em>ветер</em>')){
    const parts=kit.editable.parts
    parts.title={...parts.title,fields:['text',...parts.title.fields],emphasis:true}
    parts.content={name:'Выбор сеанса',selector:'main',fields:['gap','padding']}
    parts.times={name:'Сеансы',selector:'#times',parent:'content',fields:['color']}
    parts.date.parent=parts.primary.parent='content'
  }
  if(kit.editable)validateLayers(kit.editable,project.id)
  kit.source=source
  kit.hash=await digest(source)
  if(project.ideasHash&&project.ideasHash!==kit.hash)throw Error('Изменился исходник идей проекта')
  kit.route??=project.route
  validateRoute(kit.route)
  for(const route of Object.values(kit.routes||{}))validateRoute(route)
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
  const target=focus==='style'?'Сохрани компоновку и сценарий. Сравни шрифты, палитру, ритм, изображения и оформление состояний.':
    focus==='branch'?'Сохрани выбранное решение. Меняй только открытую для поиска часть, чтобы различия было легко сравнить.':
    'Сравни композицию первого экрана, порядок чтения, группировку содержимого и положение главного действия. Учитывай границы из брифа.'
  return ['Один экран, общая задача, функции и данные. Учитывай правила продукта. Не добавляй функции ради разнообразия.',target,
    'Наметь '+Math.max(10,count*2)+' эскизов. Для каждого определи главный акцент, сетку, роли шрифтов, палитру и приём, связанный с содержанием.',
    'Сверь эскизы с брифом и историей до вёрстки. '+(count===null?
      'Число решений возьми из запроса. Если его нет, используй правило первого набора из WORKFLOW.md.':
      'Отбери '+count+' различимых решений. '+(action==='new'?'Число из поля брифа имеет приоритет.':'Явное число из запроса важнее.')),
    ...(action==='new'?['Для одного макета используй обычную серию. Для набора передай согласованное число в create-project через --count=N'+(focus==='style'?' вместе с --focus=style':'')+'.']:[]),
    ...(count===1?[]:['Для каждого варианта найди самый похожий. Сравни пару без подписей в --review на обеих ширинах, на одних данных в момент выбора и сразу после действия.',
      (focus==='style'?'Назови видимое отличие оформления в этих состояниях.':'Покажи, в каком случае из брифа каждый вариант упрощает выбор и чем за это приходится платить.')+
      ' Не приписывай человеку предпочтений. Замени повторы и снова проверь пару.']),
    'Опиши editable со слоями, именами, вложенностью parent, полями text и gap там, где они работают, и допустимым перемещением move. Проверь видимость и границы на обеих ширинах.',
    'Назови варианты по видимым отличиям. Проверь результат действия, отказ и возврат в каждом макете.']
}
