import {$,node,button,field,select} from './ui.js'
import {memory,system,kitOf,lineage,schema} from './design.js'

export function openLibrary({project,index,data,file,prefs,edit,cards}){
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
      node(body,'b',rule.name+' · '+(rule.value||JSON.stringify(rule.patch)))
      node(body,'small',(rule.scope?'От «'+index.items.get(rule.scope)?.name+'»':'Продукт')+' · '+rule.example)
      button(row,'Отозвать',()=>{
        const i=data.rules.indexOf(rule)
        data.rules.splice(i,1)
        prefs.save()
        draw()
        button(root,'Отменить отзыв',()=>{data.rules.splice(i,0,rule);prefs.save();draw()})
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
      prefs.save()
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

export function instances({root,project,index,data,prefs,file,part,patch,apply}){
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
    prefs.save()
    status.textContent='Сохранено. Можно применить в редакторе · '+other.map(v=>v.name).join(', ')
  },'accent')
}
