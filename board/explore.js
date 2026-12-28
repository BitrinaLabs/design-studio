import {$,node,button,pressed,icon} from './ui.js'
import {read,sandbox} from './frames.js'
import {digest,contextLines,lineage,schema} from './design.js'
import {instrument} from './render.js'
import {probe,compareChecks} from './audit.js'
import {readKit,variants,resolve,makeDirection,ideaSummary,anotherRound} from './directions.js'

const host=$('explorer')
const short=p=>p.title.split(' · ')[0]
const generated=k=>!!k&&!k.includes('/')
const menu=(root,title,options,value,change)=>{
  const wrap=node(root,'label','','idea-select')
  const s=node(wrap,'select')
  s.setAttribute('aria-label',title)
  for(const [key,name] of options)s.add(new Option(name,key))
  s.value=value
  s.onchange=()=>change(s.value)
  icon(wrap,'down')
  return s
}

export function explore({project,book,data,index,cards,prefs,target,show,close,change,origin,load,desk,brief:openBrief}){
  let kit,ticket=0,stopped=false,saving=false,items=[],y=0,blind=false,opening=true,returnTo
  const pool=new Map()
  const original=data.exploration
  const pid=project.id
  let chosen=original.current||{}, path=chosen.path||[],kind=chosen.kind||'grid',focus=chosen.focus||''
  let axis=chosen.axis||0,pair=chosen.pair||'',mix=chosen.mix||[],incoming=chosen.incoming||[],batches=chosen.batches||[]
  const pins=original.pins||[], excluded=original.excluded||[], history=original.history||[]
  const seen=original.seen||[]
  const base=()=>path.at(-1)?.key
  const list=()=>items.map(i=>i.key)
  const asChoice=file=>{
    const r=cards.get(file)?.item.recipe
    return r?.renderer===4&&r.kitHash===kit?.hash?r.key:file
  }
  const layers=()=>kit?.layers||[]
  const panel=matchMedia('(min-width:720px)')
  const wide=()=>panel.matches&&!!pair
  const active=()=>pool.get(focus)
  const width=project.width
  const isPhone=width<=480
  host.style.setProperty('--floor',(project.narrow||width)>480?(project.narrow||width)+'px':'0px')
  host.style.setProperty('--ceiling',isPhone?width+'px':'none')
  host.hidden=false
  host.tabIndex=-1
  host.replaceChildren()
  const bar=node(host,'nav','','idea-bar')
  bar.setAttribute('aria-label','Выбор идей')
  const canvas=node(host,'div','','idea-canvas')
  const intro=node(canvas,'div','','idea-intro')
  const grid=node(canvas,'div','','idea-grid')
  const mixer=node(host,'div','','idea-mixer')
  const status=node(host,'div','Открываю идеи…','idea-status')
  status.setAttribute('role','status')
  const extra=node(host,'div','','idea-menu')
  extra.id='moreIdeas'
  extra.popover='auto'
  $('view').setAttribute('aria-label','Идеи')
  $('view').dataset.context=JSON.stringify({origin:location.origin,studio:document.documentElement.dataset.studio,project:pid,mode:'ideas',visible:[]})
  const notice=text=>{status.textContent=text}
  const error=e=>notice(e.message||String(e))
  const title=k=>{
    if(!k)return ''
    if(!generated(k))return index.items.get(k)?.name||k
    return resolve(kit,k).map(row=>row[1]).join(' · ')
  }
  const expanded=()=>!!focus
  function saveState(){
    if(stopped)return
    Object.assign(original,{open:true,pins,excluded,history,seen,kitHash:kit?.hash,
      current:{path,batches,kind,axis,focus,pair,mix:kind==='mix'?mix:[],incoming:kind==='new'?incoming:[]}})
    if(!prefs.save())notice('Выбор остался в этой вкладке. Проверьте сохранение.')
  }
  function brief(k){
    if(!k)return
    const row=pool.get(k)
    const v=row?.item||index.items.get(k)
    if(!v)return
    const hash=row?.hash||cards.get(k)?.hash
    const branch=generated(k)?[{file:v.file,hash,recipe:v.recipe}]:lineage(index,k).map(file=>({
      file,hash:file===k?hash:cards.get(file)?.hash,recipe:cards.get(file)?.item.recipe
    }))
    return {key:k,name:row?.name||v.name,file:v.file,hash,idea:v.idea,decision:v.decision,recipe:v.recipe,branch,locks:v.locks,
      width:row?.frame.clientWidth||row?.w||v.w||width,state:row?.state||null,lastAction:row?.object,trace:v.trace,
      context:contextLines(project,data,index,v.file),notes:data.notes[v.file]?.filter(n=>!n.deleted&&!n.done)}
  }
  const summarize=k=>generated(k)?{...ideaSummary(kit,k),name:title(k)}:{name:title(k),file:k}
  function context(){
    if(stopped)return
    if(desk.open)return desk.sync()
    const picked=focus||(kind==='grid'?base():null)
    const visible=(wide()?[pair,focus]:picked?[picked]:[]).map(brief).filter(Boolean)
    const snapshot={origin:location.origin,studio:document.documentElement.dataset.studio,project:pid,goal:project.brief,mode:'ideas',panel:innerWidth,
      active:brief(picked)?.file,visible,candidate:visible[1]?.file,previous:brief(pair||base()),
      approved:data.approvals.map(file=>({file,hash:data.approvedHashes[file]})),sources:[],
      exploration:{screen:kind,kitHash:kit?.hash,base:brief(base()),layers:layers().map(l=>l.title),axis:layers()[axis]?.title,
        origin,items:items.map(x=>brief(x.key)),path:path.map(p=>summarize(p.key)),pins:pins.map(summarize),
        rejected:excluded.map(summarize),history:history.map(summarize),seen,
        blend:kind==='mix'?mix.map((k,i)=>({from:summarize(k),part:layers()[i].title})):undefined}}
    $('view').dataset.context=JSON.stringify(snapshot)
  }
  function labels(){
    const detail=focus?active()?.name:base()&&kind==='grid'?title(base()):'Идеи'
    document.title=short(project)+' · '+detail
    const suffix=kind==='new'?'/series/'+incoming[0]:generated(focus)?'/'+focus:''
    window.history.replaceState(null,'','#'+pid+':ideas'+suffix)
  }
  const starred=key=>kind==='favorites'&&!pins.includes(key)&&data.stars.includes(pool.get(key)?.item.file)
  function displayMark(btn,key){
    const star=starred(key),symbol=star?'star':'heart'
    if(btn.dataset.icon!==symbol){
      btn.replaceChildren()
      btn.title=star?'Убрать из избранного на холсте':'В мои идеи'
      icon(btn,symbol)
    }
    btn.setAttribute('aria-label',btn.title+' · '+pool.get(key).name)
    pressed(btn,star||pins.includes(key))
  }
  function mark(key){
    if(starred(key)){
      data.stars=data.stars.filter(f=>f!==pool.get(key).item.file)
      focus=pair=''
      return draw()
    }
    const i=pins.indexOf(key)
    if(i===-1)pins.push(key)
    else pins.splice(i,1)
    if(kind==='favorites'&&!pins.includes(key))focus=pair=''
    if(['saved','favorites'].includes(kind)&&!focus)draw()
    else repaint()
  }
  function skip(key){
    const i=excluded.indexOf(key)
    if(i<0){
      excluded.push(key)
      if(pins.includes(key))pins.splice(pins.indexOf(key),1)
    }else excluded.splice(i,1)
    focus=pair=''
    draw()
  }
  function home(){
    path=[];axis=0;kind='grid';batches=[];focus=pair=''
    return draw()
  }
  function nextBatch(){
    const next=anotherRound(kit,base(),axis,{seen,pins:pins.filter(generated),excluded:excluded.filter(generated)})
    if(!next.length){
      notice('Все сочетания этой ветки просмотрены. Новое направление можно попросить в чате.')
      return
    }
    batches.push(next)
    draw()
  }
  function back(){
    if(saving)return
    if(pair){pair='';repaint();return}
    if(kind==='mix'){kind='saved';focus='';return draw()}
    if(focus){
      const old=focus
      focus=''
      repaint()
      canvas.scrollTop=y
      pool.get(old)?.open.focus({preventScroll:true})
      return
    }
    if(kind==='favorites'&&returnTo){
      const prev=returnTo
      returnTo=null
      ;({kind,focus,pair}=prev)
      if(prev.close)return close()
      return draw(prev.y)
    }
    if(!['grid','project'].includes(kind)){kind='grid';return draw()}
    if(kind==='grid'&&batches.length){batches.pop();return draw()}
    if(path.length&&kind==='grid'){
      const last=path.pop()
      axis=last.axis;kind=last.kind;batches=last.batches||[]
      return draw(last.y)
    }else if(kind==='project'&&kit)return home()
    else close()
  }
  function preview(key){
    notice('')
    if(!focus)y=canvas.scrollTop
    focus=key
    pair=''
    pool.get(key).visited=true
    repaint()
    bar.querySelector('button').focus({preventScroll:true})
  }
  function next(step){
    const keys=list()
    const current=keys.indexOf(focus)
    preview(keys[(current+step+keys.length)%keys.length])
  }
  function showSeries(round){
    incoming=round.exploration.files
    page('new')
  }
  function develop(k){
    const file=pool.get(k)?.item.file
    const series=project.rounds.findLast(r=>r.exploration?.base===file)
    if(series&&kind!=='new'){showSeries(series);return}
    if(!generated(k)){
      const children=[...index.items.values()].filter(v=>v.parent===k)
      if(!children.length){
        preview(k)
        notice('Выбрано «'+title(k)+'». Напишите в чате «Развивай этот экран».')
        return
      }
    }
    const current=kind==='mix'?'saved':kind
    path.push({key:k,axis,kind:current,y:focus?y:canvas.scrollTop,batches})
    batches=[]
    if(!history.includes(k))history.push(k)
    axis=generated(k)?axis+1:0
    if(axis>=layers().length)axis=Math.max(1,layers().length-2)
    if(kind!=='grid')axis=1
    if(layers().length<2)axis=0
    kind='grid'
    focus=pair=''
    draw()
  }
  function compare(a,b){
    if(a===b||!pool.has(a)||!pool.has(b))return
    if(!focus)y=canvas.scrollTop
    pair=a;focus=b
    pool.get(a).visited=pool.get(b).visited=true
    repaint()
  }
  function inspectMix(){
    const keys=mix.map((k,i)=>k.split('.')[i]).join('.')
    kind='mix'
    focus=keys
    pair=''
    draw()
  }
  function startMix(){
    const saved=pins.filter(generated)
    mix=layers().map((_,i)=>saved[i%saved.length])
    inspectMix()
  }
  function page(value){
    notice('')
    if(value==='favorites'&&kind!=='favorites')returnTo={kind,focus,pair,y:canvas.scrollTop}
    kind=value;focus=pair=''
    return draw()
  }
  const drawExtra=()=>{
    extra.replaceChildren()
    const entry=(label,fn,symbol)=>button(extra,label,()=>{extra.hidePopover();fn()},'',symbol)
    if(!focus)entry(blind?'Вернуть названия':'Скрыть названия',()=>{
      blind=!blind
      host.classList.toggle('blind',blind)
      draw(canvas.scrollTop)
    },'frame')
    if(kind!=='favorites'&&(data.stars.length||pins.length))entry('Всё избранное',()=>page('favorites'),'star')
    if(focus&&kind!=='mix'){
      if(items.length>1&&!pair&&!panel.matches)entry('Сравнить с другой идеей',()=>compare(list().find(k=>k!==focus),focus),'split')
      entry(excluded.includes(focus)?'Вернуть в подборку':'Не предлагать',()=>skip(focus),'minus')
      if(generated(focus))entry('Скачать HTML',()=>{
        const a=document.createElement('a')
        a.href=URL.createObjectURL(new Blob([active().item.html],{type:'text/html'}))
        a.download=pid+'-'+focus+'.html';a.click()
        setTimeout(()=>URL.revokeObjectURL(a.href),1000)
      },'code')
    }
    if(kit)entry('Все направления',home,'grid')
    if(!kit&&kind!=='project')entry('К проекту',close,'back')
    const series=project.rounds.filter(r=>r.exploration)
    if(series.length)entry('Последняя серия из чата',()=>showSeries(series.at(-1)),'branch')
    entry('Макеты проекта',()=>page('project'),'stack')
    if(history.length)entry('История выбора',()=>page('history'),'branch')
    if(excluded.length)entry('Исключённые · '+excluded.length,()=>page('hidden'),'minus')
    entry('Бриф нового проекта',openBrief,'brief')
    entry('Как выбирать',()=>$('guide').showModal(),'help')
    entry('Закрыть идеи',close,'close')
  }
  async function keep(){
    if(saving||!active())return
    const row=active(),v=row.item
    if(cards.has(v.file)){
      const current=cards.get(v.file)
      if(!current.request)await load(current)
      if(current.error||row.hash!==current.hash){notice('Версия в проекте отличается. Сначала сверьте исходники.');return}
      return show(v.file)
    }
    saving=true
    bar.inert=mixer.inert=true
    notice('Проверяю действия и размеры…')
    try{
      const latest=await read('ideas/'+pid+'.html')
      if(await digest(latest)!==kit.hash)throw Error('Набор обновился. Скачайте эту версию или откройте идеи заново.')
      const checks=[]
      const spec={...v,h:project.height}
      for(const size of [project.narrow,width].filter(Boolean)){
        const res=await probe(v.html,spec,project.example,sandbox,size)
        if(res.errors.length)throw Error(size+' px · '+res.errors.join(' · '))
        checks.push(compareChecks(size,v.editable?.parts||{},[],res,res))
      }
      if(stopped)return
      const trace={chosen:path.map(p=>summarize(p.key)),parts:ideaSummary(kit,row.key).parts,
        blend:kind==='mix'?mix.map((from,i)=>({from,layer:layers()[i].title})):[]}
      const saved=await prefs.add({...v,trace,checks})
      if(row.session)data.sessions[v.file]={hash:v.hash,...row.session}
      if(!saved)notice('Только в памяти. Скачайте проект до закрытия.')
      show(v.file,saved)
    }catch(e){error(e)}
    finally{saving=false;bar.inert=mixer.inert=false}
  }
  function tools(){
    if(extra.matches(':popover-open'))extra.hidePopover()
    bar.replaceChildren()
    mixer.replaceChildren()
    const backBtn=button(bar,'',back,'iconOnly','back',focus||path.length||kind!=='grid'?'Назад':'Вернуться к проекту')
    if(!focus){
      menu(bar,'Проект идей',book.projects.map(p=>[p.id,short(p)]),pid,change)
      node(bar,'span','/','separator')
      const mode={saved:'Мои',favorites:'Избранное',project:'Макеты',history:'История',hidden:'Исключённые',new:'Новые'}[kind]||'Идеи'
      const homeBtn=button(bar,mode,home,'allIdeas')
      if(!path.length&&kind==='grid'&&!batches.length)homeBtn.disabled=true
      node(bar,'div','','grow')
      if(kit&&kind==='grid'&&(!base()||generated(base()))&&axis<layers().length-1){
        const next=button(bar,'Ещё',nextBatch,'ideas-next','plus','Ещё сочетания')
        next.id='nextIdeas'
      }
      if((kind==='saved'||kind==='favorites')&&items.length>=2){
        button(bar,'',()=>compare(items[0].key,items[1].key),'iconOnly','split','Сравнить первые два')
        if(pins.filter(generated).length>1)button(bar,'Собрать',startMix,'strong','stack')
      }else if(kind!=='saved'&&kind!=='favorites'){
        const likes=button(bar,'Мои'+(pins.length?' · '+pins.length:''),()=>page('saved'),'my-ideas','heart')
        likes.classList.toggle('has',!!pins.length)
      }
    }else{
      const row=active()
      if(pair){
        const swap=()=>compare(focus,pair)
        button(bar,'',swap,'iconOnly','swap','Поменять местами')
        if(wide()){
          node(bar,'span',pool.get(pair).name,'grow focus-name')
          menu(bar,'Справа',items.filter(t=>t.key!==pair).map(t=>[t.key,t.name]),focus,k=>compare(pair,k))
        }else menu(bar,'Идея для сравнения',items.map(t=>[t.key,t.name]),focus,k=>k===pair?swap():compare(pair,k))
        button(bar,'Один экран',back)
      }else if(kind!=='mix'){
        if(items.length>1)button(bar,'',()=>next(-1),'iconOnly','left','Предыдущая идея')
        const text=node(bar,'span',row.name,'grow focus-name')
        text.title=row.item.idea
        if(items.length>1){
          button(bar,'',()=>next(1),'iconOnly','right','Следующая идея')
          const other=base()&&base()!==focus&&list().includes(base())?base():list().find(k=>k!==focus)
          button(bar,'',()=>compare(other,focus),'iconOnly compareChoice','split','Сравнить идеи')
        }
        const heart=button(bar,'',()=>mark(focus),'iconOnly favorite','heart','В мои идеи')
        displayMark(heart,focus)
      }else{
        node(bar,'span','Сборка','grow focus-name')
        layers().forEach(({title},i)=>{
          const field=node(mixer,'div')
          node(field,'span',title)
          const ids=new Map()
          for(const k of pins.filter(generated)){
            const id=k.split('.')[i]
            if(!ids.has(id))ids.set(id,[k,resolve(kit,focus.split('.').with(i,id).join('.'))[i][1]])
          }
          const chosen=ids.get(mix[i].split('.')[i])[0]
          const select=menu(field,title,[...ids.values()],chosen,k=>{mix[i]=k;inspectMix()})
          select.disabled=ids.size<2
        })
      }
      if(!pair){
        button(bar,generated(focus)&&!cards.has(row.item.file)?'На доску':'К макету',keep,'save-choice')
        if(generated(focus))button(bar,'Развить',()=>develop(focus),'strong','fork')
      }
    }
    const more=button(bar,'',drawExtra,'iconOnly','more','Действия с идеями')
    more.setAttribute('popovertarget','moreIdeas')
    bar.setAttribute('aria-label','Выбор идей')
    backBtn.disabled=saving
  }
  function rescale(){
    for(const t of items){
      if(t.cell.hidden||focus)continue
      const r=t.box.clientWidth
      if(r)t.frame.style.setProperty('--scale',r/t.w)
    }
  }
  const resize=new ResizeObserver(rescale)
  resize.observe(grid)
  function repaint(){
    if(stopped)return
    const control=document.activeElement
    const ref=bar.contains(control)?control.getAttribute('aria-label'):null
    tools()
    if(ref)Array.from(bar.querySelectorAll('button,select')).find(b=>b.getAttribute('aria-label')===ref)?.focus({preventScroll:true})
    host.classList.toggle('full',expanded())
    host.classList.toggle('duo',wide())
    host.classList.toggle('mixing',kind==='mix')
    host.classList.toggle('favorites',kind==='favorites')
    grid.classList.toggle('two',items.length===2)
    grid.classList.toggle('one',items.length===1)
    // Keep tab order, screen-reader order and visible numbering aligned. Ordinary
    // remove/append would reload a live prototype, including unsaved field values.
    const visibleOrder=wide()?[pool.get(pair),active()]:items
    if(grid.moveBefore)visibleOrder.forEach((t,i)=>{
      if(grid.children[i]!==t.cell)grid.moveBefore(t.cell,grid.children[i])
    })
    for(const t of items){
      const live=expanded()&&(t.key===focus||wide()&&t.key===pair)
      t.cell.hidden=!!focus&&!live
      t.cell.style.order=live&&t.key===pair?-1:t.order
      t.frame.inert=!live
      t.frame.tabIndex=live?0:-1
      displayMark(t.heart,t.key)
    }
    rescale()
    labels()
    saveState()
    context()
  }
  function label(k){
    if(!generated(k))return title(k)
    const parts=resolve(kit,k)
    if(kind==='grid'){
      if(batches.length&&axis===0&&layers()[1]?.names)return parts[1][1]
      return parts[axis][1]
    }
    if(kind==='mix')return 'Сборка'
    const others=list().filter(generated).filter(t=>t!==k).map(t=>t.split('.'))
    const n=parts.findIndex((p,i)=>others.every(t=>t[i]!==p[0]||t.slice(0,i).join()!==parts.slice(0,i).map(a=>a[0]).join()))
    return parts.slice(0,n<0?parts.length:n+1).map(a=>a[1]).join(' · ')
  }
  async function build(k){
    if(pool.has(k))return pool.get(k)
    const card=cards.get(k)
    if(card)await Promise.all(lineage(index,k).map(key=>{
      const c=cards.get(key)
      if(c&&!c.request)return load(c)
    }))
    const item=card?card.item:await makeDirection(kit,k)
    const code=card?card.code||item.html||await read(k):item.html
    const hash=item.hash||await digest(code)
    const w=card?item.w:kit.preview?.[0]||width
    const h=card?item.h:kit.preview?.[1]||project.height
    if(stopped)return
    const cell=node(grid,'div','','idea-cell')
    cell.hidden=true
    cell.dataset.idea=k
    const box=node(cell,'div','','idea-box')
    box.style.aspectRatio=w+'/'+h
    box.style.setProperty('--design-width',w+'px')
    const frame=node(box,'iframe')
    frame.title=item.name
    frame.width=w;frame.height=h
    frame.inert=true;frame.tabIndex=-1
    frame.setAttribute('sandbox','allow-scripts')
    const nonce=crypto.randomUUID()
    frame.srcdoc=sandbox(instrument(code,item,nonce,{interactive:true}))
    const open=button(box,'',()=>preview(k),'open-choice')
    const line=node(cell,'div','','idea-caption')
    const count=node(line,'span','','ordinal')
    const name=button(line,'',()=>preview(k),'choice-title')
    const heart=button(line,'',()=>mark(k),'iconOnly favorite','heart','В мои идеи')
    const branch=button(line,'Развить',()=>develop(k),'deepen','fork')
    const t={key:k,item,cell,frame,open,heart,nameButton:name,branch,count,box,nonce,hash,w,h,code}
    pool.set(k,t)
    return t
  }
  function selectKeys(){
    if(kind==='favorites')return [...pins,...data.stars.filter(k=>cards.has(k))]
    if(kind==='project'||!kit&&kind==='grid'&&!base())return [...index.items.keys()]
    if(kind==='saved')return [...pins]
    if(kind==='hidden')return [...excluded]
    if(kind==='history')return [...history].reverse()
    if(kind==='mix')return [focus]
    if(kind==='new')return incoming
    if(base()&&!generated(base()))return [base(),...[...index.items.values()].filter(v=>v.parent===base()).map(v=>v.file)]
    const list=batches.at(-1)||variants(kit,base(),axis)
    return base()?[base(),...list]:list
  }
  function lead(){
    intro.replaceChildren()
    if(kind==='grid'&&base()){
      const caption=node(intro,'div','','idea-trail')
      button(caption,'Все идеи',home)
      for(const [i,p] of path.entries()){
        node(caption,'span','›')
        const text=generated(p.key)?resolve(kit,p.key)[p.axis]?.[1]||title(p.key):title(p.key)
        if(i===path.length-1)node(caption,'b',text)
        else button(caption,text,()=>{
          axis=path[i+1].axis;batches=path[i+1].batches||[];path=path.slice(0,i+1);draw()
        })
      }
      if(generated(base()))menu(intro,'Что меняется',layers().map((l,i)=>[i,l.title]),axis,i=>{axis=+i;batches=[];draw()})
    }else if(kind==='new'){
      const round=project.rounds.find(r=>r.variants.some(v=>v.file===incoming[0]))
      node(intro,'b',round?.name||'Новые варианты')
    }else if(kind==='grid'&&batches.length){
      node(intro,'span','Другие сочетания · '+(batches.length+1))
      button(intro,'К первым идеям',home)
    }else if(kind==='favorites'&&!items.length){
      const empty=node(intro,'div','','idea-empty')
      node(empty,'h2','В избранном пока пусто')
      node(empty,'p','Здесь собираются идеи с сердцем и макеты со звездой.')
      button(empty,'Все идеи',home,'strong')
      return
    }else if(kind==='saved'&&pins.length){
      const local=pins.filter(generated).length
      node(intro,'span',pins.length===1?'Сохраните ещё одну идею, чтобы сравнить их.':local===pins.length?'Соберите один экран из понравившихся частей.':
        local>=2?'В сборке доступны совместимые идеи. Остальные экраны можно объединить в чате.':'Чтобы объединить эти экраны, укажите в чате, что взять из каждого.')
    }
    if(!items.length){
      const empty=node(intro,'div','','idea-empty')
      node(empty,'h2',kind==='saved'?'Что вам понравилось?':'Здесь пока нет вариантов')
      node(empty,'p',kind==='saved'?'Нажмите на сердце рядом с идеей. Две или больше можно собрать в один макет.':'Новые направления можно запросить в чате проекта.')
      button(empty,'Все идеи',home,'strong')
    }
  }
  async function draw(scroll=0){
    const version=++ticket
    opening=true
    try{
      notice('')
      const keys=[...new Set(selectKeys().map(asChoice))].filter(k=>kind==='hidden'||kind==='mix'||kind==='project'||kind==='favorites'||!excluded.includes(k)||k===base())
      if(focus&&!keys.includes(focus))focus=''
      if(!focus||!keys.includes(pair)||focus===pair)pair=''
      const pending=await Promise.all(keys.map(build))
      if(stopped||version!==ticket)return
      items=pending
      for(const key of keys)if(generated(key)&&!seen.includes(key))seen.push(key)
      for(const [k,t] of pool){
        if(keys.includes(k))continue
        t.cell.hidden=true
        t.frame.inert=true
        if(!t.visited&&!path.some(v=>v.key===k)){t.cell.remove();pool.delete(k)}
      }
      grid.classList.toggle('phones',isPhone)
      if(items.length){
        canvas.style.setProperty('--thumb-ratio',Math.min(...items.map(t=>t.w/t.h)))
        canvas.style.setProperty('--count',items.length)
      }
      for(const [i,t] of items.entries()){
        const key=t.key
        const title=blind?'Идея '+(i+1):label(key)
        t.order=i
        t.name=title
        t.count.textContent=base()===key&&kind==='grid'?'Основа':String(i+1).padStart(2,'0')
        t.cell.classList.toggle('basis',base()===key&&kind==='grid')
        t.nameButton.textContent=title
        t.nameButton.title=t.open.title=blind?'':t.item.idea
        t.open.setAttribute('aria-label','Открыть · '+title)
        t.heart.setAttribute('aria-label','В мои идеи · '+title)
        t.branch.setAttribute('aria-label','Развить · '+title)
        t.branch.title=kind==='hidden'?'Вернуть · '+title:'Развить · '+title
        t.branch.hidden=base()===key&&kind==='grid'||kind==='hidden'
        if(kind==='hidden'){
          t.heart.hidden=true
          t.branch.hidden=false;t.branch.textContent='Вернуть'
          t.branch.setAttribute('aria-label','Вернуть · '+title)
          t.branch.onclick=()=>skip(key)
        }else{
          t.heart.hidden=false
          if(!t.branch.querySelector('svg')){t.branch.textContent='Развить';icon(t.branch,'fork')}
          t.branch.onclick=()=>develop(key)
        }
      }
      lead()
      repaint()
      canvas.scrollTop=scroll
    }catch(e){
      if(version===ticket&&!stopped){
        error(e)
        if(!bar.childElementCount)button(bar,'К проекту',close,'','back')
      }
    }finally{if(version===ticket)opening=false}
  }
  async function init(){
    try{
      const res=await fetch('ideas/'+pid+'.html',{cache:'no-store'})
      if(res.ok)kit=await readKit(project,await res.text())
      else if(res.status!==404||project.ideasHash||original.kitHash)throw Error('Не удалось прочитать идеи проекта')
      if(stopped)return
      if(original.kitHash!==kit?.hash){
        if(original.kitHash)original.archive={kitHash:original.kitHash,pins:[...pins],excluded:[...excluded],history:[...history]}
        path=[];axis=0;focus=pair='';kind='grid';batches=[]
        for(const keys of [pins,history,excluded,seen])keys.splice(0,keys.length,...keys.filter(k=>cards.has(k)))
      }
      if(!kit&&kind==='grid'&&!path.length)kind='project'
      const direct=target.split('/')[1]
      if(direct==='favorites'){
        returnTo={kind,focus,pair,close:true}
        kind='favorites'
        focus=pair=''
      }else if(direct==='all'){
        path=[];axis=0;kind=kit?'grid':'project';batches=[];focus=pair=''
      }else if(direct==='series'){
        const key=target.split('/').slice(2).join('/')
        const r=project.rounds.find(r=>r.variants.some(v=>v.file===key))
        if(!r)throw Error('Серия отсутствует в текущем проекте')
        const files=r.exploration?.files||r.variants.map(v=>v.file)
        if(kind!=='new'||incoming[0]!==files[0]){path=[];batches=[];axis=0;focus=pair=''}
        incoming=files;kind='new'
      }else if(direct&&kit){
        resolve(kit,direct)
        if(focus!==direct){path=[];axis=0;focus=direct;kind='grid';batches=[];pair=''}
        if(!path.length&&!batches.length&&!variants(kit).includes(direct)){path=[{key:direct,axis:0,kind:'grid'}];axis=kit.layers.length>1?1:0}
      }
      await draw()
      if(original.archive&&!stopped&&original.archive.kitHash!==kit?.hash&&!original.archive.noted){
        original.archive.noted=true
        notice('Идеи обновлены. Предыдущий выбор остаётся в экспорте проекта.')
      }
    }catch(e){notice(e.message);button(bar,'К проекту',close,'','back')}
  }
  function receive(e){
    const row=items.find(t=>t.frame.contentWindow===e.source&&t.nonce===e.data?.nonce)
    if(!row)return
    const {summary,object,state}=e.data
    if(Number.isInteger(state))row.state=schema(row.item)?.states?.[state]
    if(typeof summary==='string')row.state=summary.slice(0,420)
    if(typeof object==='string')row.object=object.slice(0,100)
    if(Array.isArray(e.data.trail)&&e.data.trail.length<=50&&e.data.trail.every(s=>typeof s==='string'&&s.length<=100))
      row.session={trail:e.data.trail,scroll:Number(e.data.scroll)||0}
    if(desk.open||!row.cell.hidden)context()
  }
  function resized(){if(desk.open)return;if(pair)repaint();else if(items.length)context()}
  window.addEventListener('message',receive)
  window.addEventListener('resize',resized)
  const ready=init()
  return {
    ready,back,resume(){repaint();rescale()},
    get items(){return items},
    get busy(){return saving||opening||!bar.childElementCount},
    brief,
    display:view=>view==='favorites'?page('favorites'):home(),
    close(){
      stopped=true
      resize.disconnect()
      window.removeEventListener('message',receive)
      window.removeEventListener('resize',resized)
      host.replaceChildren();host.hidden=true
      host.classList.remove('full','duo','mixing','blind','favorites')
    },
    added(keys,idx,next){
      project=next
      index=idx
      const series=project.rounds.findLast(r=>r.exploration?.files.some(f=>keys.includes(f)))
      incoming=series?.exploration.files||keys
      page('new')
    },
    keydown(e){
      if(e.key==='Escape'){e.preventDefault();back();return}
      if(e.target.closest('input,textarea,select')||e.metaKey||e.ctrlKey||e.altKey||saving)return
      const n=Number(e.key)
      if(n>0&&n<=items.length&&!focus){e.preventDefault();preview(items[n-1].key)}
      if(focus&&!pair&&kind!=='mix'&&['ArrowLeft','ArrowRight'].includes(e.key)){
        e.preventDefault();next(e.key==='ArrowRight'?1:-1)
      }
    }
  }
}
