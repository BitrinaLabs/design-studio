import {$,node,button,field,tick,select,pressed} from './ui.js'
import {draftText,readJSON,saveJSON,durable,withLocal} from './storage.js'
import {guide,roles,tasks,compose,channel,initialQuestions,briefText} from './brief.js'
import {versionContext,sourceVersions,groups,kitOf,schema,system,transfer,memory} from './design.js'
import {showConditions,showRules} from './library.js'
import {verify} from './frames.js'
import {verifyHandoff} from './live.js'
import {stateLabel,transferSnapshot} from './handoff.js'

const prompt=$('prompt'),message=$('message'),delivery=$('delivery'),annotate=$('annotate')
function annotationMode(){
  $('annotation-mode').hidden=!document.oai?.annotation?.isActive?.()
}
document.addEventListener('oaiannotationmodechange',annotationMode)
annotationMode()
const archive=id=>'studio:tasks:'+id
const idFor=(action,files)=>action+':'+(action==='merge'?[...files].sort():files).join('|')
const names=parts=>Object.fromEntries(Object.entries(parts||{}).map(([k,p])=>[k,p.name]))
const toggle=(array,k,on)=>on?[...array,k]:array.filter(i=>i!==k)
export function history(project){
  return Object.values(readJSON(archive(project.id),{})).sort((a,b)=>b.time-a.time)
}
const countInput=$('briefCount').querySelector('input')
function drawQuestions(brief,update){
  const root=$('briefFields')
  root.replaceChildren()
  countInput.value=brief.count??''
  countInput.oninput=()=>{
    brief.count=countInput.value?countInput.valueAsNumber:undefined
    update()
  }
  for(const [i,q] of brief.questions.entries()){
    const answer=brief.answers[i]
    const group=node(root,'fieldset')
    const heading=node(group,'legend',q.question)
    node(heading,'small',q.multiSelect?'Можно несколько':'Один вариант')
    const choices=node(group,'div','','briefChoices')
    for(const {label,description} of q.options){
      const option=button(choices,'',()=>{
        const remove=answer.selected.includes(label)
        answer.selected=q.multiSelect?toggle(answer.selected,label,!remove):remove?[]:[label]
        for(const [j,b] of [...choices.children].entries())pressed(b,answer.selected.includes(q.options[j].label))
        update()
      })
      pressed(option,answer.selected.includes(label))
      const copy=node(option,'span',label)
      if(description)node(copy,'small',description)
      option.className=q.multiSelect?'multiple':'single'
    }
    const custom=node(group,'input')
    custom.setAttribute('aria-label','Свой ответ · '+q.question)
    custom.placeholder='Свой ответ или уточнение'
    custom.value=answer.text
    custom.oninput=()=>{answer.text=custom.value;update()}
  }
}
export function draft(action,project,files,{data,index,cards,edit,onBrief,note},savedId,request){
  const key=archive(project.id),id=savedId||(request?'new:'+crypto.randomUUID():idFor(action,files))
  const saved=readJSON(key,{})[id]
  const legacy='studio:draft:'+action+':'+(action==='new'?'':project.id+':'+files.join('|'))
  const oldText=draftText(legacy)??(['new','edit','more'].includes(action)?draftText('draft:'+action+':'+(files[0]||'')):'')
  const [title,question]=tasks[action]
  const root=$('sources'),constraints=$('constraints'),product=$('product'),dialog=$('draft')
  const merge=action==='merge',build=action==='build'
  const handoff=build?transferSnapshot({project,data,index,cards}).handoff:null
  const approved=file=>handoff?.items.find(s=>s.file===file)
  const questions=request?.questions??initialQuestions
  const brief=action==='new'?(saved?.brief??{questions,answers:questions.map(()=>({selected:[],text:''})),count:request?.count}):null
  let reviewing=false
  const make=(file,i)=>{
    const c=cards.get(file),v=c?.item
    const spec=schema(v)
    const step=approved(file),demo=step?.atApproval
    return {file,name:v?.name||file,width:demo?.width||c?.frame.clientWidth||c?.width,hash:step?.hash||c?.hash,
      state:(demo?demo.state:c?.state)||'',role:i?'detail':'base',
      included:[],kit:kitOf(v),part:spec?.focus||'',target:'',groups:['layout']}
  }
  const sources=saved?.sources||files.map(make)
  if(!build)for(const s of sources)if(!savedId&&!s.manual&&cards.get(s.file)?.state)s.state=cards.get(s.file).state
  if(note){
    const source=sources.find(s=>s.file===note.file)
    if(source&&!source.included.includes(note.id))source.included.push(note.id)
  }
  const base=()=>sources.find(s=>s.role==='base')
  const defaults=()=>merge||action==='edit'?[...(cards.get(base()?.file)?.item.locks??(base()?.kit==='calendar'&&merge?['poster','date','title','action']:[]))]:[]
  let locks=saved?.locks||defaults(),freedom=saved?.freedom||'',stamp=saved?.time
  let checked=action==='new',failure=''
  let previous=!brief&&history(project).find(d=>d.action===action&&d.id!==id)
  $('destination').hidden=!build
  product.value=saved?.destination??draftText(legacy+':destination')??''
  $('task').textContent=title
  $('question').textContent=request?'Задача':question
  prompt.placeholder=brief?'Например, страница тарифов, где предприниматель выберет план для своего магазина':action==='more'?'Необязательно':'Задача и условия проверки'
  prompt.value=saved?.prompt??request?.topic??oldText??''
  dialog.classList.toggle('brief',!!brief)
  dialog.classList.toggle('fromChat',!!request)
  const close=dialog.querySelector('[data-close]')
  close.title=request?'Отменить запуск':'Закрыть'
  close.setAttribute('aria-label',close.title)
  $('briefFields').hidden=!brief
  $('skipBrief').hidden=!request
  if(brief)drawQuestions(brief,update)
  function save(){
    if(brief&&!saved&&!stamp&&!prompt.value&&!brief.count&&!brief.answers.some(a=>a.selected.length||a.text))return
    const drafts=readJSON(key,{})
    if(drafts[id]?.time!==stamp){
      $('problem').textContent='Черновик изменён в другой вкладке. Скопируйте свой текст и откройте задание заново.'
      if(build)$('copy').disabled=annotate.disabled=true
      return
    }
    stamp=Date.now()
    drafts[id]={id,action,sources,locks,freedom,destination:product.value,prompt:prompt.value,time:stamp,brief:brief||undefined}
    saveJSON(key,drafts)
    if(brief)$('welcomeDrafts').hidden=false
    if(!durable(key))$('problem').textContent='Нет места для сохранения. Скопируйте задание перед закрытием.'
  }
  function enriched(s){
    const c=cards.get(s.file),item=c?.item
    const version=approved(s.file)||versionContext({project,data,index,cards},s.file)
    const {context,parent,previousScreen,sources,locks,request}=version
    const history=sourceVersions(version).slice(0,-1)
    return {...s,atApproval:version.atApproval,current:version.current,transition:version.transition,
      notes:data.notes[s.file]||[],parts:schema(item)?.parts,values:item?.values,recipe:item?.recipe,
      ancestors:history.map(v=>v.recipe).filter(Boolean),
      lineage:parent||previousScreen?{parent,previousScreen,sources,locks,request,
        history:history.map(({file,hash,parent,previousScreen,sources,locks})=>({file,hash,parent,previousScreen,sources,locks}))}:undefined,
      context:c&&(s===base()||build)?context:[]}
  }
  function update(){
    const b=base(),parts=schema(cards.get(b?.file)?.item)?.parts||{}
    const detail=sources.filter(s=>s.role==='detail')
    const conflict=merge&&detail.find(s=>locks.includes(s.target)||!s.groups.length)
    const missing=sources.find(s=>build?approved(s.file)?.error:
      !cards.get(s.file)?.code||s.hash&&s.hash!==cards.get(s.file).hash)
    const wrongOrder=build&&(sources.map(s=>s.file).join('|')!==data.approvals.join('|')||
      sources.some(s=>!s.hash||s.hash!==data.approvedHashes[s.file]))
    const err=failure||(missing?'Источник недоступен или изменён · '+missing.file+' · нужна сверка.':
      wrongOrder?'Изменился порядок утверждённых шагов. Откройте передачу заново.':
      conflict?(!conflict.groups.length?'Укажите тип переноса.':'Конфликт · '+parts[conflict.target]?.name+' одновременно закреплено и заменяется. Снимите одно условие.'):'')
    $('problem').textContent=err
    const intent={baseParts:parts,locks:locks.filter(k=>parts[k]),freedom,brief,handoff}
    const text=compose(action,brief?null:withLocal(project,data),sources.map(enriched),prompt.value,product.value,intent)
    message.textContent=text
    const type=channel(text)
    const native=typeof document.oai?.annotation?.request==='function'
    const patch=merge&&transfer(b,detail.map(enriched))
    const invalidCount=brief&&(!countInput.validity.valid||brief.count!=null&&!Number.isSafeInteger(brief.count))
    const valid=!err&&checked&&!invalidCount&&
      (build?product.value.trim()&&prompt.value.trim():prompt.value.trim()||action==='more'||patch)
    const writing=brief&&!reviewing
    $('requestFields').hidden=reviewing
    $('briefReview').hidden=$('editBrief').hidden=!reviewing
    $('briefReview').textContent=reviewing?briefText(prompt.value,brief):''
    $('briefCount').hidden=$('finishBrief').hidden=!writing
    $('copy').hidden=message.parentElement.hidden=!!writing
    $('copy').disabled=annotate.disabled=!valid
    $('preview').hidden=!patch
    $('preview').disabled=!!err||!checked
    $('preview').onclick=()=>edit(b.file,{patch,locks,sources:sources.map(enriched),prompt:prompt.value,freedom,state:b.state,width:b.width,
      notes:sources.flatMap(s=>enriched(s).notes.filter(n=>s.included.includes(n.id)&&!n.done&&!n.deleted))})
    annotate.hidden=!!writing||!native||type==='copy'
    annotate.textContent=type==='element'?'Открыть аннотацию':'Проверить диапазон'
    delivery.textContent=(native&&type==='range'?'Диапазон экспериментальный. ':'')+
      'Черновик · не отправлен. Можно написать в чате проекта.'
    if(brief){
      const answered=brief.answers.filter(a=>a.selected.length||a.text.trim()).length
      const changed=request&&(brief.count!==request.count||prompt.value.trim()!==request.topic.trim())
      $('task').textContent=request?(questions.length===1?'Вопрос из чата':'Вопросы из чата'):reviewing?'Бриф готов':title
      $('finishBrief').disabled=!valid||!!request&&!answered&&!changed
      $('finishBrief').textContent=request?'Продолжить':'Показать сводку'
      if(request){
        const progress=answered&&answered<questions.length?'Заполнено '+answered+' из '+questions.length+'. ':
          !answered&&changed?'Только правки, без ответов. ':''
        delivery.textContent=progress+'Codex продолжит в чате. При пропуске — по исходному запросу.'
      }else delivery.textContent=reviewing?
        'Оставьте сводку открытой и напишите в чате «Создай по брифу». В другом браузере скопируйте задание.':
        'Вопросы необязательны. Для запуска понадобится сообщение в чате.'
      if(invalidCount)delivery.textContent='Укажите целое число макетов от одного или оставьте поле пустым.'+
        (request?' При пропуске Codex продолжит по исходному запросу.':'')
    }
    save()
  }
  function review(on){
    reviewing=on
    update()
    ;(on?$('briefReview'):prompt).focus({preventScroll:true})
    $('draftBody').scrollTop=0
  }
  // close is queued and can arrive after this dialog has been reused. Capture
  // the decision synchronously while the closing form still owns the dialog.
  let decision={status:'cancelled'}
  dialog.onbeforetoggle=brief?({newState})=>{
    if(newState!=='closed')return
    if(request){
      onBrief(id,decision.status,false,brief.count)
      request.done(decision,onBrief.bind(null,id,decision.status,true,brief.count))
    }else if(stamp)onBrief(id,reviewing?'summary':'draft')
  }:null
  if(request){
    onBrief(id,'editing')
    $('finishBrief').onclick=()=>{
      decision={status:'ready',text:briefText(prompt.value,brief)}
      dialog.close()
    }
    $('skipBrief').onclick=()=>{
      decision={status:'skipped'}
      dialog.close()
    }
  }else $('finishBrief').onclick=()=>review(true)
  $('editBrief').onclick=()=>review(false)
  function draw(){
    const b=base(),spec=schema(cards.get(b?.file)?.item)
    const info=$('draftInfo')
    info.textContent=b&&!build?'Основа · '+b.name+'  /  Источников · '+sources.length:''
    if(previous&&!saved&&!savedId){
      const other=node(info,'div','','previous')
      node(other,'small','Сохранён другой состав · '+previous.sources.map(s=>s.name).join(', '))
      button(other,'Открыть прежний',()=>draft(action,project,previous.sources.map(s=>s.file),{data,index,cards,edit},previous.id))
      button(other,'Обновить источники',()=>{
        for(const s of sources){
          const old=previous.sources.find(x=>x.file===s.file)
          if(old)Object.assign(s,old)
          else s.role='detail'
        }
        if(!base()&&sources.length)sources[0].role='base'
        prompt.value=previous.prompt
        product.value=previous.destination
        locks=base()?.file===previous.sources.find(x=>x.role==='base')?.file?previous.locks:defaults()
        freedom=previous.freedom
        previous=null
        draw()
      })
    }
    root.replaceChildren()
    const stale=$('stale')
    stale.replaceChildren()
    for(const s of sources){
      const c=cards.get(s.file),kit=schema(c?.item)
      const block=node(root,'section')
      const row=node(block,'div','','row')
      node(row,'b',(build?(sources.indexOf(s)+1)+'. ':'')+s.name+' · '+(s.width||'?')+' px')
      const step=approved(s.file)
      if(step){
        node(block,'small','При отметке · '+stateLabel(step.atApproval),'demoText')
        if(step.transition.message)node(block,'div',step.transition.message,step.transition.status==='linked'?'':'warning')
      }
      if(merge){
        const role=select(row,'Роль · '+s.name,roles,s.role,value=>{
          if(value==='base')b.role=s.role
          else if(s===b)sources.find(x=>x!==s).role='base'
          s.role=value
          if(b!==base()){
            locks=defaults()
            for(const x of sources)x.target=''
          }
          draw()
          root.querySelectorAll('.role')[sources.indexOf(s)].focus()
        })
        role.className='role'
      }
      const setState=value=>{s.state=value;s.manual=true;update()}
      const label=build?'Состояние для проверки':'Что сейчас на экране?'
      let state
      if(build&&s.state?.includes('\n')){
        state=node(node(block,'label',label),'textarea')
        state.value=s.state
        state.oninput=()=>setState(state.value)
      }else state=field(block,label,s.state,setState,'Не указано')
      if(kit?.states&&state.tagName==='INPUT'){
        const choices=node(block,'datalist')
        choices.id='states'+sources.indexOf(s)
        for(const value of kit.states)choices.append(new Option(value,value))
        state.setAttribute('list',choices.id)
      }
      const width=c?.frame.clientWidth||(build?s.width:c?.width)
      if(c?.code&&(width!==s.width||c.hash!==s.hash||c.state&&c.state!==s.state)){
        const warning=node(stale,'div')
        node(warning,'span',s.name+' · сейчас '+width+' px · '+(c.state||'состояние неизвестно')+'. ',build?'demoText':'')
        warning.append('Черновик сохранён как был. ')
        button(warning,'Сверить и обновить',()=>{s.width=width;s.hash=c.hash;s.state=c.state||s.state;s.manual=false;draw()})
      }
      for(const note of data.notes[s.file]||[]){
        if(note.deleted||note.done)continue
        const mismatch=note.width!==s.width||note.state!==s.state||note.hash&&note.hash!==s.hash
        tick(block,'№'+note.id+' '+note.kind+' · '+note.text+(mismatch?' · сверить вид, '+note.width+' px':''),s.included.includes(note.id),on=>{
          s.included=toggle(s.included,note.id,on);update()
        })
      }
    }
    constraints.replaceChildren()
    if(merge||action==='edit'){
      node(constraints,'h3','1  ·  Сохранить')
      if(!spec)node(constraints,'small','Укажите границы в описании или выберите пометки основы.')
      const pins=node(constraints,'div','','chips')
      for(const [k,name] of Object.entries(names(spec?.parts)))tick(pins,name,locks.includes(k),on=>{locks=toggle(locks,k,on);update()})
      if(merge){
        node(constraints,'h3','2  ·  Взять')
        for(const s of sources.filter(x=>x.role==='detail')){
          const from=schema(cards.get(s.file)?.item)
          const line=node(constraints,'div','','transfer')
          node(line,'b',s.name)
          if(from)select(line,'Часть · '+s.name,names(from.parts),s.part,v=>{s.part=v;update()})
          if(spec){
            s.target||=spec.parts[s.part]?s.part:spec.focus
            line.append(' → ')
            select(line,'Заменить в основе · '+s.name,names(spec.parts),s.target,v=>{s.target=v;update()})
          }
          const chips=node(line,'div','','chips')
          for(const [k,name] of Object.entries(groups))tick(chips,name,s.groups.includes(k),on=>{s.groups=toggle(s.groups,k,on);update()})
        }
      }
      field(constraints,'Можно менять в этом эксперименте',freedom,t=>{freedom=t;update()},'Например, кегль и расстояния внутри списка')
    }
    if(b){
      node(constraints,'h3',(merge?'3  ·  ':'')+'Проверить')
      node(constraints,'small','Правила продукта · '+(system(project).required.join(' ')||project.brief))
      if(build){
        if(handoff.status==='separate'&&sources.length>1)node(constraints,'p','Есть отдельные экраны. Переходы между ними не описаны.')
        node(constraints,'p','Сверьте папку проекта, компоненты и условия их применения перед разработкой.')
        for(const s of sources){
          const details=node(constraints,'details')
          node(details,'summary',s.name+' · файл и условия')
          node(details,'small',s.file)
          const step=approved(s.file)
          if(step&&step.hash===s.hash)showConditions(details,{project,data,index},step,false)
          else if(s.hash)node(details,'small','SHA-256 · '+s.hash)
        }
      }else showRules(constraints,memory(project,data,index,b.file).rules)
    }
    update()
  }
  product.oninput=prompt.oninput=update
  $('message').parentElement.open=false
  draw()
  if(!dialog.open)dialog.showModal()
  ;(request?$('task'):build?product:prompt).focus({preventScroll:true})
  if(brief)$('draftBody').scrollTop=0
  else dialog.scrollTop=0
  const verifyAll=async()=>{
    try{
      if(build)await verifyHandoff(cards,handoff.items)
      else for(const s of sources)if(cards.get(s.file)?.code)await verify(cards.get(s.file))
      checked=true
    }catch(error){failure=error.message}
    if($('draft').open&&prompt.oninput===update)update()
  }
  if(!brief)verifyAll()
  $('copy').onclick=async()=>{
    await verifyAll()
    if(prompt.oninput===update&&$('draft').open&&!$('copy').disabled)await copyText()
  }
  annotate.onclick=()=>{
    const initialComment=message.textContent,type=channel(initialComment)
    if(type==='copy')return
    message.parentElement.open=true
    message.scrollIntoView({block:'nearest'})
    const annotation=document.oai?.annotation
    try {
      let result
      if(type==='element') {
        const metadata={guide,action}
        if(sources.length)Object.assign(metadata,{project:project.id,file:base().file})
        result=annotation.request(message,{initialComment,metadata})
      }else{
        const range=document.createRange()
        range.selectNodeContents(message)
        result=annotation.request(range,{initialComment:'Выполни выделенное задание целиком по указанным путям.'})
      }
      if(result?.accepted){
        delivery.textContent='Черновик подготовлен. Проверьте текст в браузере перед отправкой.'
        return
      }
    } catch(error) {console.warn(error)}
    delivery.textContent='Аннотация недоступна. Напишите в чате проекта. Черновик останется здесь.'
  }
}
async function copyText(){
  try{
    await navigator.clipboard.writeText(message.textContent)
    delivery.textContent='Скопировано. Вставьте текст в чат проекта.'
  } catch {
    message.parentElement.open=true
    message.focus()
    getSelection().selectAllChildren(message)
    delivery.textContent='Скопируйте выделенный текст вручную.'
  }
}
