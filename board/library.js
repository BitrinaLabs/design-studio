import {$,node,button,field,select} from './ui.js'
import {memory,system,kitOf,lineage,schema,versionContext,properties} from './design.js'

const ruleText=r=>r.name+' · '+(r.patch?Object.entries(r.patch).map(([k,v])=>(properties[k]?.[0]||k)+' '+v).join(', '):r.value)
const contribution=s=>s.note||(s.role==='detail'?'Деталь не уточнена':'')
const sourceRole={base:'Основа',detail:'Деталь',reference:'Ориентир'}

export function showRules(root,rules){
  for(const r of rules)if(r.type!=='token'){
    node(root,'p',ruleText(r))
    node(root,'small',(r.scope?'Ветка · '+r.scope:'Весь проект')+(r.example&&r.example!==r.scope?' · Пример · '+r.example:''))
  }
}
function showDecision(root,{idea,name,tradeoff,request,decision}){
  const seen=new Set([name])
  for(const [label,text] of [['',idea],['Решение',decision?.approach],['Почему',decision?.reason],
    ['Условия',decision?.facts],['Ограничение',tradeoff],['Ожидает доработки',request]]){
    if(!text||seen.has(text))continue
    seen.add(text)
    const line=node(root,'p')
    if(label)node(line,'strong',label+' · ')
    line.append(text)
  }
}
function showProject(root,{project,index},v,{tokens,components},required=true){
  if(v.locks?.length)node(root,'p','Закреплено · '+v.locks.map(k=>schema(index.items.get(v.file))?.parts[k]?.name||k).join(', '))
  if(required&&system(project).required.length){
    node(root,'strong','Правила проекта')
    for(const text of system(project).required)node(root,'p',text)
  }
  for(const [name,path,id,use] of components){
    node(root,'p','Компонент · '+name+' · '+use)
    node(root,'small',path+' · часть '+id)
  }
  const palette=Object.entries(tokens).map(([k,v])=>k+' '+v)
  if(palette.length)node(root,'small',palette.join(' · '))
  if(v.hash)node(root,'small','SHA-256 · '+v.hash)
}

// Keep the full agent context in the snapshot. Only the selected branch
// contributes rules. A borrowed detail contributes its source and note.
export function showConditions(root,session,v,required=true){
  const {project,index,data}=session
  const {atApproval,current,transition,branch,steps}=v
  const settings=memory(project,data,index,v.file)
  if(atApproval?.state)node(root,'p','При отметке · '+atApproval.state+(atApproval.width?' · '+atApproval.width+' px':''))
  if(current?.state&&current.state!==atApproval?.state)node(root,'p','Сейчас · '+current.state)
  if(transition.expected)node(root,'p','Предыдущий экран · '+transition.expected)
  if(v.parent)node(root,'p','Основа · '+v.parent)
  for(const entry of branch)for(const source of entry.sources||[]){
    if(source.role==='base'&&!source.note)continue
    const name=index.items.get(source.file)?.name
    const label=sourceRole[source.role]+(entry.file!==v.file?' для «'+entry.name+'»':'')
    const line=node(root,'p')
    node(line,'strong',label+(name?' · '+name:''))
    const note=contribution(source)
    if(note)node(root,'p',note)
    node(root,'small',source.file)
  }
  showDecision(root,v)
  showRules(root,settings.rules)
  showProject(root,session,v,settings,required)
  if(steps?.length){
    const checks=steps.length>1?node(root,'details'):root
    if(checks!==root)node(checks,'summary','Проверка сценария · '+steps.length)
    for(const s of steps){
      const facts=s.shows?.join(' · ')
      node(checks,'p',[s.name,!facts?.includes(s.text)&&s.text,facts].filter(Boolean).join(' · '))
      if(s.disabled)node(checks,'small','Недоступно · '+s.disabled)
    }
  }
  if(branch.length>1){
    const history=node(root,'details')
    node(history,'summary','Решения в этой ветке')
    for(const [i,entry] of branch.slice(0,-1).entries()){
      const label=branch[i+1].parent===entry.file?'Основа':'Предыдущий шаг'
      node(history,'p',label+' · '+entry.name)
      node(history,'small',entry.file)
      showDecision(history,entry)
    }
  }
}

export function openVersion({project,index,data,file,cards,preview,report}){
  const dialog=$('commands'),root=$('options'),title=dialog.querySelector('h2')
  title.textContent='О версии'
  title.id='commandsTitle'
  dialog.setAttribute('aria-labelledby',title.id)
  root.replaceChildren()
  const info=node(root,'div','','versionInfo')
  const v=versionContext({project,index,data,cards},file)
  const settings=memory(project,data,index,file)
  const show=(label,path,caption)=>{
    const b=button(info,label+' · '+(index.items.get(path)?.name||path),()=>{
      dialog.close()
      preview(path)
    },'versionLink')
    b.title=path
    b.disabled=!cards.has(path)
    if(caption)node(info,'small',caption)
  }
  node(info,'b',v.name)
  showDecision(info,v)
  const step=data.approvals.indexOf(file)
  node(info,'small',step<0?'Эта версия не выбрана для реализации':
    v.hash&&data.approvedHashes[file]===v.hash?'Выбрано для реализации · шаг '+(step+1):'Для реализации нужно сверить версию')
  if(v.branch.length>1){
    node(info,'h3','Источники и правки')
    for(const [i,entry] of v.branch.entries()){
      const next=v.branch[i+1]
      if(next){
        const label=next.previousScreen===entry.file?'Предыдущий шаг':
          next.sources?.some(s=>s.role==='detail')?'Основа':
          entry.sources?.some(s=>s.role==='detail')?'Объединение':entry.parent?'Версия':'Исходник'
        show(label,entry.file,entry.idea)
      }
      for(const s of entry.sources||[]){
        if(s.role==='base'){
          if(s.note)node(info,'small','От основы · '+s.note)
        }else{
          show(sourceRole[s.role],s.file,contribution(s))
          node(info,'small',s.file)
        }
      }
    }
  }
  const decisions=settings.rules.filter(r=>r.type!=='token')
  if(decisions.length){
    node(info,'h3','Действующие решения')
    showRules(info,decisions)
  }
  const details=node(info,'details')
  node(details,'summary','Файл и условия проекта')
  node(details,'small',file)
  showProject(details,{project,index},v,settings)
  button(info,'Состав и проверки',()=>{dialog.close();report()})
  dialog.showModal()
  dialog.scrollTop=0
}

export function openLibrary({project,index,data,file,prefs,edit,cards,saveDecision}){
  const root=$('catalog'),catalog=system(project)
  let scope=file||'',type='rule',name='',value='',example=file||''
  const dialog=$('system')
  function draw(){
    root.replaceChildren()
    const {rules,tokens}=memory(project,data,index,file)
    node(root,'small',project.title+' / '+(index.items.get(file)?.name||'Весь проект'))
    node(root,'h3','Обязательные правила')
    for(const text of catalog.required)node(root,'p',text)
    if(!catalog.required.length)node(root,'p','Подтверждённых правил пока нет. Сверьте стиль с исходным продуктом.')
    node(root,'h3','Решения и источники')
    if(!rules.length)node(root,'small','Сохраните решение ниже. Оно попадёт в следующие задания и передачу.')
    for(const rule of rules){
      const row=node(root,'div','','entry')
      const body=node(row,'div')
      node(body,'b',ruleText(rule))
      node(body,'small',(rule.scope?'От «'+index.items.get(rule.scope)?.name+'»':'Продукт')+' · '+rule.example)
      button(row,'Отозвать',()=>{
        const i=data.rules.indexOf(rule)
        data.rules.splice(i,1)
        saveDecision()
        draw()
        button(root,'Отменить отзыв',()=>{data.rules.splice(i,0,rule);saveDecision();draw()})
      })
    }
    node(root,'h3','Токены')
    const palette=node(root,'div','','chips')
    for(const [k,v] of Object.entries(tokens)){
      const sample=node(palette,'span',k+' · '+v,'token')
      if(/^#[a-f0-9]{6}$/i.test(v))sample.style.borderLeft='12px solid '+v
    }
    node(root,'h3','Библиотека компонентов')
    for(const [name,path,id,use] of catalog.components){
      const entry=node(root,'div','','entry')
      const info=node(entry,'div')
      node(info,'b',name)
      node(info,'small',use+' · '+path)
      button(entry,'Открыть',()=>edit(path,{part:id})).disabled=!cards.get(path)?.code
    }
    node(root,'small','В редакторе можно сохранить свойства части как компонент и примерить их к связанным экранам.')
    node(root,'h3','Сохранить решение')
    const row=node(root,'div','','row')
    select(row,'Тип записи',{rule:'Правило',token:'Токен',source:'Компонент продукта'},type,t=>{type=t;draw()})
    select(row,'Где действует',file?{[file]:'Версия и продолжения','':'Весь проект'}:{'':'Весь проект'},scope,t=>{scope=t;draw()})
    field(root,'Название',name,t=>name=t,'Например, положение даты')
    field(root,type==='source'?'Путь к компоненту и условия применения':type==='token'?'Цвет #RRGGBB или размер в px':'Что сохранить и почему',value,t=>value=t)
    field(root,'Пример или ссылка на источник',example,t=>example=t)
    const affected=[...index.items.keys()].filter(f=>!scope||lineage(index,f).includes(scope))
    const details=node(root,'details')
    node(details,'summary','Наследование · '+affected.length+' экранов')
    node(details,'p',affected.map(f=>index.items.get(f).name).join(' · '))
    node(root,'p','Существующие экраны останутся без изменений. Для обновления выберите экземпляр и создайте версию.')
    const status=node(root,'div','','warning')
    button(root,'Подтвердить решение',()=>{
      if(!name.trim()||!value.trim()||!example.trim()){status.textContent='Заполните название, правило и пример.';return}
      if(type==='token'&&!/^(#[a-f0-9]{6}|\d+(\.\d+)?)$/i.test(value)){status.textContent='Нужен цвет или число.';return}
      if(prefs.conflict()){status.textContent='Сначала сверьте изменения во второй вкладке.';return}
      data.rules.push({type,name,scope,value:type==='token'&&!value.startsWith('#')?Number(value):value,example})
      saveDecision()
      name=value=''
      draw()
      dialog.scrollTop=0
    },'accent')
    button(root,'Экспорт проекта',()=>$('export').click())
    button(root,'Восстановить из экспорта',()=>$('import').click())
  }
  draw()
  dialog.showModal()
}

export function instances({root,project,index,data,prefs,file,part,patch,apply,saveDecision}){
  const expanded=root.querySelector('.tokenToggle')?.getAttribute('aria-expanded')==='true'
  root.replaceChildren()
  const kit=kitOf(index.items.get(file))
  const {tokens,rules}=memory(project,data,index,file)
  const fields=schema(index.items.get(file)).parts[part].fields
  const chips=node(root,'div','','chips')
  for(const [name,value] of Object.entries(tokens)){
    const allowed=fields.filter(k=>typeof value==='number'?['gap','padding','borderRadius'].includes(k)&&value>=0&&value<=(k==='borderRadius'&&kit==='queue'?8:48):['color','backgroundColor'].includes(k)&&/^#[a-f0-9]{6}$/i.test(value))
    if(!allowed.length)continue
    for(const k of allowed){
      const b=button(chips,name+' · '+({color:'текст',backgroundColor:'фон',gap:'интервал',padding:'отступ',borderRadius:'радиус',fontSize:'кегль'})[k],()=>apply({[k]:value}),'token')
      if(typeof value==='string')b.style.borderLeft='10px solid '+value
      b.title=name+' · '+value
    }
  }
  if(chips.childElementCount){
    const show=on=>{
      chips.hidden=!on
      toggle.setAttribute('aria-expanded',on)
    }
    const toggle=button(root,'Стили проекта',()=>show(chips.hidden),'tokenToggle','down')
    root.prepend(toggle)
    show(expanded)
  }else chips.remove()
  for(const r of rules.filter(r=>r.type==='component'&&r.kit===kit&&r.part===part)){
    button(root,'Применить · '+r.name,()=>apply(r.patch),'accent')
  }
  if(!Object.keys(patch).length)return
  const details=node(root,'details')
  node(details,'summary','Сохранить как компонент')
  let name='',scope=''
  field(details,'Имя компонента',name,t=>name=t)
  select(details,'Применять',{'':'Весь проект',[file]:'Эта ветка'},scope,t=>scope=t)
  const status=node(details,'p')
  button(details,'Сохранить свойства',()=>{
    if(!name.trim()||prefs.conflict()){status.textContent='Проверьте имя и изменения во второй вкладке.';return}
    const other=[...index.items.values()].filter(v=>kitOf(v)===kit&&(!scope||lineage(index,v.file).includes(scope)))
    data.rules.push({type:'component',kit,part,name,scope,example:file,patch:structuredClone(patch)})
    saveDecision()
    status.textContent='Сохранено. Можно применить в редакторе · '+other.map(v=>v.name).join(', ')
  },'accent')
}
