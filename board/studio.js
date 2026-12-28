import {indexProject,layout,bounds,fit,clamp,zoomAt,projectPoint,intersects,snap,comparison} from './model.js'
import {$,button,pressed,node,icon} from './ui.js'
import {read,loadFrame,createFrame,updateFrame} from './frames.js'
import {preferences,lastProject,rememberProject,withLocal,pending,restoreExport} from './storage.js'
import {validate} from './manifest.js'
import {draft,history} from './tasks.js'
import {noteText,roles,tasks} from './brief.js'
import {schema} from './design.js'
import {openEditor,results} from './editor.js'
import {openLibrary} from './library.js'
import {controls,describe,route,wide} from './live.js'
import {arrangeSeries,appendSeries,alignment} from './canvas.js'
import {explore} from './explore.js'
import {createDesk} from './desk.js'

const view=$('view'), cards=new Map()
const desktop=matchMedia('(min-width:1100px)')
let book,project,index,prefs,data,chosen=[],highlight=[],sections=[]
let camera={x:0,y:0,z:1},mode='board',active,stack=[],animation,space=false
let undo=[],redo=[],pair=[],pool=[],single=false,gesture,skipClick=false,hand=false
let sources=[]
let viewing=[],previous,noting=false,initialGrid=false,gridPositions
let gallery
function closeIdeas(changeProject=false){
  if(!gallery)return
  gallery.close()
  gallery=null
  document.body.classList.remove('exploring')
  data.exploration.open=false
  if(!changeProject)for(const card of cards.values())if(!card.request)load(card)
  refresh()
  persist()
  $(inPreview()?'ideas':'findIdeas').focus({preventScroll:true})
}
function openIdeas(target=''){
  if(!project||gallery)return
  if(noting)setNoting(false)
  stop()
  $('menu').hidePopover()
  document.body.classList.add('exploring')
  $('toast').hidden=true
  const origin=(inPreview()?viewing:chosen).map(file=>({file,hash:cards.get(file)?.hash}))
  gallery=explore({project,book,data,index,cards,prefs,target,origin,load,desk,brief:()=>task('new'),close:()=>closeIdeas(),
    change:id=>changeProject(id,{project:id,files:['ideas']}),
    show:(file,stored)=>{
      closeIdeas()
      if(!cards.has(file))reconcile(project)
      $('toast').hidden=true
      openLive([file])
      if(stored)notify('На доске · '+cards.get(file).item.name,()=>{toBoard();choose([file]);show([file])})
    }})
  return gallery.ready
}
$('ideas').onclick=$('findIdeas').onclick=()=>openIdeas()
const inPreview=()=>mode==='live'
function liveTools(){
  const starred=data.stars.includes(active)
  if(viewing.length===2)$('split').title='Оставить «'+current().item.name+'»'
  pressed($('favorite'),starred)
  $('favorite').title=starred?'Убрать из избранного':'В избранное'
  $('favorite').setAttribute('aria-label',$('favorite').title)
  const count=viewing.reduce((n,f)=>n+openNotes(f).length,0)
  const tool=$('pinNote')
  tool.dataset.count=count||''
  tool.title=noting?'Выйти из пометок · Esc':count?'Пометки · '+count:'Пометить область'
  tool.setAttribute('aria-label',tool.title)
  pressed(tool,noting)
  for(const [i,picker] of $('pickers').querySelectorAll('label').entries())
    picker.classList.toggle('active',viewing[i]===active)
}
function setNoting(on){
  if(!on&&gesture?.kind==='mark')endGesture(true)
  noting=on
  view.classList.toggle('noting',on)
  if(on)for(const f of viewing)markers(cards.get(f))
  liveTools()
  paint()
}
$('pinNote').onclick=()=>setNoting(!noting)
$('favorite').onclick=()=>toggleStar(active)
$('canvas').onclick=()=>overview()
function describeView(){
  if(desk.open)return desk.sync()
  if(gallery)return
  const comparing=mode==='compare'
  describe({project,index,cards,data,mode,active,previous,
    files:inPreview()?viewing:comparing&&!single?pair:mode==='board'?chosen:active?[active]:[],
    sources:comparing?sources:[]})
}
function openLive(files,focus=false){
  if(!files[0]||!cards.has(files[0]))return
  if(noting)setNoting(false)
  stop()
  stack=[]
  const [left,right]=files
  previous=viewing[0]!==left?viewing[0]||previous:right||previous
  if(previous===left||!cards.has(previous))previous=undefined
  viewing=wide.matches&&cards.has(right)&&right!==left?[left,right]:[left]
  active=left
  mode='live'
  data.live=viewing
  data.previous=previous
  refresh()
  persist()
  if(focus)($('strip').querySelector('#variants:not([hidden]) [aria-selected=true],#pickers:not([hidden]) select')||$('more')).focus()
}
function previewBar(){
  const [left,right]=viewing
  const other=previous||cards.get(left).item.parent||allFiles().find(f=>f!==left)
  controls({project,cards,files:viewing,other,collapse:()=>openLive([active],true),choose:files=>{
    const side=document.activeElement.getAttribute('aria-label')
    openLive(files,document.activeElement.getAttribute('role')==='tab')
    if(side==='Справа'&&viewing[1]){
      active=viewing[1]
      liveTools()
      describeView()
    }
    if(side)$('pickers').querySelector('[aria-label="'+CSS.escape(side)+'"]')?.focus()
  },menu:()=>{
    const root=$('quick')
    root.replaceChildren()
    const add=(name,action,symbol)=>button(root,name,()=>{$('menu').hidePopover();action()},'',symbol)
    $('jump').replaceChildren(...book.projects.map(p=>new Option(p.title,p.id)))
    $('jump').value=project.id
    $('jump').onchange=()=>{
      $('menu').hidePopover()
      $('projects').value=$('jump').value
      $('projects').onchange()
    }
    node(root,'hr')
    node(root,'b',(right?(active===right?'Справа · ':'Слева · '):'')+current().item.name)
    node(root,'small',current().item.idea)
    if(previous&&cards.has(previous))add('Предыдущий вариант',()=>openLive([previous],true),'back')
    if(right)add('Объединить',()=>task('merge',[left,right]),'stack')
    if(schema(current().item)&&current().code)add('Править',()=>edit(),'edit')
    if(!$('favorite').offsetWidth)add(data.stars.includes(active)?'Убрать из избранного':'В избранное',()=>toggleStar(active),'star')
    if(openNotes(active).length)add('Все пометки · '+openNotes(active).length,notesMenu,'mark')
    add('Код',source,'code')
    if(current().item.parent||current().item.trace)add('О версии',()=>results(current().item,inspectDifference),'undo')
    add('Действия с экраном',actions,'more')
    node(root,'hr')
    add('Система проекта',()=>$('library').click(),'stack')
    add('Бриф нового проекта',()=>task('new'),'brief')
    add('Черновики',()=>$('drafts').click(),'frame')
    add('Порядок передачи',handoff,'check')
    add('Добавить',()=>$('add').click(),'plus')
  }})
  liveTools()
}
function grid(added){
  const width=Math.max(1,W()-2*pad()),height=Math.max(1,H()-2*pad()-58)
  // A mobile width selected for one screen must not reserve an entire desktop column.
  const items=new Map()
  for(const [f,v] of index.items)items.set(f,{...v,w:cards.get(f)?.width??v.w})
  const board={items,groups:index.groups}
  if(added)return appendSeries(board,data.positions,added,width,height)
  gridPositions=arrangeSeries(board,width,height)
  return gridPositions
}
function restoreBoard(){
  if(initialGrid||data.camera?.autoGrid){
    data.positions=grid()
    initialGrid=false
    data.camera=target(allFiles())
    if(data.camera)data.camera.autoGrid=true
  }
  move(data.camera || target(allFiles()) || {x:0,y:0,z:1})
}
function overview(){
  if(!inPreview())return
  if(noting)setNoting(false)
  mode='board'
  chosen=data.selection??[]
  active=chosen.at(-1)
  refresh()
  restoreBoard()
  view.focus({preventScroll:true})
}
$('watch').onclick=()=>openLive(active?[active]:viewing.length?viewing:[allFiles()[0]],true)
window.addEventListener('hashchange',()=>{
  if(!project||document.querySelector('dialog[open]:not(#desk)'))return
  const r=route()
  if(r.project===project.id&&r.files[0]?.startsWith('desk/'))return desk.link(r.files)
  if(desk.open)desk.close()
  if(r.project!==project.id){
    if(book.projects.some(p=>p.id===r.project))changeProject(r.project,r)
    return
  }
  if(gallery)closeIdeas()
  if(r.files[0]?.startsWith('ideas'))openIdeas(r.files[0])
  else if(r.files[0]==='board')toBoard()
  else openLive(r.files)
})
const current=()=>cards.get(active)
const W=()=>view.clientWidth, H=()=>view.clientHeight
const world=f=>({...data.positions[f],w:cards.get(f).width,h:index.items.get(f).h})
const rect=f=>mode==='compare'?single?{...world(f),x:0,y:0}:comparison(pair,cards,W()).rects[f]:world(f)
const box=files=>bounds(files.map(rect))
const allFiles=()=>[...index.items.keys()]
const pad=()=>W()<600?16:24
const screen=(r)=>projectPoint(r,camera,W(),H())
function persist(){
  if(mode==='board') {
    data.camera=camera
    data.last=active
    data.selection=chosen
  }
  prefs.save()
}
function place(el,r) {
  el.style.transform='translate('+r.x+'px,'+r.y+'px)'
  el.style.width=r.w+'px'
  el.style.height=r.h+'px'
}
function paint() {
  if(desk.open)return
  if(inPreview()){
    for(const [f,c] of cards){
      const visible=viewing.includes(f)
      c.el.hidden=!visible
      c.el.className=visible?(viewing[1]===f?'live right':'live'):''
      c.frame.inert=!visible||noting
      c.frame.tabIndex=visible&&!noting?0:-1
      c.cover.hidden=!noting
      c.marks.hidden=!noting
      if(!visible)continue
      const {w,narrow}=c.item
      c.el.style.setProperty('--min',((narrow||w)>480?(narrow||w):0)+'px')
      c.el.style.setProperty('--max',w<=480?w+'px':'none')
      c.el.style.setProperty('--offset',w<=480?w/2+'px':'100%')
    }
    return
  }
  $('percent').textContent=+(camera.z*100).toFixed(1)+'%'
  view.style.setProperty('--scale',camera.z)
  const board=mode==='board'
  const spacing=20*camera.z/2**Math.round(Math.log2(camera.z))
  view.style.backgroundSize=spacing+'px '+spacing+'px'
  view.style.backgroundPosition=(W()/2-camera.x*camera.z)%spacing+'px '+(H()/2-camera.y*camera.z)%spacing+'px'
  $('groups').hidden=!board
  if(board) for(const {group,el} of sections) {
    const r=screen(box(group.files))
    const far=group.files.every(f=>{const frame=screen(rect(f));return frame.h<62||frame.w<75})
    el.classList.toggle('distant',far)
    place(el,{x:r.x,y:r.y-(far?20:55),w:r.w,h:r.h+(far?20:55)})
  }
  for(const [file,c] of cards) {
    c.el.removeAttribute('role')
    c.el.removeAttribute('aria-labelledby')
    const visible=board || active===file || mode==='compare' && !single && pair.includes(file)
    const live=mode==='play' && active===file && !hand
    const interactive=live||mode==='compare'&&visible
    c.el.classList.remove('right')
    if(c.frame.inert===interactive||c.cover.hidden!==interactive){
      c.frame.inert=!interactive
      c.frame.tabIndex=interactive?0:-1
      c.cover.hidden=interactive
    }
    c.el.classList.toggle('live',live)
    c.el.hidden=!visible
    if(!visible) continue
    const r=screen(rect(file))
    place(c.el,r)
    c.surface.style.transform='scale('+camera.z+')'
    c.el.classList.toggle('compact',r.w<165)
    c.el.classList.toggle('tiny',board && (r.h<62||r.w<75))
    c.el.classList.toggle('viewed',board && viewing.includes(file))
    c.el.classList.toggle('chosen',board?chosen.includes(file):mode==='compare' && active===file)
    c.el.classList.toggle('highlight',board && highlight.includes(file))
    c.el.classList.toggle('approved',board && data.approvals.includes(file))
    c.marks.hidden=interactive||mode==='mark'
    pressed(c.name,chosen.includes(file))
    pressed(c.star,data.stars.includes(file))
  }
}
function openNotes(file){
  return (data.notes[file]||[]).filter(n=>!n.done&&!n.deleted)
}
function markers(c){
  c.marks.replaceChildren()
  for(const n of openNotes(c.file)){
    const width=inPreview()?c.frame.clientWidth:c.width
    const el=node(c.marks,'span','','area')
    el.style.cssText='--x:'+n.x+';--y:'+n.y+';width:'+n.w*100+'%;height:'+n.h*100+'%'
    el.classList.toggle('stale',n.width!==width||n.state!==c.state||n.hash&&n.hash!==c.hash||
      n.scroll!=null&&n.scroll!==c.visible?.scroll)
    const pin=button(el,String(n.id),()=>{
      if(mode==='board')choose([c.file])
      else if(mode==='compare')selectSide(c.file)
      else if(inPreview()){active=c.file;describeView();liveTools()}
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
function target(files) {
  const padding=pad(), inset=mode==='compare'?12:mode==='play'?16:padding
  return fit(box(files),W(),H()+2*(padding-inset),padding,mode==='board'?58:mode==='play'?0:30)
}
function show(files,smooth=true) {
  if(!files.length)return
  if(mode==='board'&&data.positions===gridPositions&&files.length===cards.size){
    data.positions=grid()
    move({...target(files),autoGrid:true},smooth)
  }else move(target(files),smooth)
}
function zoom(z,x=0,y=0) {
  const min=mode==='board'?Math.min(.05,target(allFiles())?.z||.05):.05
  move(zoomAt(camera,clamp(z,min,4),x,y))
}
function choose(files) {
  chosen=files
  active=files.at(-1)
  refresh()
  persist()
}
function clickFrame(f,e) {
  if(mode==='compare')return selectSide(f)
  if(mode!=='board')return
  highlight=[]
  choose(e.shiftKey ? chosen.includes(f)?chosen.filter(x=>x!==f):[...chosen,f] : [f])
}
function focusFrame(file) {
  if(!file || mode!=='board')return
  stop()
  choose([file])
  stack.push({mode,active,camera,chosen,focus:document.activeElement})
  mode='focus'
  refresh()
  show([file],false)
  view.focus({preventScroll:true})
}
function play(file) {
  if(!file || !cards.get(file).code || mode==='play')return
  stop()
  if(mode==='board')choose([file])
  if(mode==='compare')active=file
  stack.push({mode,active,camera,chosen,focus:document.activeElement})
  active=file
  hand=false
  mode='play'
  refresh()
  if(stack.at(-1).mode!=='focus')show([file],false)
  $('back').focus({preventScroll:true})
}
function back() {
  stop()
  if(!stack.length) {choose([]);return}
  const prev=stack.pop()
  ;({mode,active,camera,chosen}=prev)
  refresh()
  if(mode==='board'&&camera.autoGrid)restoreBoard()
  const dest=prev.focus?.isConnected && prev.focus.offsetWidth ? prev.focus : current()?.name || view
  dest.focus({preventScroll:true})
}
function toBoard(){while(stack.length) back();overview()}
function source() {
  const c=current()
  $('path').textContent=c.file
  $('source').textContent=c.code || c.error || 'Загрузка…'
  $('code').showModal()
}
function changeSize() {
  const c=current()
  const small=c.width===c.item.w
  for(const file of mode==='compare'?pair:[active]){
    const other=cards.get(file)
    other.width=small && other.item.narrow?other.item.narrow:other.item.w
    other.frame.width=other.width
    data.widths[file]=other.width
    markers(other)
  }
  persist()
  refresh()
  show(mode==='compare'&&!single?pair:[active],false)
}
function options(title,entries){
  const root=$('options')
  root.replaceChildren()
  $('commands').querySelector('h2').textContent=title
  for(const [label,action] of entries) {
    button(root,label,()=>{$('commands').close();action()}).disabled=!action
  }
  $('commands').showModal()
}
const emptyProject={id:''}
function task(action,files=[active],id,request){
  draft(action,project??emptyProject,action==='new'?[]:files,{data,index,cards,edit},id,request)
}
$('startBrief').onclick=()=>task('new')
$('welcomeDrafts').onclick=$('drafts').onclick=()=>{
  const entries=history(project??emptyProject).map(d=>[tasks[d.action][0]+' · '+(d.sources.map(s=>s.name).join(' / ')||d.prompt.slice(0,40)),()=>task(d.action,d.sources.map(s=>s.file),d.id)])
  options('Черновики',entries.length?entries:[['Пока нет заданий']])
}
$('library').onclick=()=>openLibrary({project,index,data,file:active,prefs,edit,cards})
function edit(file=active,proposal){
  const live=inPreview()
  openEditor({project,index,data,prefs,cards,file,proposal,save:version=>{
    data.widths[version.file]=cards.get(version.parent).width
    reconcile(project)
    $('toast').hidden=true
    if(live)openLive([version.file])
    else {
      toBoard()
      choose([version.parent,version.file])
      compare(chosen)
    }
    results(version,inspectDifference)
  }})
}
function inspectDifference(v,issue){
  toBoard()
  choose([v.parent,v.file])
  compare(chosen)
  if(current().width!==issue.width)changeSize()
  if(issue.id)edit(v.file,{part:issue.id,width:issue.width,state:issue.state})
}
$('add').onclick=()=>options('Добавить',[
  ['Новый проект',()=>task('new')],
  ['Справка по студии',()=>$('guide').showModal()],
  ['Экран в этом проекте',current()?.code && (()=>task('screen'))],
  ['Ещё варианты выбранного',current()?.code && (()=>task('more'))]
])
function approve(file){
  const approved=data.approvals
  if(approved.includes(file)){
    approved.splice(approved.indexOf(file),1)
    delete data.approvedHashes[file]
  }else{
    approved.push(file)
    data.approvedHashes[file]=cards.get(file).hash
  }
  refresh()
  persist()
}
function handoff(){
  const steps=$('steps'),files=data.approvals
  steps.replaceChildren()
  const warnings=[]
  const reorder=(i,j)=>{
    ;[files[i],files[j]]=[files[j],files[i]]
    persist()
    handoff()
  }
  const missing=files.some(f=>!cards.get(f)?.code||data.approvedHashes[f]!==cards.get(f).hash)
  if(missing)warnings.push('Файл недоступен, изменился или утверждён в прежней студии. Сверьте его и утвердите заново.')
  files.forEach((f,i)=>{
    const item=index.items.get(f)
    if(item?.parent && files.includes(item.parent))warnings.push('Выбраны исходник и его версия. Уточните назначение обоих шагов.')
    if(item?.previousScreen && files.indexOf(item.previousScreen)>i)warnings.push('Предыдущий шаг стоит позже. Проверьте порядок.')
    const row=document.createElement('div')
    row.className='row'
    const label=document.createElement('div')
    label.textContent=(i+1)+'. '+(item?.name||'Недоступно')
    const path=document.createElement('small')
    path.textContent=f
    label.append(path)
    row.append(label)
    button(row,'↑',()=>reorder(i,i-1),'',null,'Выше').disabled=i===0
    button(row,'↓',()=>reorder(i,i+1),'',null,'Ниже').disabled=i===files.length-1
    button(row,'',()=>{approve(f);handoff()},'','close','Исключить · '+f)
    steps.append(row)
  })
  $('warnings').textContent=[...new Set(warnings)].join(' ')
  $('build').disabled=!files.length || missing
  $('build').onclick=()=>{$('handoff').close();task('build',[...files])}
  if(!$('handoff').open)$('handoff').showModal()
}
$('approved').onclick=handoff
function actions(){
  const v=current().item
  const parents=v.sources || (v.parent?[{file:v.parent,role:'base'}]:[])
  const entries=[
    [data.approvals.includes(active)?'Снять с реализации':'В реализацию',current().code&&(()=>approve(active))],
    ['Сохранить решение',()=>$('library').click()],
    ['Порядок передачи',handoff],
    ['Код',source],
    ['Ещё три',()=>task('more')],
    ['Пометить область',startMark],
    [data.stars.includes(active)?'Убрать из избранного':'В избранное',()=>toggleStar(active)],
    ['Перезагрузить этот экран',()=>$('reset').showModal()]
  ]
  if(mode==='board')entries.push(['Размещение',moveMenu])
  if(mode==='compare'){
    entries.unshift(['Убрать из сравнения · '+cards.get(pair[1]).item.name,removeCandidate])
    entries.unshift(['Доработать',current().code&&(()=>task('edit'))])
    if(schema(v))entries.unshift(['Править',current().code&&(()=>edit())])
    if(!sources.includes(pair[1]))entries.unshift(['Заменить источник',replaceSource])
  }
  if(data.notes[active]?.length)entries.push(['Все пометки · '+data.notes[active].length,notesMenu])
  if(v.parent)entries.unshift(['Сравнить с исходником',cards.has(v.parent)&&(()=>{const f=active;if(inPreview())openLive([v.parent,f]);else{toBoard();compare([v.parent,f])}})],['Что изменилось',()=>results(v,inspectDifference)])
  if(v.local)entries.unshift(['Скачать HTML',()=>download(v.file.split('/').pop(),v.html,'text/html')])
  for(const s of parents)entries.push([roles[s.role]+' · '+(index.items.get(s.file)?.name||'Недоступно')+' · '+s.file+(s.note?' · '+s.note:''),cards.has(s.file)&&(()=>{toBoard();choose([s.file]);show([s.file])})])
  if(v.previousScreen)entries.push(['Предыдущий шаг · '+v.previousScreen,()=>{toBoard();choose([v.previousScreen]);show([v.previousScreen])}])
  for(const item of index.items.values())if(item.previousScreen===active)entries.push(['Следующий шаг · '+item.name,()=>{toBoard();choose([item.file]);show([item.file])}])
  options(v.name,entries)
  const info=document.createElement('p')
  info.textContent=v.idea+' · '+v.file
  $('options').prepend(info)
}
function startMark(){
  stop()
  if(inPreview()){setNoting(true);return}
  stack.push({mode,active,camera,chosen,focus:document.activeElement})
  const fitFrame=['compare','board'].includes(mode)
  mode='mark'
  refresh()
  if(fitFrame)show([active],false)
}
function notesMenu(){
  const entries=[]
  for(const n of data.notes[active]){
    function flip(key){
      n[key]=!n[key]
      markers(current())
      persist()
      if(inPreview())liveTools()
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
  $('noteState').value=area.state??current().state
  $('resolveNote').hidden=!area.id
  const finish=()=>{
    $('note').close()
    if(mode==='mark')back()
    if(noting)setNoting(false)
    markers(current())
    persist()
    refresh()
  }
  $('resolveNote').onclick=()=>{area.done=true;finish()}
  $('saveNote').onclick=()=>{
    const notes=data.notes[file]??=[]
    const n=area.id?area:{...area,id:notes.length+1,file,hash:current().hash}
    Object.assign(n,{text:$('comment').value.trim(),kind:$('noteKind').value,state:$('noteState').value})
    if(!area.id)notes.push(n)
    finish()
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
  if(mode==='mark')back()
  if(inPreview())$('pinNote').focus({preventScroll:true})
}
function context() {
  const root=$('context')
  root.replaceChildren()
  root.scrollLeft=0
  $('insight').hidden=mode!=='compare'
  if(!active)return
  if(mode==='mark'){
    button(root,'Укажите точку или область · Отмена',back)
    return
  }
  if(mode==='board' && chosen.length>1){
    button(root,'Сравнить '+chosen.length,()=>compare(chosen),'primary','stack')
    button(root,'Объединить',()=>task('merge',chosen))
    button(root,'Переместить',moveMenu,'relocate','arrange','Переместить')
    return
  }
  if(mode!=='play') button(root,'',()=>play(active),'primary','play','Запустить').disabled=!current().code
  if(mode==='compare'){
    button(root,'Объединить '+sources.length,()=>task('merge',sources))
    if(pair.length!==sources.length||pair.some((f,i)=>f!==sources[i]))button(root,'Только видимые '+pair.length,()=>task('merge',pair))
    const v=current().item
    $('insight').title=v.idea+(v.tradeoff?' · '+v.tradeoff:'')
    $('insight').onclick=()=>options('Замысел вариантов',pair.map(f=>{
      const item=index.items.get(f)
      return [item.name+' · '+item.idea+' · '+(item.tradeoff||project.rounds.find(r=>r.name===item.group)?.note||'Компромисс ещё не описан'),()=>selectSide(f)]
    }))
    button(root,'',startMark,'','mark','Пометить область')
    button(root,'',actions,'','more','Действия с экраном')
    return
  }
  if(mode==='board'){
    const star=button(root,'',()=>toggleStar(active),'','star',data.stars.includes(active)?'Убрать из избранного':'В избранное')
    pressed(star,data.stars.includes(active))
  }
  if(schema(current().item))button(root,'Править',()=>edit(),'editAction','edit','Править').disabled=!current().code
  if(mode==='board')button(root,'',()=>focusFrame(active),'','fit','Крупно')
  if(mode==='board')button(root,'',()=>task('edit'),'','brief','Доработать').disabled=!current().code
  else button(root,'Доработать',()=>task('edit')).disabled=!current().code
  if(mode!=='play')button(root,'',startMark,'','mark','Пометить область')
  if(mode==='play')button(root,'',source,'','code','Код')
  if(current().error)button(root,'Сброс',()=>$('reset').showModal())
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
function refresh() {
  if(desk.open)return desk.sync()
  if(gallery)return
  document.body.classList.toggle('preview',inPreview())
  document.body.dataset.mode=mode
  view.tabIndex=inPreview()?-1:0
  view.setAttribute('aria-label',inPreview()?'Макеты':'Доска')
  $('watch').disabled=!cards.size
  if(inPreview()){
    previewBar()
    paint()
    describeView()
    return
  }
  document.title=project.title+' · Доска'
  window.history.replaceState(null,'','#'+project.id+':board')
  const board=mode==='board'
  $('tidy').hidden=!board||cards.size<2
  view.classList.toggle('marking',mode==='mark')
  $('undo').disabled=!board || !undo.length
  $('redo').disabled=!board || !redo.length
  $('compare').hidden=mode!=='compare'
  $('hand').hidden=mode!=='play'
  pressed($('hand'),hand)
  view.classList.toggle('hand',mode==='play' && hand)
  if(mode==='compare')compareTools()
  $('mode').hidden=board
  $('back').lastChild.textContent=stack.length>1?'Назад':'К доске'
  $('exit').hidden=stack.length<=1
  $('tools').hidden=!board
  $('nav').hidden=!board || !navOpen
  $('selected').disabled=!chosen.length
  $('picks').hidden=!project.picks?.length
  $('stars').disabled=!data.stars.length
  $('picks').title=project.summary || 'Показать подборку'
  $('navToggle').title='Экраны проекта'
  $('projects').title=project.brief
  $('approved').hidden=!data.approvals.length
  $('approved').lastChild.textContent=data.approvals.length
  $('empty').hidden=!!cards.size
  $('status').textContent=!board?'':chosen.length===1 ? current().item.name : chosen.length?'Выбрано · '+chosen.length:'Экранов · '+cards.size
  if(!board) {
    updateTitle()
    $('size').textContent=current().width+' × '+current().item.h+(current().item.narrow?' ⇄':'')
    $('size').disabled=mode==='mark'||!current().item.narrow
  }
  context()
  tabStops()
  list()
  paint()
  describeView()
}
function updateTitle(){
  const c=current()
  const subtitle=c.state&&c.state!=='Начало'?' · '+c.state:''
  $('modeName').textContent=c.item.name+subtitle
  $('modeName').title=$('modeName').textContent
}
let navOpen=false
function nav(open,search=false) {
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
  dismissNav()
  highlight=files
  show(files)
}
function toggleStar(file){
  data.stars=data.stars.includes(file)?data.stars.filter(f=>f!==file):[...data.stars,file]
  highlight=highlight.filter(f=>data.stars.includes(f))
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
        clickFrame(f,e)
        show([f])
      },'grow',null,name+' · '+f)
      const title=document.createElement('span')
      title.textContent=name
      b.append(title)
      const description=node(b,'small',idea)
      description.setAttribute('aria-hidden','true')
      b.title=idea+' · '+f
      pressed(button(row,'',()=>toggleStar(f),'','star','В избранное · '+name),data.stars.includes(f))
      root.append(row)
    }
  }
  if(!root.childElementCount)root.textContent='Совпадений нет'
}
async function load(c) {
  c.ready=loadFrame(c)
  await c.ready
  if(cards.get(c.file)!==c)return
  describeView()
  markers(c)
  if(c===current()&&!inPreview()){
    context()
    tabStops()
    if($('code').open)$('source').textContent=c.code || c.error
  }
}
function mount(item,defer=false) {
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
    if(desk.open)return desk.sync()
    if(mode==='compare'&&pair.includes(file)&&document.activeElement===c.frame&&active!==file)selectSide(file)
    if(inPreview()&&viewing.includes(file)&&document.activeElement===c.frame&&active!==file){
      active=file
      liveTools()
    }
    if(!c.el.hidden)describeView()
  }
  if(data.widths[file]===item.narrow&&item.narrow)c.frame.width=c.width=item.narrow
  c.restoreState=schema(item)?.states?.indexOf(data.states[file])>0?schema(item).states.indexOf(data.states[file]):0
  c.onstate=state=>{
    markers(c)
    if(current()===c&&mode!=='board'&&!inPreview())updateTitle()
    if(data.states[file]===state||!data.states[file]&&state==='Начало')return
    data.states[file]=state
    prefs.save()
  }
  cards.set(file,c)
  c.name.onclick=c.cover.onclick=e=>clickFrame(file,e)
  c.name.ondblclick=c.cover.ondblclick=()=>{if(mode==='board')openLive([file],true)}
  c.star.onclick=()=>toggleStar(file)
  c.play.onclick=()=>play(file)
  $('cards').append(c.el)
  if(!defer)load(c)
}
function groups(){
  $('groups').replaceChildren()
  sections=index.groups.map(group=>{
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
async function switchProject(id,board=false,r=route()) {
  stop()
  $('toast').hidden=true
  $('conflict').hidden=true
  const next=book.projects.find(p=>p.id===id) || book.projects[0]
  const saved=await preferences(next,indexProject(next))
  project=next
  $('projects').value=project.id
  prefs=saved
  data=prefs.data
  index=indexProject(withLocal(project,data))
  const baseline=layout(index)
  initialGrid=Object.entries(data.positions).every(([f,v])=>v?.x===baseline[f]?.x&&v?.y===baseline[f]?.y)
  data.positions=layout(index,data.positions)
  cards.clear()
  $('cards').replaceChildren()
  mode='board'
  stack=[]
  undo=[]
  redo=[]
  highlight=[]
  chosen=data.selection??(data.last?[data.last]:[])
  active=chosen.at(-1)
  viewing=[]
  noting=false
  view.classList.remove('noting')
  previous=data.previous
  const requested=r.project===project.id?r.files:[]
  const firstVisit=!r.project&&index.items.size&&!data.last&&!data.live?.length&&data.exploration.open===undefined
  const ideas=requested[0]?.startsWith('ideas')||(!board&&!requested.length&&(data.exploration.open||firstVisit))
  for(const item of index.items.values())mount(item,ideas)
  groups()
  const pinned=desktop.matches && data.pinned===true
  $('nav').classList.toggle('pinned',pinned)
  nav(pinned)
  const start=[requested[0],data.live?.[0],data.last,project.picks?.[0],allFiles()[0]].find(f=>cards.has(f))
  if(start&&!board&&requested[0]!=='board'){
    $('empty').hidden=true
    openLive([start,requested[1]||(!requested.length&&data.live?.[1])])
  }else{
    refresh()
    restoreBoard()
    persist()
  }
  if(ideas)await openIdeas(requested[0])
  else if(requested[0]?.startsWith('desk/'))await desk.link(requested)
}
let switching=false
$('projects').onchange=()=>changeProject($('projects').value)
async function changeProject(id,destination){
  if(switching||!project)return
  switching=true
  try{
    persist()
    if(!$('conflict').hidden){$('projects').value=project.id;return}
    if(gallery)closeIdeas(true)
    await switchProject(id,destination?destination.files[0]==='board':!inPreview(),destination)
    rememberProject(project.id)
  }finally{switching=false}
}
window.addEventListener('storage',e=>{if(e.key===prefs?.key)prefs.conflict()})
$('reread').onclick=async()=>{
  if(gallery)closeIdeas()
  stop()
  toBoard()
  prefs=await preferences(project,indexProject(project))
  data=prefs.data
  camera=data.camera||camera
  chosen=data.selection??(data.last?[data.last]:[])
  active=chosen.at(-1)
  reconcile(project)
  for(const c of cards.values()){
    c.frame.width=c.width=data.widths[c.file]||c.item.w
    markers(c)
  }
  undo=[]
  redo=[]
  $('conflict').hidden=true
  refresh()
  move(data.camera||target(allFiles()))
}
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
    if(data.versions.length)openLive([data.versions.at(-1).file])
  }catch(error){$('system').close();options('Восстановление',[[error.message]])}
}
$('pin').onclick=()=>{
  data.pinned=$('nav').classList.toggle('pinned')
  nav(true)
  persist()
}
$('closeNav').onclick=()=>nav(false)
$('navToggle').onclick=()=>nav(!navOpen)
const narrowTools=matchMedia('(max-width:650px)')
function dockActions(){
  if(narrowTools.matches)$('nav').append($('projectActions'))
  else $('add').before($('projectActions'))
}
narrowTools.onchange=dockActions
dockActions()
$('search').onclick=()=>{toBoard();nav(true,true)}
$('query').oninput=list
$('picks').onclick=()=>navigate(project.picks)
$('stars').onclick=()=>navigate(data.stars)
$('back').onclick=back
$('exit').onclick=toBoard
$('reload').onclick=()=>{
  $('reset').close()
  load(current())
}
$('size').onclick=changeSize
$('hand').onclick=()=>{hand=!hand;refresh();view.focus({preventScroll:true})}
$('actual').onclick=()=>{zoom(1);persist()}
$('plus').onclick=()=>{zoom(camera.z*1.25);persist()}
$('minus').onclick=()=>{zoom(camera.z/1.25);persist()}
$('all').onclick=()=>{toBoard();highlight=[];show(allFiles())}
$('selected').onclick=()=>show(mode==='board'?chosen:[active])
$('tidy').onclick=()=>arrange('grid')
view.onclick=e=>{
  if(e.target===view){dismissNav();highlight=[];if(mode==='board')choose([])}
}
view.addEventListener('click',e=>{
  if(skipClick&&e.detail){e.stopImmediatePropagation();e.preventDefault();skipClick=false}
},true)
let idle
view.addEventListener('wheel',e=>{
  if(!project||inPreview()||gallery)return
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
  if(!project || document.querySelector('dialog[open],:popover-open') || !$('annotation-mode').hidden)return
  if(gallery)return gallery.keydown(e)
  if(inPreview()){
    if(e.key==='Escape'&&noting){setNoting(false);$('pinNote').focus({preventScroll:true});return}
    if(e.shiftKey&&e.code==='Digit1'){$('all').click();e.preventDefault()}
    if((e.metaKey||e.ctrlKey)&&e.code==='KeyK'){$('search').click();e.preventDefault()}
    if(e.key==='Escape'&&viewing.length>1)openLive([active],true)
    return
  }
  if(e.key==='Escape'){
    if(gesture){endGesture(true);return}
    if(navOpen && !$('nav').classList.contains('pinned'))nav(false)
    else back()
    return
  }
  if(e.target.closest('input,textarea,select,[contenteditable]'))return
  if(e.metaKey||e.ctrlKey){
    if(e.code==='KeyK'){e.preventDefault();$('search').click()}
    if(e.code==='KeyZ'){e.preventDefault();$(e.shiftKey?'redo':'undo').click()}
    return
  }
  if(e.shiftKey && e.code==='Digit1'){toBoard();show(allFiles(),false);persist()}
  if(e.shiftKey && e.code==='Digit2'){show(mode==='board'?chosen:[active],false);persist()}
  if(e.shiftKey && e.code==='Digit0')$('actual').click()
  if(e.code==='KeyF')focusFrame(active)
  if(e.code==='KeyC'&&active&&mode==='board'){startMark();return}
  if(e.code==='Enter' && (!e.target.closest('button') || e.target.matches('.cover,.name'))){
    e.preventDefault()
    play(e.target.closest('article')?.dataset.file || active)
  }
  if(e.code==='Space' && !e.target.closest('button')){space=true;e.preventDefault();view.classList.add('pan')}
  if(view.contains(e.target)&&e.code.startsWith('Arrow')){
    e.preventDefault()
    if(gesture)return
    const nudge=mode==='board'&&chosen.length&&e.altKey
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
function releaseSpace(){space=false;view.classList.remove('pan')}
window.addEventListener('keyup',e=>{if(e.code==='Space')releaseSpace()})
window.addEventListener('blur',()=>{releaseSpace();endGesture(true)})
new ResizeObserver(()=>{
  if(!prefs||gallery||desk.open)return
  if(mode==='board'&&camera.autoGrid&&!gesture){
    data.positions=grid()
    move({...target(allFiles()),autoGrid:true})
    persist()
    return
  }
  if(inPreview()){
    if(viewing.length===2&&!wide.matches){openLive([active]);return}
    previewBar()
    describeView()
  }
  paint()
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
  if(mode!=='board'||!from.length)return
  to.push({positions:data.positions,camera})
  const prior=from.pop()
  data.positions={...data.positions,...prior.positions}
  if(prior.camera.autoGrid&&Object.keys(data.positions).length===Object.keys(prior.positions).length)gridPositions=data.positions
  stop()
  camera={...prior.camera,autoGrid:data.positions===gridPositions}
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
  if(gesture || !project || gallery || (inPreview()&&!noting) || !e.isPrimary || e.button>1)return
  const file=e.target.closest('article')?.dataset.file
  const section=sections.find(s=>s.el.contains(e.target))
  const marking=(mode==='mark'||noting) && e.target.closest('.cover')
  if(noting){
    if(!marking||e.button!==0)return
    active=file
    liveTools()
    describeView()
  }
  const pan=space || e.button===1 || mode!=='board'
  if(e.target.closest('.notePin')||!pan && file && !e.target.closest('.name,.cover'))return
  stop()
  const files=section?.group.files || (file?chosen.includes(file)?chosen:[file]:[])
  const kind=marking && !space?'mark':pan?'pan':files.length?'move':'select'
  const r=view.getBoundingClientRect()
  gesture={id:e.pointerId,x:e.clientX,y:e.clientY,left:r.left,top:r.top,kind,files,old:data.positions,camera,chosen,active,add:e.shiftKey}
}
view.onpointermove=e=>{
  const g=gesture
  if(!g || g.id!==e.pointerId)return
  const dx=e.clientX-g.x,dy=e.clientY-g.y,z=g.camera.z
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
    const hits=allFiles().filter(f=>intersects(screen(rect(f)),r))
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
    editNote({width:inPreview()?current().frame.clientWidth:current().width,scroll:current().visible?.scroll,x,y,w,h},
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

function compare(files){
  if(files.length<2)return
  stop()
  stack.push({mode,active,camera,chosen,focus:document.activeElement})
  mode='compare'
  sources=[...files]
  $('nav').hidden=true
  pool=[...new Set([...files,...allFiles()])]
  pair=files.slice(0,files.length>=3 && !comparison(files.slice(0,3),cards,W()).single?3:2)
  active=pair[1]
  const phones=wide.matches&&pair.every(f=>cards.get(f).width<=480)
  single=!phones&&comparison(pair,cards,W()).single
  refresh()
  show(single?[active]:pair,false)
  view.focus({preventScroll:true})
}
function selectSide(f){
  if(!pair.includes(f))return
  active=f
  refresh()
}
function replaceSource(){
  options('Заменить на «'+cards.get(pair[1]).item.name+'»',sources.map((f,i)=>[cards.get(f).item.name,()=>{
    sources[i]=pair[1]
    stack.at(-1).chosen=[...sources]
    stack.at(-1).active=sources.at(-1)
    data.selection=[...sources]
    data.last=sources.at(-1)
    persist()
    refresh()
  }]))
}
function compareTools(){
  const bar=$('pair'),picker=$('candidatePicker')
  bar.replaceChildren()
  pair.forEach((f,i)=>{
    const name=String.fromCharCode(65+i)+' · '+cards.get(f).item.name
    pressed(button(bar,name,()=>selectSide(f),'grow',i===0?'check':null,i===0?'Закреплено · '+name:name),active===f)
    if(i===1)bar.append(picker)
  })
  $('candidate').replaceChildren(...pool.filter(f=>!pair.includes(f)||f===pair[1]).map(f=>new Option(cards.get(f).item.name,f)))
  $('candidate').value=pair[1]
  $('side').textContent=single?'Рядом':'По одному'
  $('next').disabled=$('prev').disabled=$('candidate').length<2
}
function replaceCandidate(f){
  const narrow=cards.get(pair[1]).width!==cards.get(pair[1]).item.w
  const c=cards.get(f)
  c.width=narrow && c.item.narrow?c.item.narrow:c.item.w
  c.frame.width=c.width
  markers(c)
  pair[1]=f
  selectSide(f)
}
function cycle(step){
  const s=$('candidate')
  replaceCandidate(s.options[(s.selectedIndex+step+s.length)%s.length].value)
}
$('candidate').onchange=e=>replaceCandidate(e.target.value)
$('prev').onclick=()=>cycle(-1)
$('next').onclick=()=>cycle(1)
$('swap').onclick=()=>{
  const i=Math.max(1,pair.indexOf(active))
  ;[pair[0],pair[i]]=[pair[i],pair[0]]
  refresh()
}
function removeCandidate(){
  const f=pair[1]
  pool=pool.filter(x=>x!==f)
  if(pair.length>2){pair.splice(1,1);selectSide(pair[1]);show(pair,false)}
  else if(pool.length>1)replaceCandidate(pool.find(x=>x!==pair[0]))
  else back()
}
$('side').onclick=()=>{
  single=!single
  refresh()
  show(single?[active]:pair,false)
}
let revision,reading=false
function notify(message,action) {
  const toast=$('toast')
  if(desk.open)$('desk').append(toast)
  toast.hidden=false
  toast.textContent=message+' '
  button(toast,'Показать',()=>{toast.hidden=true;desk.close();action()})
  button(toast,'',()=>toast.hidden=true,'','close','Закрыть')
}
function reconcile(next) {
  const fresh=indexProject(withLocal(next,data))
  const added=[...fresh.items.keys()].filter(f=>!cards.has(f))
  if(added.length&&data.camera?.autoGrid){
    data.camera.autoGrid=false
    camera.autoGrid=false
  }
  for(const f of cards.keys())if(!fresh.items.has(f))throw Error('Пропал исходный путь '+f)
  for(const [f,c] of cards) {
    const v=fresh.items.get(f)
    if(JSON.stringify(v)!==JSON.stringify(c.item))updateFrame(c,v)
  }
  project=next
  index=fresh
  const firstBatch=!cards.size&&added.length
  data.positions=added.length>1&&!firstBatch?grid(added):layout(index,data.positions)
  for(const f of added)mount(index.items.get(f))
  if(mode==='compare' || stack.some(s=>s.mode==='compare'))pool.push(...added)
  groups()
  refresh()
  if(firstBatch){initialGrid=true;restoreBoard()}
  persist()
  if(added.length)notify('Добавлено · '+added.length,()=>{
    if(gallery)return gallery.added(added,index,project)
    const series=project.rounds.findLast(r=>r.exploration?.files.some(f=>added.includes(f)))
    if(series)return openIdeas('ideas/series/'+series.exploration.files[0])
    if(inPreview())return openLive([added[0]],true)
    toBoard()
    dismissNav()
    choose(added)
    show(added)
  })
  const item=index.items.get(added[0])
  if(added.length===1&&item.parent)button($('toast'),'Сравнить',()=>{
    $('toast').hidden=true
    desk.close()
    if(gallery)closeIdeas()
    if(inPreview())return openLive([item.parent,item.file])
    toBoard()
    compare([item.parent,item.file])
    results(item,inspectDifference)
  })
}
async function update(){
  if(reading || switching || gesture || document.querySelector('dialog[open]:not(#desk)'))return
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
        view.dataset.context=JSON.stringify({origin:location.origin,studio:document.documentElement.dataset.studio,mode:'empty',visible:[]})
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
  state:()=>({project,index,cards,data,mode,gallery,load,
    busy:switching||!!gesture||noting||mode==='mark'||gallery?.busy||!$('conflict').hidden}),
  async navigate(action){
    if(action==='board'){
      if(gallery)closeIdeas()
      toBoard()
    }else if(action==='back'){
      if(gallery)await gallery.back()
      else if(inPreview())overview()
      else back()
    }else if(gallery)await gallery.display(action)
    else await openIdeas('ideas/'+(action==='favorites'?'favorites':'all'))
  },
  restore(){
    if(gallery)gallery.resume()
    else refresh()
  }
})
await update()
const address=new URL(location.href)
if(address.searchParams.has('brief')&&$('alert').hidden&&!document.querySelector('dialog[open]')){
  address.searchParams.delete('brief')
  window.history.replaceState(null,'',address)
  task('new')
}
try{await desk.register()}catch(error){console.warn('Недоступно управление через WebMCP',error)}
setInterval(()=>{if(!document.hidden)update()},4000)
