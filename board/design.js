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
  const tokens={...system(project).tokens}
  for(const scope of ['',...chain])for(const r of rules)if(r.scope===scope&&r.type==='token')tokens[r.name]=r.value
  return {tokens,rules}
}
export function contextLines(project,data,index,file){
  const {tokens,rules}=memory(project,data,index,file)
  const v=index.items.get(file)
  const components=system(project).components.filter(([,path])=>lineage(index,file).includes(path)).map(([name,path,id,use])=>name+' · '+path+' · часть '+id+' · '+use)
  const decisions=chainInfo(index,file)
  return [...system(project).required,...decisions,...rules.filter(r=>r.type!=='token').map(r=>
    (r.scope?'Ветка '+r.scope:'Весь проект')+' · '+r.name+' · '+(r.type==='component'?JSON.stringify(r.patch):r.value)+' · пример '+r.example),
    Object.keys(tokens).length?'Токены · '+JSON.stringify(tokens):'',
    ...components.map(s=>'Компонент · '+s),v?.tradeoff,v?.idea&&'Гипотеза · '+v.idea].filter(Boolean)
}
function chainInfo(index,file){
  return lineage(index,file).map(path=>{
    const v=index.items.get(path)
    if(!v)return ''
    return [path,v.previousScreen&&'предыдущий шаг '+v.previousScreen,v.idea,v.tradeoff,v.request&&'ожидает '+v.request,
      v.decision&&JSON.stringify(v.decision)].filter(Boolean).join(' · ')
  })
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
