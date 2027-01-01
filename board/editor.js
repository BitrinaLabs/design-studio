import {$,node,button,field,pressed,tick} from './ui.js'
import {schema,kitOf,combine,properties,digest,groups} from './design.js'
import {instrument,render} from './render.js'
import {probe,compareChecks} from './audit.js'
import {sandbox,verify} from './frames.js'
import {instances} from './library.js'
import {readJSON,saveJSON,durable} from './storage.js'
import {validateHTML} from './manifest.js'

const dialog=$('inspector'),layer=$('layer'),stateMenu=$('editState'),out=$('editChecks')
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
export function draftHTML(c,project,cards){
  const key='studio:edit:'+project.id+':'+c.file
  const draft=readJSON(key,null)
  const root=cards.get(c.item.root||c.file)
  if(!root?.code||!draft||draft.hash!==c.hash||draft.signature!==JSON.stringify([null,null,null])||
    JSON.stringify(draft.values)===JSON.stringify(c.item.values||{}))return
  return render(root.code,c.item,draft.values)
}
export function openEditor({project,index,data,prefs,cards,file,proposal={},point,save,saveDecision,resize,reveal,describe,dismiss,ensure}){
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
  let undo=[],redo=[],original=false,nonce,frame,editing,checking=false,closed=false
  let testing=false,rect,metrics,inline,wantText=point?.double,drag,pointAt=point
  const stage=c.surface,priorWidth=c.width
  const conflict=()=>JSON.stringify(readJSON(editorKey,null))!==JSON.stringify(draft)
  const dirty=()=>JSON.stringify(initial)!==JSON.stringify(values)
  const locked=()=>locks.includes(part)
  const refresh=()=>{
    if(closed)return
    if(!proposal.part&&!conflict()&&!checking){
      draft={hash:c.hash,signature,values,width,part,state:spec.states[state],locks,name:$('versionName').value}
      saveJSON(editorKey,draft)
    }
    $('saved').textContent=conflict()?'Конфликт':proposal.part?'Просмотр':durable(editorKey)?'Сохранено локально':'Только в памяти'
    $('editUndo').disabled=!undo.length
    $('editRedo').disabled=!redo.length
    $('clearLayer').disabled=locked()||JSON.stringify(values[part])===JSON.stringify(initial[part])
    $('saveVersion').disabled=original||!proposal.copy&&!dirty()||checking||conflict()
    if(conflict())out.textContent='Черновик изменён в другой вкладке. Откройте его заново.'
    pressed($('original'),original)
    $('editWidth').textContent=width+' px'+(v.narrow?' ⇄':'')
    $('editWidth').disabled=!v.narrow
    stateMenu.value=state
    layer.value=part
    for(const b of $('layers').children)pressed(b,b.dataset.layer===part)
    describe()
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
      frame.inert=true
      c.frame.hidden=true
    }
    frame.width=width
    c.width=width
    frame.height=v.h
    frame.inert=!testing
    frame.srcdoc=sandbox(instrument(original?c.code:code(),v,nonce,{part,state,point:pointAt,interactive:original||testing}))
    pointAt=null
    $('properties').inert=original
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
  const library=()=>instances({root:$('reuse'),project,index,data,prefs,file,part,patch:values[part]||{},apply:change,saveDecision})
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
  function position(){
    if(!inline||!rect)return
    const z=c.el.getBoundingClientRect().width/width
    inline.style.cssText='left:'+rect.x*z+'px;top:'+rect.y*z+'px;width:'+rect.w*z+'px;height:'+rect.h*z+'px;font-size:'+Math.max(14,(parseFloat(metrics.fontSize)||16)*z*.85)+'px'
  }
  function text(){
    if(original||locked()||!spec.parts[part].fields.includes('text')||metrics?.complex)return
    if(!rect){wantText=true;return}
    if(inline)return
    const input=inline=node(c.el,'textarea','','inlineText')
    input.setAttribute('aria-label','Изменить текст · '+spec.parts[part].name)
    input.value=values[part]?.text??metrics.text
    position()
    input.focus({preventScroll:true})
    input.select()
    input.onkeydown=e=>{
      if(e.key==='Escape'||e.key==='Enter'&&!e.shiftKey&&!e.isComposing){
        e.stopPropagation()
        e.preventDefault()
        input.blur()
        c.name.focus({preventScroll:true})
      }
    }
    input.oninput=()=>{
      change({text:input.value},true)
      const control=$('fields').querySelector('textarea')
      if(control)control.value=input.value
    }
    input.onblur=()=>{inline=null;input.remove();editing=null}
  }
  function receive(e){
    if(closed||e.source!==frame?.contentWindow||e.data?.nonce!==nonce||original)return
    if(testing){
      if(e.data.escape===true&&document.activeElement===frame)dismiss()
      return
    }
    if(e.data.miss){dismiss();return}
    const id=e.data.part
    if(!Object.hasOwn(spec.parts,id))return
    rect=e.data.rect
    metrics=e.data.metrics||{}
    if(part!==id){
      part=id
      editing=null
      $('editSpace').scrollTop=0
      refresh()
    }
    if(!conflict())out.textContent=''
    if(!editing&&!$('fields').contains(document.activeElement))fields(metrics)
    if(!e.data.visible){
      out.textContent='Не видно в этом состоянии. Выберите другой шаг.'
      $('fields').querySelector('fieldset').disabled=true
    }else if(rect){
      reveal(rect)
      if(wantText)text()
    }
    wantText=false
  }
  function drop(cancel){
    c.el.querySelector('.movingLayer')?.remove()
    if(!drag||cancel){drag=null;return}
    const {dx,dy}=drag
    drag=null
    const p=spec.parts[part]
    if(p.move==='free'){
      const left=values[part]?.left??parseFloat(metrics.left)
      const top=values[part]?.top??parseFloat(metrics.top)
      if(Number.isFinite(left)&&Number.isFinite(top))change({left:Math.round(left+dx),top:Math.round(top+dy)})
    }else{
      const siblings=Object.keys(spec.parts).filter(k=>spec.parts[k].parent===p.parent&&spec.parts[k].move==='row')
        .sort((a,b)=>(values[a]?.order||0)-(values[b]?.order||0))
      if(siblings.some(k=>locks.includes(k))){out.textContent='В ряду есть закреплённые слои.';return}
      const i=siblings.indexOf(part)
      const next=Math.max(0,Math.min(siblings.length-1,i+Math.round(dx/rect.w)))
      if(i===next)return
      siblings.splice(i,1)
      siblings.splice(next,0,part)
      undo.push(values)
      redo=[]
      values=combine(values,Object.fromEntries(siblings.map((id,order)=>[id,{order}])))
      paint()
    }
  }
  function restore(from,to){
    if(!from.length)return
    to.push(values)
    values=from.pop()
    original=false
    paint()
  }
  $('editUndo').onclick=()=>restore(undo,redo)
  $('editRedo').onclick=()=>restore(redo,undo)
  dialog.onkeydown=e=>{
    if((e.metaKey||e.ctrlKey)&&e.code==='KeyZ'&&!e.target.closest('input,textarea')){
      e.preventDefault()
      e.stopPropagation()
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
  $('editName').textContent='№'+v.number+' · '+v.name
  const pending=[proposal.prompt,proposal.freedom,...(proposal.notes||[]).map(n=>n.text)].filter(Boolean).join(' ')
  $('pending').textContent=fromMerge?'Изменятся только свойства из предпросмотра. '+
    Object.entries(proposal.patch).map(([id,patch])=>spec.parts[id].name+' · '+
      Object.entries(patch).map(([key,val])=>properties[key][0]+' «'+val+'»').join(', ')).join(' / ')+
    (pending?'. Ожидает работы Codex · '+pending:''):''
  $('original').onclick=()=>{original=!original;paint()}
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
    paint()
  }
  const baseName=proposal.copy?v.name+' · копия':fromMerge?'Маяк и билеты':v.name
  const names=new Set([...index.items.values()].map(item=>item.name))
  let name=baseName
  for(let n=2;names.has(name);n++)name=baseName+' · '+n
  $('versionName').value=previous?.name||name
  $('versionName').oninput=refresh
  $('saveVersion').onclick=async()=>{
    checking=true
    $('workspace').inert=true
    $('more').disabled=true
    refresh()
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
      if(!await ensure()||closed)return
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
      if(closed)return
      const version={...recipe,recipe,name,interactive:v.interactive,idea:idea||'Копия · '+v.name,parent:file,local:true,html,checks,locks,sources,route:v.route,trace:v.trace,
        request:pending,width:v.w,narrow:v.narrow,height:v.h,
        tradeoff:values.times?.layout==='Билеты'?'Цены на одной линии. Для сохранения даты кегль времени уменьшен.':''}
      const stored=await prefs.add(version)
      if(stored&&!proposal.part&&!conflict())saveJSON(editorKey,null)
      $('draft').close()
      $('system').close()
      save(version)
      if(stored&&durable(prefs.key))node($('report'),'p','Сохранено в этом браузере. Содержимое сверено.')
      else button($('report'),'Только в памяти · скачать проект',()=>$('export').click(),'bad')
    }catch(error){out.textContent=error.message}
    finally{
      checking=false
      $('workspace').inert=false
      $('more').disabled=false
      dialog.querySelector('.editHead').inert=false
      $('editSpace').inert=false
      if(!closed)refresh()
    }
  }
  dialog.hidden=false
  $('editSpace').scrollTop=0
  $('closeEdit').onclick=()=>{
    if(!fromMerge)return dismiss()
    dismiss()
    $('draft').showModal()
  }
  $('saveVersion').textContent=proposal.copy?'Создать копию':'Создать версию'
  const tree=$('layers')
  tree.replaceChildren()
  function children(parent,level){
    for(const [id,p] of Object.entries(spec.parts)){
      if(p.parent!==parent)continue
      const b=button(tree,p.name,()=>{layer.value=id;layer.onchange()},'',p.fields.includes('text')?'edit':'stack')
      b.style.paddingLeft=8+level*14+'px'
      b.dataset.layer=id
      children(id,level+1)
    }
  }
  children(undefined,0)
  window.addEventListener('message',receive)
  paint()
  return {file,position,text,drop,conflict:refresh,
    get part(){return part},
    get testing(){return testing},
    get changed(){return dirty()},
    tryDraft(on){
      testing=on
      dialog.hidden=on
      paint()
    },
    contains(x,y){
      const bounds=c.el.getBoundingClientRect(),z=bounds.width/width
      const left=bounds.x+rect.x*z,top=bounds.y+rect.y*z
      return x>=left&&x<=left+rect.w*z&&y>=top&&y<=top+rect.h*z
    },
    get movable(){return !original&&!locked()&&!!rect&&!!spec.parts[part].move},
    drag(dx,dy){
      drag={dx,dy}
      const z=c.el.getBoundingClientRect().width/width
      const marker=c.el.querySelector('.movingLayer')||node(c.el,'div','','movingLayer')
      marker.style.cssText='left:'+(rect.x+dx)*z+'px;top:'+(rect.y+dy)*z+'px;width:'+rect.w*z+'px;height:'+rect.h*z+'px'
    },
    select(point){
      wantText=point.double
      frame.contentWindow.postMessage({nonce,point},'*')
    },
    close(){
      closed=true
      window.removeEventListener('message',receive)
      inline?.remove()
      dialog.hidden=true
      frame?.remove()
      c.width=priorWidth
      c.frame.hidden=false
      c.el.querySelector('.movingLayer')?.remove()
    }}
}
