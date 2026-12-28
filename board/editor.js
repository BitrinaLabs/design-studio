import {$,node,button,field,pressed,tick} from './ui.js'
import {schema,kitOf,combine,properties,digest,groups} from './design.js'
import {instrument,render} from './render.js'
import {probe,compareChecks} from './audit.js'
import {sandbox,verify} from './frames.js'
import {instances} from './library.js'
import {readJSON,saveJSON,durable} from './storage.js'
import {validateHTML} from './manifest.js'

const dialog=$('inspector'),stage=$('stage'),layer=$('layer'),stateMenu=$('editState'),out=$('editChecks')
function rgb(value){
  if(!value||!CSS.supports('color',value))return
  const ctx=document.createElement('canvas').getContext('2d')
  ctx.fillStyle=value
  ctx.fillRect(0,0,1,1)
  const rgba=ctx.getImageData(0,0,1,1).data
  if(rgba[3]===255)return '#'+Array.from(rgba.slice(0,3),n=>n.toString(16).padStart(2,'0')).join('')
}

export function results(v,inspect){
  const root=$('report')
  root.replaceChildren()
  node(root,'b',v.name+' · '+v.idea)
  if(v.trace){
    node(root,'h3','Состав макета')
    for(const part of v.trace.parts)node(root,'p',part.layer+' · '+part.name)
    if(v.trace.blend?.length)node(root,'small','Собрано из '+new Set(v.trace.blend.map(part=>part.from)).size+' вариантов.')
  }
  if(v.tradeoff)node(root,'p',v.tradeoff)
  if(v.locks?.length)node(root,'p','Закреплено · '+v.locks.map(k=>schema(v)?.parts[k]?.name||k).join(', '))
  for(const check of v.checks||[]){
    node(root,'h3',check.width+' px · '+(check.issues.length?'Нарушения':check.coverage||'Измерены размеры'))
    for(const diff of [...check.issues,...check.diffs])button(root,diff.text,()=>{
      $('results').close()
      inspect(v,diff)
    },check.issues.includes(diff)?'bad':'diff')
    for(const [id,m] of Object.entries(check.metrics)){
      if(!v.locks?.includes(id))continue
      node(root,'small',schema(v).parts[id].name+' · x '+m[0]+' · y '+m[1]+' · '+m[2]+' × '+m[3]+' · '+m[4]+' px')
    }
  }
  if(!v.checks?.length)node(root,'p','Автоматические проверки не проводились.')
  else if(!v.checks.every(r=>r.coverage))node(root,'p','Архивный отчёт. Покрытие действий не указано.')
  else if(!v.checks.some(r=>r.issues.length)&&['ticket','calendar'].includes(v.kit))
    node(root,'p','18:40 · 590 ₽ → сводка → 16:20 · 450 ₽. 21:10 заблокирован.')
  node(root,'small','Визуальная оценка и смысл текста требуют отдельной проверки.')
  if(v.request)node(root,'p','Ожидает работы Codex · '+v.request)
  $('results').showModal()
}
export function openEditor({project,index,data,prefs,cards,file,proposal={},save}){
  const c=cards.get(file),v=c.item,kit=kitOf(v),spec=schema(v)
  const root=cards.get(v.root||file)
  const fromMerge=!!proposal.patch
  let editorKey='studio:edit:'+project.id+':'+file+(fromMerge?':'+proposal.sources.map(s=>s.file).join('|'):'')
  let draft=readJSON(editorKey,null)
  const initial=v.values||{}
  const signature=JSON.stringify([proposal.patch,proposal.locks,proposal.sources?.map(s=>s.hash)])
  if(draft&&(draft.hash!==c.hash||draft.signature!==signature)){
    editorKey+=':'+c.hash+':'+signature
    draft=readJSON(editorKey,null)
  }
  const previous=draft?.hash===c.hash&&draft.signature===signature?draft:null
  let values=previous?.values||combine(initial,proposal.patch||{})
  let width=previous?.width||proposal.width||c.width
  let part=proposal.part||previous?.part||spec.focus
  let state=Math.max(0,spec.states.indexOf(previous?.state||proposal.state||c.state))
  let locks=[...(previous?.locks||proposal.locks||v.locks||[])]
  let undo=[],redo=[],original=false,interactive=false,nonce,frame,editing,checking=false
  const conflict=()=>JSON.stringify(readJSON(editorKey,null))!==JSON.stringify(draft)
  const refresh=()=>{
    if(!proposal.part&&!conflict()){
      draft={hash:c.hash,signature,values,width,part,state:spec.states[state],locks,name:$('versionName').value}
      saveJSON(editorKey,draft)
    }
    $('editUndo').disabled=!undo.length
    $('editRedo').disabled=!redo.length
    $('clearLayer').disabled=locks.includes(part)||JSON.stringify(values[part])===JSON.stringify(initial[part])
    $('saveVersion').disabled=original||JSON.stringify(initial)===JSON.stringify(values)||checking||conflict()
    if(conflict())out.textContent='Черновик изменён в другой вкладке. Откройте его заново.'
    pressed($('original'),original)
    pressed($('testMode'),interactive)
    $('testMode').textContent=interactive?'К правкам':'Проверить'
    $('editWidth').textContent=width+' px'+(v.narrow?' ⇄':'')
    $('editWidth').disabled=!v.narrow
    stateMenu.value=state
    layer.value=part
  }
  const resize=()=>{
    const z=Math.min((stage.clientWidth-24)/width,(stage.clientHeight-24)/v.h,1)
    if(frame)frame.style.transform='translate(-50%,-50%) scale('+Math.max(.05,z)+')'
  }
  const code=()=>render(root.code,v,values)
  function paint(keep=false){
    refresh()
    if(!conflict())out.textContent=''
    if(!root?.code){out.textContent='Исходник не найден. Проверьте проект.';return}
    nonce=crypto.randomUUID()
    if(!frame){
      frame=node(stage,'iframe')
      frame.setAttribute('sandbox','allow-scripts')
      frame.title='Макет · '+v.name
    }
    frame.width=width
    frame.height=v.h
    frame.srcdoc=sandbox(instrument(original?c.code:code(),v,nonce,{part,state,interactive:interactive||original}))
    $('properties').inert=original
    stage.classList.toggle('original',original)
    if(!keep)editing=null
    resize()
    if(!keep)fields({})
  }
  function change(patch,continuous=false){
    if(locks.includes(part)){
      out.textContent='Часть закреплена. Снимите закрепление для изменения.'
      return
    }
    if(!continuous||editing!==document.activeElement)undo.push(values)
    editing=continuous?document.activeElement:null
    redo=[]
    values=combine(values,{[part]:patch})
    paint(continuous)
    if(continuous)library()
  }
  const library=()=>instances({root:$('reuse'),project,index,data,prefs,file,part,patch:values[part]||{},apply:change})
  function fields(metrics){
    const body=$('fields')
    body.replaceChildren()
    const locked=locks.includes(part)
    tick(body,'Сохранить целиком',locked,on=>{
      locks=on?[...locks,part]:locks.filter(k=>k!==part)
      paint()
    })
    const group=node(body,'fieldset')
    group.disabled=locked
    for(const k of spec.parts[part].fields){
      const [name,kind,max]=properties[k]
      const raw=values[part]?.[k],observed=metrics[k]
      if(Array.isArray(kind)){
        const label=node(group,'label',name)
        const input=node(label,'select')
        input.setAttribute('aria-label',name)
        for(const v of kind)input.add(new Option(v,v))
        if(observed&&!kind.includes(observed))input.add(new Option(observed,observed))
        input.value=raw??observed??kind[0]
        input.onchange=()=>change({[k]:input.value})
      }else if(k==='text'){
        const label=node(group,'label',name,'span')
        const input=node(label,'textarea')
        input.rows=2
        if(metrics.complex){input.disabled=true;node(label,'small','Вложенное содержимое. Текст может изменить Codex.')}
        input.value=raw??observed??spec.parts[part].example
        input.oninput=()=>change({text:input.value},true)
        input.onblur=()=>editing=null
      }else{
        const input=field(group,k==='color'?'Цвет текста':name,'',()=>{})
        input.setAttribute('aria-label',k==='color'?'Цвет текста':name)
        if(kind==='color'){
          const color=rgb(observed)
          if(color||raw){
            input.type='color'
            input.value=raw??color
            input.title=observed||input.value
          }else{
            input.placeholder=observed==='rgba(0, 0, 0, 0)'?'Прозрачно':observed||'—'
            input.title=(observed||'')+' · задайте #RRGGBB'
            input.pattern='#[a-fA-F0-9]{6}'
          }
        }else{
          input.type='number'
          input.min=kit==='queue'&&k==='fontSize'?14:kind
          input.max=kit==='queue'&&k==='borderRadius'?8:max
          input.step='any'
          const n=/^-?[\d.]+px$/.test(observed)?parseFloat(observed):NaN
          input.value=raw??(n>=+input.min&&n<=+input.max?+n.toFixed(2):'')
          input.placeholder=observed||'Авто'
          if(observed&&input.value==='')node(input.parentNode,'small',observed+' · одно число заменит все значения')
        }
        input.oninput=()=>{
          if(!input.value||!input.validity.valid){out.textContent=kind==='color'?'Введите #RRGGBB':'Допустимо от '+input.min+' до '+input.max+' px';$('saveVersion').disabled=true;return}
          change({[k]:kind==='color'?input.value:+input.value},true)
        }
        input.onblur=()=>editing=null
      }
    }
    library()
  }
  function receive(e){
    if(e.source!==frame?.contentWindow||e.data?.nonce!==nonce||original)return
    if(interactive){
      if(Number.isInteger(e.data.state)&&spec.states[e.data.state]){
        state=e.data.state
        refresh()
      }
      return
    }
    const id=e.data.part
    if(!Object.hasOwn(spec.parts,id))return
    if(part!==id){
      part=id
      editing=null
      $('properties').scrollTop=0
      refresh()
    }
    if(!conflict())out.textContent=''
    if(!editing&& !$('fields').contains(document.activeElement))fields(e.data.metrics||{})
    if(!e.data.visible){out.textContent='Не видно в этом состоянии. Выберите другой шаг.';$('fields').querySelector('fieldset').disabled=true}
  }
  function restore(from,to){
    if(!from.length)return
    to.push(values)
    values=from.pop()
    original=interactive=false
    paint()
  }
  $('editUndo').onclick=()=>restore(undo,redo)
  $('editRedo').onclick=()=>restore(redo,undo)
  dialog.onkeydown=e=>{
    if((e.metaKey||e.ctrlKey)&&e.code==='KeyZ'&&!e.target.closest('input,textarea')){
      e.preventDefault()
      $(e.shiftKey?'editRedo':'editUndo').click()
    }
  }
  $('clearLayer').onclick=()=>{
    undo.push(values)
    redo=[]
    values={...values}
    if(initial[part])values[part]=initial[part]
    else delete values[part]
    paint()
  }
  $('editName').textContent=v.name
  const pending=[proposal.prompt,proposal.freedom,...(proposal.notes||[]).map(n=>n.text)].filter(Boolean).join(' ')
  $('pending').textContent=fromMerge?'Изменятся только свойства из предпросмотра. '+
    Object.entries(proposal.patch).map(([id,patch])=>spec.parts[id].name+' · '+
      Object.entries(patch).map(([key,val])=>properties[key][0]+' «'+val+'»').join(', ')).join(' / ')+
    (pending?'. Ожидает работы Codex · '+pending:''):''
  $('original').onclick=()=>{original=!original;interactive=false;paint()}
  $('testMode').onclick=()=>{interactive=!interactive;original=false;paint()}
  $('fullEdit').onclick=()=>{dialog.classList.toggle('expanded');resize()}
  $('editWidth').onclick=()=>{width=width===v.w?v.narrow:v.w;paint()}
  stateMenu.replaceChildren(...spec.states.map((t,i)=>new Option(t,i)))
  stateMenu.onchange=()=>{state=+stateMenu.value;paint()}
  layer.replaceChildren(...Object.entries(spec.parts).map(([k,p])=>new Option(p.name,k)))
  layer.onchange=()=>{
    part=layer.value
    if(kit==='calendar'||kit==='ticket'){
      if(part==='summary')state=state===3?4:2
      if(part==='times'&&state>0&&state%2===0)state--
    }
    interactive=false
    paint()
  }
  const baseName=fromMerge?'Маяк и билеты':v.name
  const names=new Set([...index.items.values()].map(item=>item.name))
  let name=baseName
  for(let n=2;names.has(name);n++)name=baseName+' · '+n
  $('versionName').value=previous?.name||name
  $('versionName').oninput=refresh
  $('saveVersion').onclick=async()=>{
    checking=true
    refresh()
    dialog.classList.remove('expanded')
    $('editSpace').inert=true
    dialog.querySelector('.editHead').inert=true
    out.textContent='Проверяю исходники, границы и действия…'
    out.scrollIntoView({block:'nearest'})
    try{
      const sources=(proposal.sources||[{file,role:'base'}]).map(s=>({
        file:s.file,role:s.role,hash:cards.get(s.file).hash,...(s.groups&&s.role==='detail'?{note:s.part+' → '+s.target+' · '+s.groups.map(k=>groups[k]).join(', ')}:{})
      }))
      const verifyAll=async()=>{
        for(const s of sources)await verify(cards.get(s.file))
        if(root!==c)await verify(root)
        if(conflict()||prefs.conflict())throw Error('Сначала сверьте данные в другой вкладке.')
        if(v.rootHash&&v.rootHash!==root.hash)throw Error('Изменился исходник этой ветки.')
      }
      await verifyAll()
      const html=code()
      validateHTML(html,file)
      const checks=[]
      for(const size of [v.narrow,v.w].filter(Boolean)){
        const [before,after]=await Promise.all([c.code,html].map((src,i)=>probe(src,i?{...v,values}:v,project.example,sandbox,size)))
        checks.push(compareChecks(size,spec.parts,locks,before,after))
      }
      const issues=checks.flatMap(r=>r.issues)
      if(issues.length){
        out.replaceChildren()
        node(out,'b','Версия не создана')
        for(const issue of issues)button(out,issue.width+' px · '+issue.text,()=>{
          width=issue.width
          if(issue.id)part=issue.id
          state=Math.max(0,spec.states.findIndex(x=>issue.state?.includes('Сводка')?x.startsWith('Сводка')&&issue.state.includes(x.slice(-5)):x.includes(issue.state)))
          paint()
        },'bad')
        return
      }
      const name=$('versionName').value.trim()
      if(!name)throw Error('Введите название версии.')
      const fileId=project.id+'/edit-'+crypto.randomUUID()+'.html'
      const recipe={renderer:3,root:root.file,rootHash:root.hash,kit,editable:v.editable,values,hash:await digest(html),file:fileId}
      if(root.item.recipe?.renderer===4)recipe.rootRecipe=root.item.recipe
      const edited=Object.keys(spec.parts).filter(k=>JSON.stringify(initial[k])!==JSON.stringify(values[k]))
      const idea=edited.map(k=>spec.parts[k].name+' · '+Object.entries(values[k]||{}).map(([prop,val])=>properties[prop][0]+' '+val).join(', ')).join(' / ')
      await verifyAll()
      if(!dialog.open)return
      const version={...recipe,recipe,name,idea,parent:file,local:true,html,checks,locks,sources,route:v.route,trace:v.trace,
        request:pending,width:v.w,narrow:v.narrow,height:v.h,
        tradeoff:values.times?.layout==='Билеты'?'Цены на одной линии. Для сохранения даты кегль времени уменьшен.':''}
      const stored=await prefs.add(version)
      if(stored&&!proposal.part&&!conflict())saveJSON(editorKey,null)
      dialog.close()
      $('draft').close()
      $('system').close()
      save(version)
      if(stored&&durable(prefs.key))node($('report'),'p','Сохранено в этом браузере. Содержимое сверено.')
      else button($('report'),'Только в памяти · скачать проект',()=>$('export').click(),'bad')
    }catch(error){out.textContent=error.message}
    finally{
      checking=false
      dialog.querySelector('.editHead').inert=false
      $('editSpace').inert=false
      if(dialog.open)refresh()
    }
  }
  dialog.oncancel=e=>{if(checking)e.preventDefault()}
  const observer=new ResizeObserver(resize)
  observer.observe(stage)
  window.addEventListener('message',receive)
  dialog.onclose=()=>{
    observer.disconnect()
    window.removeEventListener('message',receive)
    stage.replaceChildren()
  }
  dialog.classList.remove('expanded')
  dialog.showModal()
  $('properties').scrollTop=0
  paint()
}
