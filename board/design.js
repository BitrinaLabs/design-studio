// Selectors and editable properties belong to the template, never to an iframe message.
const type=['fontSize','color','fontWeight','letterSpacing']
const box=['padding','gap','backgroundColor','borderRadius']
const part=(name,selector,fields,example='')=>({name,selector,fields,example})
export const calendar='film/lake-C.html',ticket='film/park-B.html',queue='print/lake-C.html'
const filmStates=['Начало','Выбрано 18:40','Сводка · 18:40','Выбрано 16:20','Сводка · 16:20']
const orders=['1041','1042','1043','1044']
export const queueScenes=[
  ['1041',[]],['1042',[]],['1041',['1041']],['1043',[]],['1044',[]],
  ...orders.slice(1).map(n=>[n,['1041']]),
  ...orders.map(n=>[n,['1043']]),...orders.map(n=>[n,['1041','1043']])
]
export const kits={
  calendar:{states:filmStates,focus:'times',parts:{
    poster:part('Постер и маяк','header',['padding','height','backgroundColor']),
    title:part('Заголовок','h1',['text',...type],'Северный ветер'),
    caption:part('Описание','header p',['text',...type],'Авторское кино · 2026 · 1 ч 48 мин'),
    date:part('Дата слева','.date span',[...type,'marginTop']),
    times:part('Выбор сеанса','#times',['layout','theme','behavior','fontSize','gap','color','backgroundColor','borderRadius']),
    action:part('Кнопка с итогом','.action',['height','marginTop',...box,...type]),
    summary:part('Сводка','#summary h2',['text',...type],'Ваш сеанс')
  }},
  ticket:{states:filmStates,focus:'times',parts:{
    poster:part('Афиша','.poster',['height','borderRadius']),
    title:part('Заголовок','h1',['text',...type],'Северный ветер'),
    times:part('Выбор сеанса','.tickets',['gap','padding','fontSize','backgroundColor','color','borderRadius']),
    action:part('Продолжение','#continue',['height','marginTop','backgroundColor','borderRadius',...type]),
    summary:part('Сводка','#summary h2',['text',...type],'Ваш сеанс')
  }},
  queue:{states:queueScenes.map(([order,jobs],i)=>i===0?'Начало':i===2?'1041 в печати':
    'Выбран '+order+(jobs.length?' · в печати '+jobs.join(' и '):'')),focus:'list',parts:{
    bar:part('Шапка','.bar',['height','gap']),
    title:part('Заголовок','h1',['text',...type],'Очередь по сроку сдачи'),
    list:part('Строки заказов','.job',['columns','height','padding','gap','fontSize','color']),
    panel:part('Карточка заказа','aside',box),
    action:part('Запуск и отмена','#action',['height','marginTop','borderRadius','fontSize','fontWeight']),
    due:part('Срок сдачи','.due b',type),
    grid:part('Компоновка','main',['split','gap','padding'])
  }}
}
export const kitOf=v=>v?.kit
export const schema=v=>kits[kitOf(v)]||v?.editable
export const properties={
  left:['X',-4096,4096],top:['Y',-4096,4096],order:['Порядок',0,4096],
  text:['Текст'],fontSize:['Кегль',10,88],fontWeight:['Насыщенность',['400','500','600','700']],
  color:['Текст','color'],backgroundColor:['Заливка','color'],height:['Высота',18,520],
  padding:['Отступ',0,64],gap:['Интервал',0,48],borderRadius:['Радиус',0,9999],
  marginTop:['Сверху',-32,80],letterSpacing:['Трекинг',-4,9],
  layout:['Раскладка',['Строки','Билеты']],theme:['Палитра',['Море','Кинозал']],
  behavior:['Выбор',['Кнопки','Радиогруппа']],columns:['Порядок',['Срок слева','Срок справа']],
  split:['Карточка',['Справа','Слева']]
}
export const groups={layout:'Компоновка',theme:'Оформление',behavior:'Поведение'}
export const presets={
  calendar:{layout:'Строки',theme:'Море',behavior:'Кнопки'},
  ticket:{layout:'Билеты',theme:'Кинозал',behavior:'Радиогруппа'}
}
export const systems={
  film:{required:['18 мая · 16:20 / зал 1 / 450 ₽ · 18:40 / зал 2 / 590 ₽ · 21:10 / зал 1 / 690 ₽, продан.',
    'Начало без выбора. Выберите 18:40 → Продолжить → изменить сеанс → 16:20. Проверить 360 и 390 px.'],
    tokens:{'Море · акцент':'#1243b1','Чернила':'#132d50','Бумага':'#f9f8f2','Кино · акцент':'#bd281b','Ритм':8},
    components:[['Три билета',ticket,'times','Сопоставить время и цену по горизонтали'],['Сеансы строками',calendar,'times','Сравнить по вертикали'],['Продолжение с итогом',calendar,'action','Показать время и сумму у действия']]},
  print:{required:['1041 можно запустить и отменить. 1042 на проверке, запуск запрещён во всех представлениях.','920 и 1120 px · рабочие данные от 14 px, радиус поверхностей до 8 px, без теней и градиентов. Акцент из токенов.'],
    tokens:{Акцент:'#1546d5',Фон:'#f6f5f1',Бумага:'#ffffff',Текст:'#1b1b1a',Радиус:8},
    components:[['Очередь по срокам',queue,'list','Проверять сроки перед запуском'],['Детали заказа',queue,'panel','Сверять тираж и заказчика']]},
  sloy:{required:['Все четыре доклада доступны. Один и тот же доклад можно добавить и снять.'],tokens:{},components:[]}
}
export const system=p=>p.design||systems[p.example]||{required:[],tokens:{},components:[]}
export function lineage(index,file){
  const chain=[]
  while(file && !chain.includes(file)){
    chain.unshift(file)
    const v=index.items.get(file)
    file=v?.parent||v?.previousScreen
  }
  return chain
}
export function memory(project,data,index,file){
  const chain=lineage(index,file)
  const rules=data.rules.filter(r=>!r.scope||chain.includes(r.scope))
  const catalog=system(project),tokens={...catalog.tokens}
  for(const scope of ['',...chain])for(const r of rules)if(r.scope===scope&&r.type==='token')tokens[r.name]=r.value
  // Only the built-in examples use screen paths as component identifiers.
  const components=project.design?catalog.components:catalog.components.filter(([,path])=>chain.includes(path))
  return {tokens,rules,components}
}
// Follow the selected branch only. A detail is an input to one version, never
// a reason to inherit the other branch's rules, notes or approvals.
export function versionContext({project,data,index,cards},file,row=cards?.get(file)){
  // An idea rebuilt from its key has no saved trace. Match the bytes before
  // using project metadata and keep the live frame's state and identity.
  const saved=index.items.get(file)
  const same=saved&&row?.item?.file===file&&row.hash&&row.hash===(saved.hash||cards?.get(file)?.hash)
  const item=same?saved:row?.item||saved
  const record=path=>{
    const c=path===file?row:cards?.get(path)
    const v=path===file?item:c?.item||index.items.get(path)
    const {name,parent,previousScreen,recipe,locks,idea,tradeoff,request,decision,sources}=v||{}
    return {file:path,name,hash:c?.hash,parent,previousScreen,recipe,locks,idea,tradeoff,request,decision,
      sources:sources?.map(({file,hash,role,note})=>({file,hash,role,note}))}
  }
  const branch=lineage(index,file).map(record)
  // Local details and references need recipes, not inherited decisions.
  const seen=new Set(branch.map(v=>v.file)),localDetails=[]
  function collect(path){
    const source=index.items.get(path)
    if(!source?.local||seen.has(path))return
    seen.add(path)
    collect(source.parent||source.previousScreen)
    for(const s of source.sources||[])if(s.role!=='base')collect(s.file)
    const {name,recipe,parent,previousScreen,idea,locks,sources}=record(path)
    localDetails.push({file:path,hash:source.hash,name,recipe,parent,previousScreen,idea,locks,sources})
  }
  for(const v of branch)for(const s of v.sources||[])if(s.role!=='base')collect(s.file)
  const {tokens,rules,components}=memory(project,data,index,file)
  const steps=item?.route?.map(({name,goal,text,disabled,shows})=>({name,goal,text,disabled,shows:shows?.map(s=>s.text)}))
  const decisions=branch.map(v=>[v.file,v.parent&&'основа '+v.parent,v.previousScreen&&'предыдущий шаг '+v.previousScreen,
    v.idea,v.tradeoff,v.request&&'ожидает '+v.request,v.decision&&JSON.stringify(v.decision)].filter(Boolean).join(' · '))
  const context=[...system(project).required,...decisions,...rules.filter(r=>r.type!=='token').map(r=>
    (r.scope?'Ветка '+r.scope:'Весь проект')+' · '+r.name+' · '+(r.type==='component'?JSON.stringify(r.patch):r.value)+' · пример '+r.example),
    Object.keys(tokens).length?'Токены · '+JSON.stringify(tokens):'',
    ...components.map(([name,path,id,use])=>'Компонент · '+name+' · '+path+' · часть '+id+' · '+use),
    ...(steps||[]).map(s=>['Шаг',s.name,s.text,s.disabled&&'заблокировано '+s.disabled,...(s.shows||[])].filter(Boolean).join(' · '))].filter(Boolean)
  return {...branch.at(-1),trace:item?.trace,waypoint:row?.waypoint,steps,branch,context,
    localDetails:localDetails.length?localDetails:undefined}
}
export const sourceVersions=({branch=[],localDetails=[]})=>[...localDetails,...branch]
export function contextLines(project,data,index,file){
  return versionContext({project,data,index},file).context
}
export function reproduce(state){
  if(!state)return 'Не указано'
  if(state.startsWith('Сводка · '))return 'Выбрать '+state.split(' · ')[1]+' → Продолжить → '+state
  if(state==='1041 в печати')return 'Выбрать заказ 1041 → В печать'
  return state
}
export function transfer(base,details) {
  const values={},used={}
  for(const s of details)for(const group of s.groups){
    const from={...presets[s.kit],...s.values?.times}
    if(base.kit!=='calendar'||!from[group]||s.part!=='times'||s.target!=='times')return null
    if(used[group])return null
    used[group]=true
    for(const k of ({layout:['layout','gap','fontSize'],theme:['theme','color','backgroundColor','borderRadius'],behavior:['behavior']})[group])
      if(k in from)values[k]=from[k]
  }
  return Object.keys(values).length?{times:values}:null
}
export function combine(original,patch) {
  const next=structuredClone(original||{})
  for(const [id,values] of Object.entries(patch))next[id]={...next[id],...values}
  return next
}
export async function digest(code){
  const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(code))
  return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('')
}
