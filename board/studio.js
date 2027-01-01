import {indexProject,screenBase,layout,bounds,fit,clamp,zoomAt,projectPoint,intersects,snap} from './model.js'
import {$,button,pressed,node,icon} from './ui.js'
import {read,sandbox,loadFrame,createFrame,updateFrame} from './frames.js'
import {preferences,lastProject,rememberProject,withLocal,pending,restoreExport} from './storage.js'
import {validate} from './manifest.js'
import {draft,history} from './tasks.js'
import {noteText,roles,tasks} from './brief.js'
import {schema} from './design.js'
import {draftHTML,openEditor,results} from './editor.js'
import {openLibrary,openVersion,showConditions} from './library.js'
import {describe,route,verifyHandoff} from './live.js'
import {demoState,stateLabel,transferSnapshot} from './handoff.js'
import {arrangeSeries,alignment,placeBatch} from './canvas.js'
import {collection} from './explore.js'
import {createDesk,hasJourney} from './desk.js'

const view=$('view'),cards=new Map(),temporary=new Map()
const desktop=matchMedia('(min-width:1100px)')
let book,project,index,prefs,data,chosen=[],highlight=[],sections=[]
let camera={x:0,y:0,z:1},active,animation,space=false
let undo=[],redo=[],gesture,skipClick=false,hand=false,noting=false
let study,items=[],selected=[],playing,previous,editor,full=false,blind=false,opening=false
let focusReturn,storing=false
const current=()=>cards.get(active)
const W=()=>view.clientWidth,H=()=>view.clientHeight
const world=f=>({...data.positions[f],w:cards.get(f).width,h:index.items.get(f).h})
const box=files=>bounds(files.map(world))
const allFiles=()=>items.map(c=>c.file)
const pad=()=>W()<600?14:22
const screen=r=>projectPoint(r,camera,W(),H())
const overview=()=>study.page.kind==='project'
const itemName=c=>c.item.title||c.item.name
const label=c=>'№'+c.item.number+' · '+itemName(c)
const interest=c=>data.stars.includes(c.file)||study.pins.includes(study.key(c.item))
const selectedFiles=()=>selected.length?selected:chosen.length>1?chosen:[]
const gallery={
  get items(){return items},
  get selection(){return selectedFiles()},
  set selection(files){selected=[...files];persist()}
}
function describeView(){
  if(!study||opening)return
  if(desk.open)return desk.sync()
  describe({project,index,cards,data,mode:overview()?'board':'ideas',active,previous,playing,layer:editor?.part,
    items,selection:selectedFiles(),study,files:chosen})
}
function persist(){
  if(!study||opening)return
  data.camera=camera
  data.last=active
  data.selection=chosen
  data.previous=previous
  data.exploration.open=!overview()
  study.page.focus=current()?study.key(current().item):''
  study.page.compared=selected
  prefs.save()
}
function place(el,r){
  el.style.transform='translate('+r.x+'px,'+r.y+'px)'
  el.style.width=r.w+'px'
  el.style.height=r.h+'px'
}
function grid(){
  const width=Math.max(1,W()-2*pad()),height=Math.max(1,H()-2*pad()-58)
  const visible=new Map(items.map(c=>[c.file,{...c.item,w:c.width}]))
  const board={items:visible,groups:overview()?index.groups.filter(g=>g.files.every(f=>visible.has(f))):[{files:allFiles()}]}
  return {...data.positions,...arrangeSeries(board,width,height)}
}
function startLayout(files){
  // One readable row. A smaller overview is always available without changing positions.
  const height=Math.max(...files.map(f=>index.items.get(f).h))
  const z=Math.min(1,(W()-2*pad())/Math.max(...files.map(f=>cards.get(f).width)),Math.max(1,H()-56)/height)
  let x=0
  for(const file of files){
    data.positions[file]={x,y:0}
    x+=cards.get(file).width+Math.ceil(22/z)
  }
}
function initialView(files=allFiles()){
  if(!files.length)return {x:0,y:0,z:1}
  const first=target([files[0]])
  const row=files.filter(f=>world(f).y===world(files[0]).y)
  let count=1
  while(count<row.length&&box(row.slice(0,count+1)).w*first.z<=W()-pad()*2)count++
  if(count===1&&row.length>1&&W()>=690&&cards.get(row[0]).width<=480)count=2
  return target(row.slice(0,count))
}
function paint(){
  if(desk.open||!study)return
  const zoom=full?target([playing]):camera
  $('percent').lastElementChild.textContent=Math.round(zoom.z*100)+'%'
  view.style.setProperty('--scale',zoom.z)
  $('groups').hidden=!overview()||full||sections.length<2
  if(!$('groups').hidden)for(const {group,el} of sections){
    const r=screen(box(group.files))
    const far=r.h<62||r.w<75
    el.classList.toggle('distant',far)
    place(el,{x:r.x,y:r.y-(far?20:55),w:r.w,h:r.h+(far?20:55)})
  }
  for(const c of cards.values()){
    const f=c.file,show=full?f===playing:items.includes(c)
    c.el.hidden=!show
    const interactive=show&&playing===f&&!hand&&!noting&&!space
    c.frame.inert=!interactive||editor?.testing&&editor.file===f
    c.frame.tabIndex=interactive?0:-1
    c.cover.hidden=interactive
    if(!show){c.el.classList.remove('chosen','live');continue}
    const r=projectPoint(world(f),zoom,W(),H())
    place(c.el,r)
    c.surface.style.transform='scale('+zoom.z+')'
    c.el.classList.toggle('live',playing===f)
    c.el.classList.toggle('compact',r.w<210)
    c.el.classList.toggle('tiny',r.w<96||r.h<62)
    c.el.classList.toggle('chosen',chosen.includes(f))
    c.el.classList.toggle('highlight',highlight.includes(f))
    c.el.classList.toggle('approved',data.approvals.includes(f))
    c.marks.hidden=interactive
    pressed(c.name,chosen.includes(f))
    pressed(c.star,interest(c))
    pressed(c.pick,selected.includes(f))
  }
  const root=$('context')
  if(root.childElementCount){
    const r=current()&&!current().el.hidden?screen(world(active)):{x:0,w:W(),y:H(),h:0}
    const left=clamp(r.x+(r.w-root.offsetWidth)/2,6,W()-root.offsetWidth-6)
    const top=r.y>74?r.y-72:r.y+r.h+8
    root.style.left=left+'px'
    root.style.top=clamp(top,4,H()-root.offsetHeight-6)+'px'
  }
  editor?.position()
}
function setNoting(on){
  if(!on&&gesture?.kind==='mark')endGesture(true)
  hand=false
  noting=on
  if(on)closeEditor()
  refresh()
}
// A design is an inert snapshot. Keep the prototype mounted underneath it
// so Edit never rewinds the user's actions, scroll or unsubmitted inputs.
function design(c){
  c.still?.remove()
  c.still=null
  c.el.classList.remove('hasDraft')
  if(!c.code||!schema(c.item)||playing===c.file||editor?.file===c.file)return
  let html
  try{html=draftHTML(c,project,cards)}
  catch(error){notice('Проверьте черновик · '+error.message);return}
  if(!html&&!c.changedByUser&&!c.waypoint?.manual)return
  const frame=c.still=document.createElement('iframe')
  frame.setAttribute('sandbox','allow-scripts')
  frame.className='design'
  frame.title='Дизайн · '+c.item.name
  frame.inert=true
  frame.width=c.width
  frame.height=c.item.h
  frame.srcdoc=sandbox(html||c.code)
  c.el.classList.toggle('hasDraft',!!html)
  c.surface.prepend(frame)
}
function closeEditor(){
  if(!editor)return
  const c=cards.get(editor.file)
  editor.close()
  editor=null
  design(c)
}
function exitPlay(){
  const c=cards.get(playing)
  if(!c)return
  playing=undefined
  if(editor?.testing)editor.tryDraft(false)
  else design(c)
  full=false
  document.body.classList.remove('full')
  refresh()
  c.play.focus({preventScroll:true})
}
function play(file,expand=false){
  const c=cards.get(file)
  if(!c?.code||!c.interactive)return
  stop()
  if(playing&&playing!==file)exitPlay()
  if(editor?.file===file&&editor.changed)editor.tryDraft(true)
  else closeEditor()
  hand=noting=false
  choose([file])
  playing=file
  c.still?.remove()
  c.still=null
  full=expand
  document.body.classList.toggle('full',full)
  if(data.tried?.file!==file)data.tried={file,hash:c.hash}
  refresh()
  persist()
  c.play.focus({preventScroll:true})
}
function launch(file,anchor){
  if(playing===file)return exitPlay()
  const menu=$('launch')
  menu.replaceChildren()
  node(menu,'small',label(cards.get(file))+(editor?.file===file&&editor.changed?' · Черновик':''))
  for(const [text,expand] of [['На холсте',false],['Во весь экран',true]]){
    button(menu,text,()=>{menu.hidePopover();play(file,expand)},'',expand?'fit':'play')
  }
  const rect=anchor.getBoundingClientRect()
  menu.showPopover()
  menu.style.left=clamp(rect.right-menu.offsetWidth,6,innerWidth-menu.offsetWidth-6)+'px'
  menu.style.top=clamp(rect.bottom+4,4,innerHeight-menu.offsetHeight-4)+'px'
  menu.querySelector('button').focus()
}
function openNotes(file){
  return (data.notes[file]||[]).filter(n=>!n.done&&!n.deleted)
}
function markers(c){
  c.marks.replaceChildren()
  for(const n of openNotes(c.file)){
    const width=c.width
    const el=node(c.marks,'span','','area')
    el.style.cssText='--x:'+n.x+';--y:'+n.y+';width:'+n.w*100+'%;height:'+n.h*100+'%'
    el.classList.toggle('stale',n.width!==width||n.state!==c.state||n.hash&&n.hash!==c.hash||
      n.scroll!=null&&n.scroll!==c.visible?.scroll)
    const pin=button(el,String(n.id),()=>{
      choose([c.file])
      editNote(n,pin.getBoundingClientRect())
    },'notePin')
    pin.title=noteText(n,width)
    pin.setAttribute('aria-label','Пометка '+n.id+' · '+(n.text||n.kind))
  }
}
function stop(){cancelAnimationFrame(animation)}
function move(to,smooth=false) {
  stop()
  if(!to) return
  if(!smooth || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    camera=to
    paint()
    return
  }
  const start=performance.now(),from=camera
  function tick(now) {
    const t=1-(1-clamp((now-start)/180,0,1))**3
    camera={...to}
    for(const k of ['x','y','z']) camera[k]=from[k]+(to[k]-from[k])*t
    paint()
    if(t<1) animation=requestAnimationFrame(tick)
    else persist()
  }
  animation=requestAnimationFrame(tick)
}
function target(files){
  return fit(box(files),W(),H(),pad(),overview()&&sections.length>1&&!full?58:32)
}
function show(files,smooth=true){
  if(!files.length)return
  move(target(files),smooth)
  if(!smooth)persist()
}
function zoom(z,x=0,y=0){
  move(zoomAt(camera,clamp(z,Math.min(.05,target(allFiles())?.z||.05),4),x,y))
}
function choose(files){
  if(editor&&editor.file!==files.at(-1))closeEditor()
  if(active&&files.length&&active!==files.at(-1))previous=active
  chosen=[...files]
  active=chosen.at(-1)
  refresh()
  persist()
}
function clickFrame(f,e){
  if(hand||noting)return
  highlight=[]
  if(e.shiftKey)return pick(f)
  closeEditor()
  choose([f])
}
function pick(f){
  if(!selected.length&&chosen.length===1&&chosen[0]!==f)selected=[...chosen]
  selected=selected.includes(f)?selected.filter(v=>v!==f):[...selected,f]
  choose(selected)
}
function focusFrame(file){
  if(!file)return
  stop()
  if(!focusReturn)focusReturn=camera
  choose([file])
  show([file],false)
}
function back(){
  if(editor?.testing)return exitPlay()
  if(editor){
    const c=current()
    closeEditor()
    refresh()
    c.name.focus({preventScroll:true})
  }else if(noting)setNoting(false)
  else if(hand)$('pointer').click()
  else if(playing)exitPlay()
  else if(focusReturn){
    move(focusReturn)
    focusReturn=null
    persist()
  }else if(!overview()&&(study.page.path.length||study.page.kind!=='grid'||study.page.batches.length))changePage(()=>study.back())
  else {selected=[];choose([])}
}
function source() {
  const c=current()
  $('path').textContent=c.file
  $('source').textContent=c.code || c.error || 'Загрузка…'
  $('code').showModal()
}
function changeSize(){
  const c=current()
  if(!c?.item.narrow)return
  c.frame.width=c.width=data.widths[active]=c.width===c.item.w?c.item.narrow:c.item.w
  if(c.still)c.still.width=c.width
  markers(c)
  refresh()
  show([active],false)
}
function options(title,entries){
  const root=$('options')
  root.replaceChildren()
  $('commands').querySelector('h2').textContent=title
  for(const [label,action,detail] of entries) {
    const row=button(root,detail?'':label,()=>{$('commands').close();action()})
    row.disabled=!action
    if(detail){
      row.className='briefEntry'
      node(row,'span',label)
      node(row,'small',detail)
    }
  }
  $('commands').showModal()
}
const emptyProject={id:''}
function task(action,files=[active],id,request,owner=project??emptyProject){
  if(action==='new'&&!request){
    // A manually reopened draft must not receive the old chat's receipt.
    desk.forgetBrief()
    interruptedBrief(null)
  }
  const onBrief=briefNotice.bind(null,owner)
  draft(action,owner,action==='new'?[]:files,{data,index,cards,edit,onBrief},id,request)
}
// A reload loses the WebMCP request. Keep only a tab-local pointer to the
// existing draft, never the answers or a decision that could be replayed.
function interruptedBrief(value){
  const key='studio:'+document.documentElement.dataset.studio+':pendingBrief'
  try{
    if(value===undefined)return JSON.parse(sessionStorage.getItem(key))
    if(value)sessionStorage.setItem(key,JSON.stringify(value))
    else sessionStorage.removeItem(key)
  }catch{$('temporary').hidden=false}
}
function briefNotice(owner,id,status,received=false,count){
  const notice=$('briefNotice')
  if(status==='editing'){
    notice.hidden=true
    interruptedBrief({project:owner.id,id})
    return
  }
  if(received||status==='cancelled')interruptedBrief(null)
  if(received&&(notice.hidden||notice.dataset.draft!==id))return
  const entry=history(owner).find(d=>d.id===id)
  const waiting='Codex ещё не подтвердил получение. Проверьте чат.'
  const [title,next]={
    draft:['Черновик брифа','Чтобы начать работу, подготовьте сводку и напишите в чате.'],
    summary:['Бриф подготовлен','Откройте черновик, покажите сводку и напишите в чате «Создай по брифу».'],
    interrupted:['Ожидание прервано',entry?'Проверьте чат перед повторным запуском. Ответы остались в черновике.':'Проверьте чат. Черновик недоступен.'],
    ready:[received?'Codex получил бриф':'Бриф подтверждён',received?'Продолжение в чате.':waiting],
    skipped:['Бриф пропущен',received?'Codex получил решение продолжить по исходному запросу.':waiting],
    cancelled:['Запуск отменён','Ответы не переданы в чат.']
  }[status]
  if(!project)$('welcomeMain').append(notice)
  else $('alert').after(notice)
  notice.dataset.draft=id
  notice.hidden=false
  $('briefOutcome').textContent=title
  const forms={one:'макет',few:'макета',many:'макетов'}
  $('briefStep').textContent=(status==='ready'&&count?count+' '+forms[new Intl.PluralRules('ru').select(count)]+'. ':'')+next
  $('resumeBrief').hidden=!entry
  $('resumeBrief').classList.toggle('primary',status!=='ready'&&status!=='skipped')
  $('dismissBrief').setAttribute('aria-label',project?'Закрыть уведомление':'К началу')
  $('resumeBrief').onclick=()=>task('new',[],id,undefined,owner)
  $('dismissBrief').onclick=()=>{
    if(status==='interrupted')interruptedBrief(null)
    notice.hidden=true
  }
}
$('startBrief').onclick=()=>task('new')
$('welcomeDrafts').onclick=$('drafts').onclick=()=>{
  const entries=history(project??emptyProject).map((d,i)=>{
    const title=tasks[d.action][0]+' · '+(d.sources.map(s=>s.name).join(' / ')||d.prompt.slice(0,40))
    const open=()=>task(d.action,d.sources.map(s=>s.file),d.id)
    if(!d.brief)return [title,open]
    const time=new Date(d.time).toLocaleString('ru-RU',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',second:'2-digit'})
    const count=d.brief.count
    const choice=d.brief.answers.flatMap(a=>a.selected)[0]||(d.brief.answers.some(a=>a.text.trim())?'Свой ответ':'')
    return [title,open,['№ '+(i+1),time,count&&'Макетов '+count,choice?.slice(0,40)].filter(Boolean).join(' · ')]
  })
  options('Черновики',entries.length?entries:[['Пока нет заданий']])
}
function saveDecision(){
  prefs.save()
  describeView()
}
function aboutVersion(){
  const item=current().item
  openVersion({project,index,data,file:active,cards,
    preview:file=>desk.openItems('preview',[file]),report:()=>results(item,inspectDifference)})
}
$('library').onclick=()=>openLibrary({project,index,data,file:active,prefs,edit,cards,saveDecision})
function edit(file=active,proposal={},point){
  const c=cards.get(file)
  if(!c?.code||!schema(c.item))return
  if(desk.open)desk.close()
  $('draft').close()
  $('system').close()
  if(playing)exitPlay()
  if(editor?.file===file&&point)return editor.select(point)
  closeEditor()
  hand=noting=false
  if(!items.includes(c))return board([file]).then(()=>edit(file,proposal,point))
  choose([file])
  c.still?.remove()
  c.still=null
  editor=openEditor({project,index,data,prefs,cards,file,proposal,point,saveDecision,
    ensure:()=>ensure(c),dismiss:back,describe:describeView,resize:()=>{paint();persist()},
    reveal:r=>{
      const a=screen(world(file))
      const x=a.x+r.x*camera.z,y=a.y+r.y*camera.z
      const dx=x-clamp(x,6,Math.max(6,W()-6-r.w*camera.z))
      const dy=y-clamp(y,6,Math.max(6,H()-6-r.h*camera.z))
      if(dx||dy)move({...camera,x:camera.x+dx/camera.z,y:camera.y+dy/camera.z})
    },
    save:version=>{
      data.widths[version.file]=cards.get(version.parent).width
      closeEditor()
      reconcile(project)
      $('toast').hidden=true
      choose([version.file])
      show([version.file],false)
      results(version,inspectDifference)
    }})
  if(!point)show([file],false)
  refresh()
}
function inspectDifference(v,issue){
  edit(v.file,{part:issue.id,width:issue.width,state:issue.state})
}
$('add').onclick=()=>options('Добавить',[
  ['Новый проект',()=>task('new')],
  ['Экран в этом проекте',current()?.code&&(()=>task('screen'))],
  ['Ещё четыре варианта',current()?.code&&(()=>task('more'))],
  ['Создать копию',current()?.code&&schema(current().item)&&(()=>edit(active,{copy:true}))]
])
function approvalsChanged(){
  desk.invalidate()
  persist()
  refresh()
}
function approveFiles(files){
  if(files.some(file=>!cards.get(file)?.code||cards.get(file).error))return false
  // Fill missing steps around already selected screens. Never reorder an
  // existing approval or replace the state captured when it was selected.
  const list=data.approvals
  let at=list.findIndex(file=>files.includes(file))
  if(at<0)at=list.length
  for(const file of files){
    const position=list.indexOf(file)
    if(position>=0){at=position+1;continue}
    const card=cards.get(file)
    list.splice(at++,0,file)
    data.approvedHashes[file]=card.hash
    data.approvedStates[file]=demoState(card)
  }
  approvalsChanged()
  return true
}
function approve(file){
  const i=data.approvals.indexOf(file)
  if(i<0)return approveFiles([file])
  data.approvals.splice(i,1)
  delete data.approvedHashes[file]
  delete data.approvedStates[file]
  approvalsChanged()
  return true
}
function handoff(){
  const steps=$('steps'),files=data.approvals
  const {handoff:{items,status,warnings}}=transferSnapshot({project,index,cards,data})
  steps.replaceChildren()
  if(!items.length)node(steps,'p','Выберите «В список» рядом с нужной работой.')
  const reorder=(i,j)=>{
    ;[files[i],files[j]]=[files[j],files[i]]
    approvalsChanged()
    handoff()
    const row=steps.children[j]
    const next=row.querySelector(j>i?'[title="Ниже"]':'[title="Выше"]')
    ;(next.disabled?row.querySelector('button:enabled'):next).focus()
  }
  items.forEach((item,i)=>{
    const {file,name,position,atApproval,current,transition}=item
    const section=node(steps,'section')
    const row=node(section,'div','','row')
    node(row,'b',position+'. '+name)
    const move=(label,arrow,j)=>{
      const b=button(row,arrow,()=>reorder(i,j),'',null,label)
      b.disabled=!items[j]
      b.setAttribute('aria-label',label+' · '+name)
    }
    move('Выше','↑',i-1)
    move('Ниже','↓',i+1)
    button(row,'',()=>{
      approve(file)
      handoff()
      const next=steps.children[Math.min(i,files.length-1)]
      ;(next?.querySelector('[data-icon="close"]')||$('handoff').querySelector('[data-close]')).focus()
    },'','close','Исключить · '+file)
    node(section,'small','При отметке · '+stateLabel(atApproval)+(atApproval?.width?' · '+atApproval.width+' px':''),'demoText')
    node(section,'small','Сейчас · '+stateLabel(current)+(current?.width?' · '+current.width+' px':''),'demoText')
    if(item.error)node(section,'small',item.error,'discrepancy')
    if(transition.message)node(section,'small',transition.message,transition.status==='linked'?'':'discrepancy')
    if(transition.status==='unlinked')node(section,'small','Переход не описан')
    const details=node(section,'details')
    node(details,'summary','Файл и условия')
    node(details,'code',file)
    if(item.hash)node(details,'small','SHA-256 · '+item.hash)
    showConditions(details,{project,data,index},item)
  })
  $('warnings').textContent=warnings.filter(w=>!w.startsWith('№ ')).join(' ')
  $('build').disabled=!files.length||status==='unavailable'
  $('build').onclick=()=>{$('handoff').close();task('build',[...files])}
  if(!$('handoff').open){
    $('handoff').showModal()
    $('handoffBody').scrollTop=0
  }
  const first=steps.firstChild
  if(!$('build').disabled)verifyHandoff(cards,items).catch(error=>{
    if(steps.firstChild!==first)return
    $('warnings').textContent=error.message
    $('build').disabled=true
  })
}
$('approved').onclick=handoff
const approvalLabel=()=>data.approvals.includes(active)?'Убрать из списка':'В список'
function actions(){
  const v=current().item
  const entries=[
    [approvalLabel(),()=>markApproved(current())],
    ['О версии',aboutVersion],
    ['Черновик для Codex',()=>task('edit')],
    ['Код',source],
    ['Пометить область',startMark],
    [interest(current())?'Убрать из избранного':'В избранное',()=>toggleStar(active)],
    ['Размещение',moveMenu],
    ['Перезагрузить этот экран',()=>$('reset').showModal()]
  ]
  if(hasJourney(current(),project,index))entries.unshift(['Сценарий',()=>inspectItems('journey',[active])])
  if(v.narrow)entries.push(['Ширина · '+current().width+' px ⇄',changeSize])
  if(schema(v))entries.unshift(['Свойства',()=>edit()],['Создать копию',()=>edit(active,{copy:true})])
  if(data.notes[active]?.length)entries.push(['Все пометки · '+data.notes[active].length,notesMenu])
  if(v.parent)entries.unshift(['Основа · '+index.items.get(v.parent).name,()=>goTo(v.parent)],
    ['Сравнить с исходником',()=>inspectItems('changes',[v.file])],['Что изменилось',()=>results(v,inspectDifference)])
  if(study.generated(v)){
    entries.unshift(['Развить',()=>develop(current())])
    if(temporary.has(v.file))entries.push(['Сохранить версию',async()=>{if(await ensure(current()))notice('Сохранено локально')}])
    const key=study.key(v)
    entries.push([study.excluded.includes(key)?'Вернуть':'Не предлагать',()=>changePage(()=>{
      toggle(study.excluded,key)
      if(study.excluded.includes(key)&&interest(current()))toggleStar(v.file)
    })])
  }
  if(v.local)entries.unshift(['Скачать HTML',()=>download(v.file.split('/').pop(),v.html,'text/html')])
  for(const s of v.sources||[])if(s.role!=='base')entries.push([roles[s.role]+' · '+(index.items.get(s.file)?.name||'Недоступно')+' · '+s.file+(s.note?' · '+s.note:''),cards.has(s.file)&&(()=>goTo(s.file))])
  const prior=screenBase(index,active)?.previousScreen
  if(prior)entries.push(['Предыдущий шаг · '+prior,()=>goTo(prior)])
  for(const item of index.items.values())if(item.previousScreen===active)entries.push(['Следующий шаг · '+item.name,()=>goTo(item.file)])
  options(label(current()),entries)
  const info=document.createElement('p')
  info.textContent=v.idea+' · '+v.file
  $('options').prepend(info)
}
function startMark(){setNoting(true)}
function notesMenu(){
  const entries=[]
  for(const n of data.notes[active]){
    function flip(key){
      n[key]=!n[key]
      markers(current())
      persist()
      describeView()
      notesMenu()
    }
    entries.push([(n.deleted?'Удалена · ':n.done?'Завершена · ':'')+noteText(n,current().width),!n.deleted&&(()=>editNote(n))])
    if(!n.deleted)entries.push([n.done?'Вернуть в работу':'Завершить',()=>flip('done')])
    entries.push([n.deleted?'Отменить удаление':'Удалить пометку',()=>flip('deleted')])
  }
  options('Пометки · '+current().item.name,entries)
}
function editNote(area,anchor){
  const file=active
  const dialog=$('note')
  dialog.style.removeProperty('inset')
  $('noteFile').textContent=current().item.name+' · '+area.width+' px'
  $('noteFile').title=file
  $('note').querySelector('details').open=false
  $('comment').value=area.text||''
  $('noteKind').value=area.kind||'Изменить'
  // A single-line input strips line breaks from the original screen title.
  const state=area.state??current().state??''
  const line=state.replace(/[\r\n]+/g,' ')
  $('noteState').value=line
  $('resolveNote').hidden=!area.id
  const finish=()=>{
    $('note').close()
    if(noting)setNoting(false)
    markers(current())
    persist()
    refresh()
  }
  $('resolveNote').onclick=()=>{area.done=true;finish()}
  function storeNote(){
    const notes=data.notes[file]??=[]
    const n=area.id?area:{...area,id:notes.length+1,file,hash:current().hash}
    const value=$('noteState').value
    Object.assign(n,{text:$('comment').value.trim(),kind:$('noteKind').value,state:value===line?state:value})
    if(!area.id)notes.push(n)
    finish()
    return n
  }
  $('saveNote').onclick=storeNote
  $('noteDraft').onclick=()=>{
    const n=storeNote()
    draft('edit',project,[file],{data,index,cards,edit,note:n})
  }
  dialog.showModal()
  if(anchor){
    const position=()=>{
      const {width:w,height:h}=dialog.getBoundingClientRect()
      const x=anchor.right+12+w<innerWidth-8?anchor.right+12:anchor.left-12-w
      const y=x>=8?anchor.top-32:anchor.bottom+12+h<innerHeight-8?anchor.bottom+12:anchor.top-h-12
      dialog.style.inset=clamp(y,8,innerHeight-h-8)+'px auto auto '+clamp(x>=8?x:anchor.left,8,innerWidth-w-8)+'px'
    }
    position()
    const resize=new ResizeObserver(position)
    resize.observe(dialog)
    dialog.addEventListener('close',()=>resize.disconnect(),{once:true})
  }
  $('comment').focus({preventScroll:true})
}
$('note').onclose=()=>{
  $('rubber').hidden=true
  if(noting)setNoting(false)
  $('pinNote').focus({preventScroll:true})
}
function compareActions(files,visible,i){
  const f=files[i]
  options('Сравнение',[
    ['Объединить '+files.length,()=>task('merge',files)],
    ...(visible.length>1&&visible.length<files.length?[['Только видимые '+visible.length,()=>task('merge',visible)]]:[]),
    ['Заменить · '+label(cards.get(f)),()=>options('Выберите другую работу',items.filter(c=>!files.includes(c.file)).map(c=>
      [label(c),()=>inspectItems('compare',files.with(i,c.file))]))],
    ['Убрать из сравнения',()=>files.length>2?inspectItems('compare',files.filter(id=>id!==f)):desk.close()],
    ['К работе · '+label(cards.get(f)),()=>{desk.close();goTo(f)}],
    ['Замысел',()=>options('Замысел вариантов',files.map(id=>[label(cards.get(id)),null,cards.get(id).item.idea]))]
  ])
}
function context(){
  const root=$('context')
  root.replaceChildren()
  if(full||editor||hand||noting)return
  if(selected.length>1){
    const resume=button(root,'Сравнить '+selected.length,()=>inspectItems('compare',selected),'primary','split')
    resume.title=selected.map(f=>label(cards.get(f))+' · '+(cards.get(f).waypoint?.detail||'')).join(' / ')
    button(root,'Объединить',()=>task('merge',selected))
    button(root,'',()=>{selected=[];choose([])},'','close','Снять выделение')
    return
  }
  if(!active||playing===active)return
  const c=current()
  if(c.el.classList.contains('hasDraft'))button(root,'Черновик',()=>edit())
  if(c.code&&!c.interactive)button(root,'Статичный',()=>notice('Попросите Codex добавить взаимодействие в чате.'))
  if(schema(c.item))button(root,'',()=>edit(),'','settings','Свойства')
  if(study.generated(c.item))button(root,'Развить',()=>develop(c),'','fork')
  if(c.item.parent)button(root,'Основа',()=>goTo(c.item.parent),'','back')
  button(root,approvalLabel(),()=>markApproved(c),'',data.approvals.includes(active)?'check':'plus')
  button(root,'',actions,'','more','Действия с экраном')
}
function tabStops(){
  const buttons=$('context').querySelectorAll('button:enabled')
  buttons.forEach((b,i)=>b.tabIndex=i?-1:0)
}
$('context').onkeydown=e=>{
  if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return
  e.preventDefault()
  const buttons=[...$('context').querySelectorAll('button:enabled')]
  const i=buttons.indexOf(e.target),n=buttons.length
  const j=e.key==='Home'?0:e.key==='End'?n-1:(i+(e.key==='ArrowRight'?1:-1)+n)%n
  buttons.forEach((b,k)=>b.tabIndex=k===j?0:-1)
  buttons[j]?.focus()
}
function refresh(){
  if(!study)return
  $('more').lastElementChild.textContent=project.title.split(' · ')[0]
  $('more').title=project.title
  $('approved').hidden=!data.approvals.length
  $('approved').lastChild.textContent=data.approvals.length
  if(desk.open)return desk.sync()
  const p=study.page
  const title={favorites:'Избранное',hidden:'Исключённые',history:'История',mix:'Сборка',project:'Все экраны',
    new:items[0]?.item.group,grid:study.kit?.layers[p.axis]?.title}[p.kind]||'Экраны'
  $('navToggle').lastElementChild.textContent=overview()&&sections.length===1?sections[0].group.name:title
  document.title=project.title+' · '+(current()?label(current()):title)
  const key=current()&&study.key(current().item)
  const suffix=active&&current().item.parent&&!study.generated(current().item)?active:overview()?active||'board':p.kind==='favorites'?'ideas/favorites':p.kind==='new'?'ideas/series/'+p.incoming[0]:
    key&&study.generated(current().item)?'ideas/'+key:'ideas'
  window.history.replaceState(null,'','#'+project.id+':'+suffix)
  $('undo').disabled=!undo.length
  $('redo').disabled=!redo.length
  $('selected').disabled=!chosen.length
  $('tidy').hidden=items.length<2
  $('picks').hidden=!project.picks?.length
  $('stars').disabled=!data.stars.length&&!study.pins.length
  $('projects').title=project.brief
  $('empty').hidden=!!items.length
  $('empty').textContent=overview()?'Здесь появятся экраны проекта':'В этой подборке пока нет работ'
  view.classList.toggle('noting',noting)
  view.classList.toggle('hand',hand)
  pressed($('hand'),hand)
  pressed($('pointer'),!hand&&!noting)
  pressed($('pinNote'),noting)
  pressed($('props'),!!editor)
  $('props').disabled=editor?.testing||!current()?.code||!schema(current().item)
  const run=$('run')
  const target=current()||items[0]
  run.hidden=!!target?.code&&!target.interactive
  run.disabled=!target?.interactive
  run.title=target?.interactive?((playing===target.file?'Edit':'Play')+' · '+label(target)):'Попросите интерактивность в чате Codex'
  run.setAttribute('aria-label',run.title)
  run.onclick=()=>launch(target.file,run)
  symbol(run,target&&playing===target.file?'edit':'play')
  for(const c of items){
    const text=blind?'№'+c.item.number:label(c)
    if(c.name.textContent!==text)c.name.textContent=text
    c.name.title=blind?'':c.item.name+' · '+c.item.idea+' · '+c.file
    const action=playing===c.file?'Edit':'Play'
    symbol(c.play,action==='Edit'?'edit':'play',action)
    for(const [b,t] of [[c.play,action],[c.pick,'Сравнить'],[c.options,'Действия'],[c.star,interest(c)?'Убрать из избранного':'В избранное']]){
      b.title=t+' · '+text
      b.setAttribute('aria-label',b.title)
    }
  }
  const trail=$('trail')
  trail.replaceChildren()
  if(!overview()&&(p.path.length||p.batches.length||p.kind!=='grid'))
    button(trail,'Назад',()=>changePage(()=>study.back()),'','back')
  if(study.kit&&p.kind==='grid')button(trail,'Ещё сочетания',()=>changePage(()=>study.batch())).id='nextIdeas'
  if(p.kind==='favorites'&&study.choices().length>1)button(trail,'Собрать',()=>changePage(()=>study.blend()))
  if(p.kind==='mix')for(const [i,l] of study.kit.layers.entries()){
    const s=node(trail,'select')
    s.setAttribute('aria-label',l.title)
    const choices=new Map()
    for(const k of study.choices()){
      const id=k.split('.')[i]
      if(!choices.has(id))choices.set(id,k)
    }
    for(const [id,k] of choices)s.add(new Option(l.items.find(row=>row[0]===id)[1],k))
    s.value=choices.get(p.mix[i].split('.')[i])
    s.onchange=()=>changePage(()=>study.blend(p.mix.with(i,s.value)))
  }
  if(selected.length===1)node(trail,'small','Выберите ещё одну работу')
  if(items.length>1&&(!overview()||W()<720)){
    for(const [n,s] of [[-1,'left'],[1,'right']])button(trail,'',()=>{
      const i=Math.max(0,items.indexOf(current()))
      focusFrame(items[(i+n+items.length)%items.length].file)
    },'',s,n<0?'Предыдущая работа':'Следующая работа')
  }
  context()
  tabStops()
  list()
  paint()
  describeView()
}
function symbol(b,name,text=''){
  if(b.dataset.icon===name)return
  b.textContent=text
  icon(b,name)
}
let navOpen=false
function nav(open,search=false) {
  if(open&&desk.open)desk.close()
  if(!desktop.matches) $('nav').classList.remove('pinned')
  navOpen=open
  $('nav').hidden=!open
  $('navToggle').setAttribute('aria-expanded',String(open))
  pressed($('pin'),$('nav').classList.contains('pinned'))
  if(open) {
    $('query').value=''
    list()
    if(search)$('query').focus()
  }
  paint()
}
function dismissNav(){
  if(!$('nav').classList.contains('pinned')) nav(false)
}
function navigate(files) {
  if(!files.every(f=>items.includes(cards.get(f))))return board(files)
  dismissNav()
  highlight=files
  show(files)
}
function toggle(list,key){
  const i=list.indexOf(key)
  if(i<0)list.push(key)
  else list.splice(i,1)
}
function toggleStar(file){
  const c=cards.get(file),k=study.key(c.item)
  if(interest(c)){
    if(data.stars.includes(file))toggle(data.stars,file)
    if(study.pins.includes(k))toggle(study.pins,k)
  }else if(study.generated(c.item))study.pins.push(k)
  else data.stars.push(file)
  if(study.page.kind==='favorites')return changePage(()=>{})
  refresh()
  persist()
}
function list(){
  if($('nav').hidden)return
  const root=$('list'),q=$('query').value.toLowerCase().trim()
  root.replaceChildren()
  $('count').textContent=cards.size
  for(const g of index.groups) {
    const matches=g.files.filter(f=>(g.name+' '+index.items.get(f).name+' '+f).toLowerCase().includes(q))
    if(!matches.length)continue
    const heading=button(root,g.name,()=>navigate(g.files),'groupLink','stack')
    heading.title=g.note||g.name
    for(const f of matches) {
      const row=document.createElement('div')
      row.className='row'+(chosen.includes(f)?' chosen':'')
      const {name,idea}=index.items.get(f)
      const check=document.createElement('input')
      check.type='checkbox'
      check.checked=chosen.includes(f)
      check.setAttribute('aria-label','В выделение · '+name)
      check.onchange=()=>{
        clickFrame(f,{shiftKey:true})
        const inputs=[...$('list').querySelectorAll('input')]
        inputs.find(i=>i.dataset.file===f)?.focus({preventScroll:true})
      }
      check.dataset.file=f
      row.append(check)
      const b=button(row,'',e=>{
        dismissNav()
        if(!items.includes(cards.get(f)))return goTo(f)
        clickFrame(f,e)
        show([f])
      },'grow',null,name+' · '+f)
      const title=document.createElement('span')
      title.textContent=name
      b.append(title)
      const description=node(b,'small',idea)
      description.setAttribute('aria-hidden','true')
      b.title=idea+' · '+f
      pressed(button(row,'',()=>toggleStar(f),'','heart','В избранное · '+name),interest(cards.get(f)))
      root.append(row)
    }
  }
  if(!root.childElementCount)root.textContent='Совпадений нет'
}
async function load(c){
  c.ready=loadFrame(c)
  await c.ready
  if(cards.get(c.file)!==c)return
  markers(c)
  describeView()
  design(c)
  if(!opening&&(c===current()||c===items[0]))refresh()
}
function mount(item,defer=false){
  const {file}=item
  const c=createFrame(project.id,item)
  c.el.id='page-'+cards.size
  c.session=data.sessions[file]
  c.onview=()=>{
    if(cards.get(file)!==c)return
    if(c.visible){
      const state={hash:c.hash,trail:c.visible.trail,scroll:c.visible.scroll}
      if((state.trail.length||state.scroll||data.sessions[file])&&JSON.stringify(state)!==JSON.stringify(data.sessions[file])){
        data.sessions[file]=state
        prefs.save()
      }
    }
    if(c.changedByUser||c.waypoint?.goal&&c.waypoint.goal!=='sessions'){
      const checkpoint={file,hash:c.hash,goal:c.waypoint?.goal,detail:c.waypoint?.detail,trail:c.visible?.trail?.length,state:c.visible?undefined:c.state}
      if(JSON.stringify(data.tried)!==JSON.stringify(checkpoint)){
        data.tried=checkpoint
        prefs.save()
      }
    }
    if(c.restoring){
      const saved=c.restoring
      c.restoring=null
      const same=c.hash===saved.hash&&(
        saved.state&&saved.state===c.state||
        saved.goal&&saved.goal!=='sessions'&&saved.goal===c.waypoint?.goal&&saved.detail===c.waypoint?.detail||
        saved.trail&&saved.trail===c.visible?.trail?.length)
      notice('Вид восстановлен · '+label(c)+'. '+(same?'Шаг пробы восстановлен.':'Повторите пробу.')+' Ввод в полях не сохраняется.')
      const content=$('toast').firstChild
      document.addEventListener('pointerdown',()=>{
        if(content===$('toast').firstChild)$('toast').hidden=true
      },{once:true})
    }
    if(desk.open||items.includes(c))describeView()
  }
  c.escape=()=>{if(!desk.open&&playing===file&&!noting&&document.activeElement===c.frame)exitPlay()}
  if(data.widths[file]===item.narrow&&item.narrow)c.frame.width=c.width=item.narrow
  c.restoreState=schema(item)?.states?.indexOf(data.states[file])>0?schema(item).states.indexOf(data.states[file]):0
  c.onstate=state=>{
    markers(c)
    if(state&&state!=='Начало')data.sessions[file]={hash:c.hash}
    if(data.states[file]===state||!data.states[file]&&state==='Начало')return
    data.states[file]=state
    prefs.save()
  }
  cards.set(file,c)
  c.name.onclick=e=>clickFrame(file,e)
  c.name.ondblclick=()=>focusFrame(file)
  c.name.onfocus=()=>{
    const r=screen(world(file))
    if(r.x+r.w<10||r.x>W()-10||r.y<25||r.y>H())show([file],false)
  }
  c.cover.onclick=e=>{
    if(hand||noting)return
    if(e.shiftKey||!schema(c.item)||!e.detail)return clickFrame(file,e)
    const r=c.cover.getBoundingClientRect()
    edit(file,{}, {x:(e.clientX-r.left)/camera.z,y:(e.clientY-r.top)/camera.z,double:e.detail===2})
  }
  c.cover.ondblclick=()=>editor?.text()
  c.star.onclick=()=>toggleStar(file)
  c.pick.onclick=()=>pick(file)
  c.options.onclick=()=>{clickFrame(file,{});actions()}
  c.play.onclick=()=>launch(file,c.play)
  $('cards').append(c.el)
  if(!defer)load(c)
  return c
}
function groups(){
  $('groups').replaceChildren()
  sections=index.groups.filter(g=>g.files.some(f=>!temporary.has(f))).map(group=>{
    const el=document.createElement('div')
    el.className='group'
    const b=button(el,'',()=>navigate(group.files))
    node(b,'span',group.name)
    icon(b,'grip')
    b.setAttribute('aria-label',group.name)
    b.title=group.note||group.name
    b.dataset.count=group.files.length
    $('groups').append(el)
    return {el,group}
  })
}
function indexOf(next){
  const p=withLocal(next,data)
  const published=new Set(p.rounds.flatMap(r=>r.variants.map(v=>v.file)))
  const variants=[...temporary.values()].filter(v=>!published.has(v.file))
  return indexProject(!variants.length?p:{...p,rounds:[...p.rounds,{name:'Варианты',variants}]})
}
async function ensure(c){
  if(!temporary.has(c.file))return true
  if(storing)return false
  storing=true
  $('status').textContent='Проверяю…'
  try{
    const stored=await study.keep(c.item,prefs)
    temporary.delete(c.file)
    reconcile(project)
    if(!stored)notice('Только в памяти. Скачайте проект до закрытия.')
    return true
  }catch(error){notice(error.message);return false}
  finally{storing=false;$('status').textContent=''}
}
async function markApproved(c){
  if(await ensure(c))approve(c.file)
}
function notice(text){
  const toast=$('toast')
  toast.hidden=false
  toast.textContent=text
  button(toast,'',()=>toast.hidden=true,'','close','Закрыть')
}
function goTo(f){
  if(!items.includes(cards.get(f))){
    const c=cards.get(f)
    if(temporary.has(f))return changePage(()=>study.route('ideas/'+study.key(c.item),project))
    return board([f])
  }
  focusFrame(f)
}
function develop(c){
  const r=project.rounds.findLast(r=>r.exploration?.base===c.file)
  if(r)return changePage(()=>study.route('ideas/series/'+r.exploration.files[0],project))
  return changePage(()=>study.develop(c.item,c.item.number))
}
async function inspectItems(action,files,goal){
  closeEditor()
  if(noting)setNoting(false)
  refresh()
  return desk.openItems(action,files,goal)
}
function board(files=[]){
  return changePage(()=>{study.page.kind='project'},files)
}
async function changePage(update,files=[],restore=false){
  if(opening||storing)return
  if(desk.open)desk.close()
  stop()
  closeEditor()
  if(playing)exitPlay()
  dismissNav()
  opening=true
  const p=study.page,old=structuredClone(p)
  try{
    if(!restore){
      data.exploration.origin=chosen.map(f=>({file:f,hash:cards.get(f)?.hash}))
      p.focus=''
      update()
    }
    const entries=await study.entries()
    for(const entry of entries)if(typeof entry!=='string'&&!cards.has(entry.file))temporary.set(entry.file,entry)
    index=indexOf(project)
    for(const v of index.items.values())if(!cards.has(v.file))mount(v)
    const ids=overview()?[...index.items.keys()].filter(f=>!temporary.has(f)):entries.map(v=>v.file||v)
    items=[...new Set(ids)].map(f=>cards.get(f)).filter(Boolean)
    const visible=allFiles()
    for(const f of [...visible,...data.approvals]){
      const c=cards.get(f)
      if(c&&!c.request)load(c)
    }
    if(files.length===1&&active&&active!==files[0])previous=active
    const focus=items.find(c=>study.key(c.item)===(p.focus||study.base()))
    chosen=files.length?files.filter(f=>visible.includes(f)):restore&&data.selection?.some(f=>visible.includes(f))?
      data.selection.filter(f=>visible.includes(f)):focus?[focus.file]:[]
    active=chosen.at(-1)
    selected=restore?(p.compared||[]).filter(f=>visible.includes(f)):[]
    hand=noting=false
    focusReturn=null
    groups()
    const existing=data.positions
    const fresh=visible.filter(f=>!existing[f])
    const anchor=items.find(c=>study.key(c.item)===study.base())?.file
    const multi=overview()&&sections.length>1
    if(fresh.length){
      if(multi&&fresh.length===visible.length)data.positions=grid()
      else if(!multi&&fresh.length===visible.length){
        startLayout(visible)
        const offset=Math.max(0,...Object.entries(existing).filter(([f])=>!visible.includes(f)&&cards.has(f)).map(([f,v])=>v.y+cards.get(f).item.h+170))
        for(const f of visible)existing[f].y=offset
      }else if(anchor&&existing[anchor])data.positions=placeBatch(index,existing,fresh,anchor)
      else data.positions=layout(index,existing)
    }
    const same=restore&&data.camera&&!fresh.length
    const overviewFit=multi&&W()>=720
    camera=same?data.camera:chosen.length?target(chosen):overviewFit?target(visible):initialView()
    if(!camera)camera={x:0,y:0,z:1}
    if(!same&&overviewFit&&!active)camera.autoGrid=true
    undo=[];redo=[]
    opening=false
    refresh()
    persist()
  }catch(error){
    Object.assign(p,old)
    notice(error.message)
    opening=false
    refresh()
  }
}
async function destination(r,restore=false){
  const files=r.project===project.id?r.files:[]
  const first=files[0]||''
  const deskLink=first.startsWith('desk/')
  if(first.startsWith('ideas')){
    const same=restore&&data.exploration.open&&(first==='ideas'||first==='ideas/'+study.page.focus||
      first==='ideas/favorites'&&study.page.kind==='favorites'||first==='ideas/series/'+study.page.incoming[0])
    await changePage(()=>study.route(first,project),[],same)
  }else if(first==='board'||cards.has(first)){
    const same=restore&&!data.exploration.open&&(first==='board'||first===data.last)
    if(same)study.page.kind='project'
    await changePage(()=>study.page.kind='project',files.filter(f=>cards.has(f)),same)
    if(files.length===2)await inspectItems('compare',files)
  }else{
    if(data.exploration.open===false||!data.exploration.open&&data.live?.length)study.page.kind='project'
    const legacy=data.selection===undefined&&!data.exploration.open?(data.live?.length?data.live:data.last?[data.last]:[]):[]
    await changePage(null,legacy,true)
    if(deskLink)await desk.link(files)
  }
}
async function switchProject(id,r=route()){
  stop()
  closeEditor()
  if(desk.open)desk.close()
  $('toast').hidden=$('conflict').hidden=true
  project=book.projects.find(p=>p.id===id)||book.projects[0]
  $('projects').value=project.id
  prefs=await preferences(project,indexProject(project))
  data=prefs.data
  temporary.clear()
  cards.clear()
  $('cards').replaceChildren()
  items=[];chosen=[];selected=[];sections=[]
  playing=active=undefined
  full=hand=noting=false
  document.body.classList.remove('full')
  previous=data.previous
  study=null
  $('status').textContent='Загрузка…'
  if(!r.files.length||r.files[0]?.startsWith('ideas')){
    const hash='#'+project.id+':'+(r.files[0]||'ideas')
    window.history.replaceState(null,'',hash)
    view.dataset.context=JSON.stringify({mode:'ideas',project:project.id,visible:[],approved:[]})
  }
  const startHash=location.hash
  study=await collection(project,data)
  if(location.hash!==startHash)r=route()
  $('status').textContent=''
  index=indexOf(project)
  for(const item of index.items.values())mount(item,true)
  const pinned=desktop.matches&&data.pinned===true
  $('nav').classList.toggle('pinned',pinned)
  nav(pinned)
  const last=data.tried
  if(last&&cards.has(last.file))cards.get(last.file).restoring=last
  await destination(r,true)
  rememberProject(project.id)
}
let switching=false
$('projects').onchange=()=>changeProject($('projects').value)
async function changeProject(id,r={project:id,files:[]}){
  if(switching||storing||!project)return
  switching=true
  try{
    persist()
    if(!$('conflict').hidden){$('projects').value=project.id;return}
    await switchProject(id,r)
  }finally{switching=false}
}
window.addEventListener('hashchange',event=>{
  if(!project||!study||storing||$('workspace').inert||document.querySelector('dialog[open]:not(#desk)'))return
  const r=route(new URL(event.newURL).hash)
  if(desk.open)desk.close()
  if(r.project!==project.id){
    if(book.projects.some(p=>p.id===r.project))changeProject(r.project,r)
    return
  }
  if(r.files[0]?.startsWith('desk/'))desk.link(r.files)
  else destination(r)
})
window.addEventListener('storage',e=>{
  if(e.key===prefs?.key)prefs.conflict()
  editor?.conflict()
})
$('reread').onclick=()=>switchProject(project.id,{project:project.id,files:[]})
function download(name,content,type){
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([content],{type}))
  a.download=name
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),1000)
}
$('rescue').onclick=$('export').onclick=()=>{
  if(!project)return download('briefs.json',JSON.stringify(history(emptyProject)),'application/json')
  download(project.id+'-studio.json',JSON.stringify({project:project.id,...data,drafts:history(project),edits:pending(project.id)}),'application/json')
}
$('import').onchange=async e=>{
  const file=e.target.files[0]
  if(!file)return
  e.target.value=''
  try{
    await restoreExport(project,prefs,JSON.parse(await file.text()))
    $('system').close()
    await switchProject(project.id)
    if(data.versions.length)await board([data.versions.at(-1).file])
  }catch(error){$('system').close();options('Восстановление',[[error.message]])}
}
$('pin').onclick=()=>{
  data.pinned=$('nav').classList.toggle('pinned')
  nav(true)
  persist()
}
$('closeNav').onclick=()=>nav(false)
$('navToggle').onclick=()=>nav(!navOpen)
$('search').onclick=()=>nav(true,true)
$('query').oninput=list
$('picks').onclick=()=>board(project.picks)
$('stars').onclick=()=>changePage(()=>study.page.kind='favorites')
$('history').onclick=()=>options('История',[
  ...(previous&&cards.has(previous)?[['Предыдущий просмотр · '+label(cards.get(previous)),()=>goTo(previous)]]:[]),
  ...[...cards.values()].reverse().map(c=>[c.item.group+' · '+label(c),()=>goTo(c.file),c.item.parent?'Основа · '+cards.get(c.item.parent).item.name:c.file])
])
$('guideButton').onclick=()=>$('guide').showModal()
$('download').onclick=()=>$('export').click()
$('expand').onclick=async()=>{
  try{
    if(document.fullscreenElement)await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  }catch{notice('Браузер не разрешил полный экран.')}
}
$('comments').onclick=()=>options('Комментарии',[
  ['Пометить область',startMark],
  ...[...cards.values()].filter(c=>data.notes[c.file]?.length).map(c=>[label(c)+' · '+openNotes(c.file).length,async()=>{await goTo(c.file);notesMenu()}])
])
$('props').onclick=()=>editor?back():edit()
$('pointer').onclick=()=>{if(playing)exitPlay();setNoting(false)}
$('pinNote').onclick=()=>setNoting(!noting)
$('hand').onclick=()=>{hand=!hand;noting=false;refresh();view.focus({preventScroll:true})}
$('menu').onbeforetoggle=e=>{
  if(e.newState!=='open')return
  const root=$('quick')
  root.replaceChildren()
  if(study.kit)button(root,'Первые варианты',()=>changePage(()=>study.reset()),'','grid')
  button(root,'Все серии',()=>board(),'','stack')
  if(study.history.length)button(root,'История выбора',()=>changePage(()=>study.page.kind='history'),'','branch')
  if(study.excluded.length)button(root,'Исключённые',()=>changePage(()=>study.page.kind='hidden'),'','minus')
  button(root,blind?'Вернуть названия':'Скрыть названия',()=>{blind=!blind;refresh()},'','frame')
  button(root,'Новый проект',()=>task('new'),'','plus')
}
for(const id of ['menu','zoom']){
  $(id).addEventListener('click',e=>{if(e.target.closest('button'))$(id).hidePopover()},true)
}
$('projects').addEventListener('change',()=>$('menu').hidePopover())
$('reload').onclick=()=>{
  $('reset').close()
  load(current())
}
$('actual').onclick=()=>{zoom(1);persist()}
$('plus').onclick=()=>{zoom(camera.z*1.25);persist()}
$('minus').onclick=()=>{zoom(camera.z/1.25);persist()}
$('all').onclick=()=>{highlight=[];focusReturn=null;show(allFiles())}
$('selected').onclick=()=>show(chosen)
$('tidy').onclick=()=>arrange('grid')
view.onclick=e=>{
  if(e.target===view){dismissNav();highlight=[];selected=[];closeEditor();choose([])}
}
view.addEventListener('click',e=>{
  if(skipClick&&e.detail){e.stopImmediatePropagation();e.preventDefault();skipClick=false}
},true)
let idle
view.addEventListener('wheel',e=>{
  if(!project||full||desk.open)return
  e.preventDefault()
  const unit=[1,16,H()][e.deltaMode] || 1
  if(e.ctrlKey || e.metaKey) {
    const r=view.getBoundingClientRect()
    zoom(camera.z*Math.exp(-unit*e.deltaY*.006),e.clientX-r.left-W()/2,e.clientY-r.top-H()/2)
  } else move({z:camera.z,x:camera.x+unit*e.deltaX/camera.z,y:camera.y+unit*e.deltaY/camera.z})
  clearTimeout(idle)
  idle=setTimeout(persist,180)
},{passive:false})
document.addEventListener('keydown',e=>{
  if(desk.open&&e.key==='Escape'&&!e.defaultPrevented&&!document.querySelector('dialog[open]:not(#desk),:popover-open')){desk.close();return}
  if(!project||$('workspace').inert||document.querySelector('dialog[open],:popover-open') || !$('annotation-mode').hidden)return
  if(e.key==='Escape'){
    if(gesture){endGesture(true);if(noting)setNoting(false);return}
    if(navOpen&&!$('nav').classList.contains('pinned'))nav(false)
    else back()
    return
  }
  if(e.target.closest('input,textarea,select,[contenteditable]'))return
  if(e.metaKey||e.ctrlKey){
    if(e.code==='KeyK'){e.preventDefault();$('search').click()}
    if(e.code==='KeyZ'){e.preventDefault();$(editor?e.shiftKey?'editRedo':'editUndo':e.shiftKey?'redo':'undo').click()}
    return
  }
  if(e.shiftKey&&e.code==='Digit1'){show(allFiles(),false);persist();return}
  if(e.shiftKey&&e.code==='Digit2')show(chosen,false)
  if(e.shiftKey&&e.code==='Digit0')$('actual').click()
  if(e.code==='KeyF')focusFrame(active)
  if(e.code==='KeyC')startMark()
  if(!e.shiftKey&&Number(e.key)>0&&items[Number(e.key)-1])focusFrame(items[Number(e.key)-1].file)
  if(e.code==='Enter'&&(!e.target.closest('button')||e.target.matches('.cover,.name'))){
    e.preventDefault()
    const f=e.target.closest('article')?.dataset.file||active
    if(schema(cards.get(f)?.item)){edit(f);$('layer').focus()}
    else if(f)choose([f])
  }
  if(e.code==='Space'&&!e.target.closest('button')){space=true;e.preventDefault();view.classList.add('pan');paint()}
  if(view.contains(e.target)&&e.code.startsWith('Arrow')){
    e.preventDefault()
    if(gesture)return
    const nudge=chosen.length&&e.altKey
    const step=(nudge?e.shiftKey?10:1:48)/camera.z
    const dx=step*((e.code==='ArrowRight')-(e.code==='ArrowLeft'))
    const dy=step*((e.code==='ArrowDown')-(e.code==='ArrowUp'))
    if(nudge){
      stop()
      const old=data.positions
      data.positions={...old}
      for(const f of chosen)data.positions[f]={x:old[f].x+dx,y:old[f].y+dy}
      commit(old)
    }else{
      move({z:camera.z,x:camera.x+dx,y:camera.y+dy})
      persist()
    }
  }
})
function releaseSpace(){if(space){space=false;view.classList.remove('pan');paint()}}
window.addEventListener('keyup',e=>{if(e.code==='Space')releaseSpace()})
window.addEventListener('blur',()=>{releaseSpace();endGesture(true)})
new ResizeObserver(()=>{
  if(!study||desk.open||opening)return
  if(camera.autoGrid&&!gesture&&!editor){
    data.positions=grid()
    move({...target(allFiles()),autoGrid:true})
    persist()
  }else paint()
  describeView()
}).observe(view)
desktop.onchange=()=>{if(project)nav(false)}
window.addEventListener('pagehide',()=>{if(project)persist()})

function commit(old){
  if(JSON.stringify(old)===JSON.stringify(data.positions)){refresh();persist();return}
  undo.push({positions:old,camera})
  camera={...camera,autoGrid:false}
  redo=[]
  refresh()
  persist()
}
function restore(from,to){
  if(!from.length)return
  to.push({positions:data.positions,camera})
  const prior=from.pop()
  data.positions={...data.positions,...prior.positions}
  stop()
  const unchanged=Object.keys(data.positions).length===Object.keys(prior.positions).length
  camera={...prior.camera,autoGrid:!!prior.camera.autoGrid&&unchanged}
  refresh()
  persist()
}
$('undo').onclick=()=>restore(undo,redo)
$('redo').onclick=()=>restore(redo,undo)
function arrange(action){
  const old=data.positions
  if(action==='grid')data.positions=grid()
  else if(action==='reset') data.positions=layout(index)
  else {
    data.positions={...old}
    let x=old[chosen[0]].x
    for(const f of chosen){
      data.positions[f]={x:action==='row'?x:old[f].x,y:old[chosen[0]].y}
      x+=cards.get(f).item.w+48
    }
    const rest=allFiles().filter(f=>!chosen.includes(f))
    const frame=f=>({...world(f),w:cards.get(f).item.w})
    const clash=chosen.some((f,i)=>[...rest,...chosen.slice(0,i)].some(g=>intersects(frame(f),frame(g),1)))
    if(clash){
      if(action!=='row'){data.positions=old;options('Экраны перекроются',[['Выберите другое расположение']]);return}
      const y=Math.max(...rest.map(f=>frame(f).y+frame(f).h))+260
      for(const f of chosen)data.positions[f].y=y
    }
  }
  commit(old)
  if(action==='grid')move({...target(allFiles()),autoGrid:true})
  else show(action==='reset'?allFiles():chosen,false)
  persist()
}
function moveMenu(){
  options('Размещение',[
    ['Разложить по сериям',()=>arrange('grid')],
    ['Поставить рядом',chosen.length>1 && (()=>arrange('row'))],
    ['Выровнять по верхнему краю',chosen.length>1 && (()=>arrange('align'))],
    ['Вернуть исходное расположение',()=>arrange('reset')]
  ])
}
view.onpointerdown=e=>{
  if(!gesture)skipClick=false
  if(gesture||!project||full||!e.isPrimary||e.button>1)return
  const file=e.target.closest('article')?.dataset.file
  const section=sections.find(s=>s.el.contains(e.target))
  const marking=noting&&e.target.closest('.cover')
  if(marking)choose([file])
  const pan=space||hand||e.button===1
  if(e.target.closest('.notePin')||!pan&&file&&!e.target.closest('.name,.cover'))return
  stop()
  const files=section?.group.files||(file&&e.target.closest('.name')?chosen.includes(file)?chosen:[file]:[])
  const kind=marking&&!pan?'mark':pan||e.pointerType==='touch'&&!files.length?'pan':files.length?'move':file?'layer':'select'
  const r=view.getBoundingClientRect()
  gesture={id:e.pointerId,x:e.clientX,y:e.clientY,left:r.left,top:r.top,kind,files:kind==='layer'?[file]:files,old:data.positions,camera,chosen,active,add:e.shiftKey}
}
view.onpointermove=e=>{
  const g=gesture
  if(!g || g.id!==e.pointerId)return
  const dx=e.clientX-g.x,dy=e.clientY-g.y,z=g.camera.z
  if(g.kind==='layer'){
    if(!editor?.movable||!g.files.includes(editor.file)||!editor.contains(g.x,g.y))return
    if(Math.hypot(dx,dy)>4){g.started=true;view.setPointerCapture(g.id);editor.drag(dx/z,dy/z)}
    return
  }
  if(!g.started){
    if(Math.hypot(dx,dy)<4)return
    view.setPointerCapture(g.id)
    g.started=true
    view.classList.add('dragging')
    if(g.kind==='move'){
      chosen=g.files
      active=chosen.at(-1)
      highlight=[]
    }
  }
  if(g.kind==='pan'){
    camera={x:g.camera.x-dx/z,y:g.camera.y-dy/z,z}
  }else if(g.kind==='select' || g.kind==='mark'){
    const r={x:Math.min(g.x,e.clientX)-g.left,y:Math.min(g.y,e.clientY)-g.top,w:Math.abs(dx),h:Math.abs(dy)}
    place($('rubber'),r)
    $('rubber').hidden=false
    if(g.kind==='mark')return
    const hits=allFiles().filter(f=>intersects(screen(world(f)),r))
    chosen=g.add?[...new Set([...g.chosen,...hits])]:hits
    active=chosen.at(-1)
  }else{
    const start=f=>({...world(f),...g.old[f]})
    const others=allFiles().filter(f=>!g.files.includes(f)).map(start)
    const delta={x:dx/z,y:dy/z}
    const diff=e.altKey?delta:snap(g.files.map(start),others,delta,z)
    data.positions={...g.old}
    for(const f of g.files)data.positions[f]={x:g.old[f].x+diff.x,y:g.old[f].y+diff.y}
    const [x,y]=e.altKey?[]:alignment(g.files.map(f=>screen(world(f))),others.map(screen))
    $('guideX').hidden=x==null
    $('guideY').hidden=y==null
    if(x!=null)$('guideX').style.transform='translateX('+Math.round(x)+'px)'
    if(y!=null)$('guideY').style.transform='translateY('+Math.round(y)+'px)'
  }
  paint()
}
function endGesture(cancel){
  const g=gesture
  gesture=null
  if(!g || !g.started && g.kind!=='mark')return
  skipClick=true
  $('rubber').hidden=true
  $('guideX').hidden=$('guideY').hidden=true
  view.classList.remove('dragging')
  if(view.hasPointerCapture(g.id))view.releasePointerCapture(g.id)
  if(g.kind==='layer'){editor?.drop(cancel);return}
  if(g.kind==='select'&&!cancel)selected=[...chosen]
  if(cancel){
    camera=g.camera
    data.positions=g.old
    chosen=g.chosen
    active=g.active
  }else if(g.kind==='move')return commit(g.old)
  else if(g.kind==='mark'){
    const r=current().cover.getBoundingClientRect()
    const corner=g.end || {x:g.x,y:g.y}
    const x=clamp((Math.min(g.x,corner.x)-r.left)/r.width,0,1)
    const y=clamp((Math.min(g.y,corner.y)-r.top)/r.height,0,1)
    const w=clamp((Math.max(g.x,corner.x)-r.left)/r.width,0,1)-x
    const h=clamp((Math.max(g.y,corner.y)-r.top)/r.height,0,1)-y
    const left=r.left+x*r.width,top=r.top+y*r.height
    place($('rubber'),{x:left-g.left,y:top-g.top,w:Math.max(4,w*r.width),h:Math.max(4,h*r.height)})
    $('rubber').hidden=false
    editNote({width:current().width,scroll:current().visible?.scroll,x,y,w,h},
      {left,top,right:left+w*r.width,bottom:top+h*r.height})
  }
  refresh()
  persist()
}
window.addEventListener('pointerup',e=>{
  if(gesture?.id===e.pointerId){
    gesture.end={x:e.clientX,y:e.clientY}
    endGesture(false)
  }
})
window.addEventListener('pointercancel',e=>{if(gesture?.id===e.pointerId)endGesture(true)})

let revision,reading=false
function notify(message,action) {
  const toast=$('toast')
  $('briefNotice').hidden=true
  if(desk.open)$('desk').append(toast)
  toast.hidden=false
  toast.textContent=message+' '
  button(toast,'Показать',()=>{toast.hidden=true;desk.close();action()})
  button(toast,'',()=>toast.hidden=true,'','close','Закрыть')
}
function reconcile(next){
  for(const round of next.rounds)for(const v of round.variants){
    if(temporary.has(v.file)){
      if(v.hash&&v.hash!==temporary.get(v.file).hash)throw Error('Не совпадает версия · '+v.file)
      temporary.delete(v.file)
    }
  }
  const fresh=indexOf(next)
  const added=[...fresh.items.keys()].filter(f=>!cards.has(f))
  for(const f of cards.keys())if(!fresh.items.has(f))throw Error('Пропал исходный путь '+f)
  for(const [f,c] of cards){
    const v=fresh.items.get(f)
    if(JSON.stringify(v)!==JSON.stringify(c.item))updateFrame(c,v)
  }
  project=next
  index=fresh
  for(const f of added)mount(index.items.get(f))
  if(added.length){
    camera.autoGrid=false
    const base=index.items.get(added[0]).parent||index.items.get(added[0]).previousScreen
    if(overview()||allFiles().includes(base)){
      // Keep origin positions stable when adding a revision beside its source.
      items.push(...added.map(f=>cards.get(f)))
    }
    data.positions=placeBatch(index,data.positions,added,base)
  }
  groups()
  refresh()
  persist()
  if(added.length)notify('Готово · '+added.length,()=>{
    const series=project.rounds.findLast(r=>r.exploration?.files.some(f=>added.includes(f)))
    if(series)return changePage(()=>study.route('ideas/series/'+series.exploration.files[0],project))
    if(!added.every(f=>items.includes(cards.get(f))))return board(added)
    choose(added)
    show(added)
  })
  const item=index.items.get(added[0])
  if(added.length===1&&item.parent)button($('toast'),'Сравнить',()=>{
    $('toast').hidden=true
    desk.close()
    inspectItems('changes',[item.file])
  })
}
async function update(){
  if(reading || switching || opening || storing || gesture || document.querySelector('dialog[open]:not(#desk)'))return
  reading=true
  try{
    const selected=project
    const raw=await read('board.json')
    if(selected!==project||gesture || document.querySelector('dialog[open]:not(#desk)'))return
    if(raw===revision) {
      $('alert').hidden=true
      for(const c of cards.values())if(c.error && !c.code)load(c)
      return
    }
    const next=JSON.parse(raw)
    validate(next)
    if(!project){
      $('welcome').hidden=next.projects.length>0
      if(!next.projects.length){
        $('welcomeDrafts').hidden=!history(emptyProject).length
        view.dataset.context=JSON.stringify({origin:location.origin,studio:document.documentElement.dataset.studio,mode:'empty',
          project:null,visible:[],approved:[]})
        revision=raw
        $('alert').hidden=true
        return
      }
    }
    if(book) {
      const nextProject=next.projects.find(p=>p.id===project.id)
      if(!nextProject)throw Error('Проект отсутствует в новом списке')
      if(JSON.stringify(nextProject)!==JSON.stringify(project))reconcile(nextProject)
      else {
        const other=next.projects.find(p=>JSON.stringify(p)!==JSON.stringify(book.projects.find(old=>old.id===p.id)))
        if(other)notify('Есть изменения в «'+other.title+'»',()=>{
          $('projects').value=other.id
          $('projects').onchange()
        })
      }
    }
    book=next
    $('projects').replaceChildren(...book.projects.map(p=>new Option(p.title,p.id)))
    if(!project)await switchProject([route().project,lastProject(),book.active].find(id=>book.projects.some(p=>p.id===id)))
    $('projects').value=project.id
    revision=raw
    $('alert').hidden=true
  }catch(e){
    $('alert').hidden=false
    $('alert').textContent='Не удалось обновить студию. Проверьте сервер и board.json. '+e.message
  }finally{reading=false}
}
const desk=createDesk({
  brief:request=>task('new',[],undefined,request),
  state:()=>({project,index,cards,data,gallery:study?gallery:null,load,approve,approveFiles,handoff,interest,compareActions,
    received:({target,count})=>notice('Codex принял задание'+(target?' · '+label(cards.get(target)):'')+' · вариантов '+count),
    busy:switching||storing||opening||!!editor||!!gesture||noting||!$('conflict').hidden}),
  async navigate(action){
    if(action==='board')return board()
    if(action==='back')return back()
    return changePage(()=>study.route('ideas/'+(action==='favorites'?'favorites':'all'),project))
  },
  restore:refresh
})
await update()
const interrupted=interruptedBrief()
if(interrupted)briefNotice({id:interrupted.project},interrupted.id,'interrupted')
const address=new URL(location.href)
if(address.searchParams.has('brief')&&$('alert').hidden&&!document.querySelector('dialog[open]')){
  address.searchParams.delete('brief')
  window.history.replaceState(null,'',address)
  task('new')
}
try{await desk.register()}catch(error){console.warn('Недоступно управление через WebMCP',error)}
setInterval(()=>{if(!document.hidden)update()},4000)
