import {properties,schema,kitOf,queueScenes} from './design.js'
import {waypointPlan} from './waypoints.js'

// Scoped to the time picker. Layout adapted from the local research trial.
const tickets=`#times:not([hidden]){
 display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:5px; height:240px; align-items:center;
}
#times .session{
 display:grid; grid-template-rows:24px 1fr 53px; gap:0;
 height:196px; padding:16px 0 8px; border:0; border-radius:8px;
 position:relative; text-align:center; justify-items:center; align-items:center;
 color:#132d50; background:#e2ebef; min-width:0;
 mask:radial-gradient(circle at 0 calc(100% - 61px), transparent 3.8px,#000 4.5px) left/51% 100% no-repeat,
      radial-gradient(circle at 100% calc(100% - 61px), transparent 3.8px,#000 4.5px) right/51% 100% no-repeat;
}
#times .session span{grid-row:2}
#times .session b{font-size:clamp(18px,5.25vw,21px);letter-spacing:-.7px;font-weight:650}
#times .session small{color:inherit;font-size:13px;font-weight:400;margin:4px 0}
#times .session strong{border-top:1px dashed #7e94a9;width:100%;margin:0;padding:16px 0 0;text-align:center;grid-row:3;align-self:stretch;font-size:16px}
#times .session::after{grid-row:1;width:17px;height:17px;border-color:#637b8d}
#times .session[aria-pressed=true]{background:#1243b1;color:white}
#times .session[aria-pressed=true]::after{border-color:white;background:white}
#times .session[aria-pressed=true]::before{right:calc(50% - 3px);top:22px;border-color:#1243b1;width:4px;height:8px}
#times .session[aria-pressed=true] strong{border-color:#b9d1ff}
#times .session:disabled{background:#ecece8;color:#555f69}
#times .session:disabled::after{content:"";border-color:transparent;background:none}
#times .session:disabled strong small{position:absolute;top:17px;font-size:12px;letter-spacing:-.35px;left:0;right:0;font-weight:510}
#times .session:disabled strong{text-decoration:line-through}
#times .session:focus-visible{outline:2px solid #1243b1;outline-offset:-3px}
#times .session[aria-pressed=true]:focus-visible{outline-color:white}`
export function script(code,fn,...args){
  const payload=JSON.stringify(args).replaceAll('<','\\u003c')
  const tag='<script>('+fn.toString()+')(...'+payload+')</script>'
  return code.replace(/(?:<\/html>\s*)?$/i,tail=>tag+tail)
}
export function render(code,v,values,renderer=3) {
  const {parts}=schema(v)
  const kind=kitOf(v)
  for(const [id,changes] of Object.entries(values)){
    for(const [key,value] of Object.entries(changes)){
      const [,min,max]=properties[key]||[]
      if(!parts[id]?.fields?.includes(key) || !(key==='text'?typeof value==='string':
        min==='color'?/^#[0-9a-f]{6}$/i.test(value):Array.isArray(min)?min.includes(value):
        Number.isFinite(value)&&value>=min&&value<=max))throw Error('Недопустимое свойство · '+id+' / '+key)
    }
  }
  if(!kind&&renderer===3){
    // Leave the renderer of existing recipes byte-for-byte unchanged.
    const extra={},plain={}
    for(const [id,patch] of Object.entries(values)){
      for(const [k,v] of Object.entries(patch)){
        if(k==='order'||k==='text'&&parts[id].emphasis)(extra[id]??={})[k]=v
        else (plain[id]??={})[k]=v
      }
    }
    if(!Object.keys(extra).length)return script(code,applyEditable,parts,values)
    return script(script(code,applyEditable,parts,plain),applyLayers,parts,extra)
  }
  return script(code,apply,parts,kind,values,values.times?.layout==='Билеты'?tickets:'')
}
function applyLayers(parts,values){
  const style=document.createElement('style')
  for(const [id,patch] of Object.entries(values)){
    const {selector}=parts[id]
    if(patch.order!=null)style.textContent+=selector+'{order:'+patch.order+'!important}'
    if(patch.text!=null){
      const el=document.querySelector(selector)
      if(!el||!el.matches('h1:has(>em:only-child)')||el.querySelector('em').childElementCount)continue
      const end=patch.text.lastIndexOf(' ')+1
      const em=el.querySelector('em')
      em.textContent=patch.text.slice(end)
      el.replaceChildren(patch.text.slice(0,end),em)
    }
  }
  document.head.append(style)
}
function applyEditable(parts,values){
  const style=document.createElement('style')
  const texts=[]
  for(const [id,patch] of Object.entries(values)){
    const selector=parts[id].selector
    const rules=[]
    for(const [k,v] of Object.entries(patch)){
      if(k==='text'){
        texts.push([selector,v])
        rules.push('white-space:pre-line')
      }else rules.push(k.replace(/[A-Z]/g,m=>'-'+m.toLowerCase())+':'+v+(typeof v==='number'?'px':'')+'!important')
    }
    style.textContent+=selector+'{'+rules.join(';')+'}'
  }
  document.head.append(style)
  if(!texts.length)return
  function update(){
    for(const [selector,text] of texts)for(const el of document.querySelectorAll(selector)){
      if(!el.childElementCount&&el.textContent!==text)el.textContent=text
    }
  }
  const start=()=>{
    update()
    new MutationObserver(update).observe(document.body,{subtree:true,childList:true,characterData:true})
  }
  start()
}
// Runs only within a standalone prototype, with no access to the board.
function apply(parts,kind,values,css){
  const all=s=>[...document.querySelectorAll(s)]
  const times=values.times||{}
  if(kind==='calendar'){
    if(times.theme==='Кинозал')css+='#times .session{color:#211e1a;background:#ede5d4;border-color:#827d73;border-radius:0}#times .session[aria-pressed=true]{color:white;background:#211e1a}#times .session small{color:inherit}#times .session:disabled{background:#efeadf;color:#635f59}'
    const style=document.createElement('style')
    style.textContent=css
    document.head.append(style)
    if(times.behavior==='Радиогруппа'){
      const box=document.querySelector('#times'),items=all('#times button:enabled')
      box.setAttribute('role','radiogroup')
      box.setAttribute('aria-label','Выбор сеанса')
      for(const [i,b] of items.entries()){
        b.setAttribute('role','radio')
        b.setAttribute('aria-checked','false')
        b.tabIndex=i?-1:0
        b.addEventListener('click',()=>items.forEach(el=>{
          el.setAttribute('aria-checked',String(el===b))
          el.tabIndex=el===b?0:-1
        }))
        b.onkeydown=e=>{
          if(!['ArrowLeft','ArrowUp','ArrowDown','ArrowRight'].includes(e.key))return
          e.preventDefault()
          const next=items[(i+(/Right|Down/.test(e.key)?1:-1)+items.length)%items.length]
          next.click()
          next.focus()
        }
      }
    }
  }
  for(const [id,patch] of Object.entries(values)){
    const selector=parts[id].selector
    for(const [key,value] of Object.entries(patch)){
      if(['layout','theme','behavior'].includes(key))continue
      let targets=all(selector)
      if(id==='times'&&['calendar','ticket'].includes(kind)){
        const row=kind==='calendar'?'.session':'.ticket'
        if(key==='fontSize')targets=all(selector+' '+row+' '+(kind==='calendar'?'b':'time'))
        else if(key==='gap' && kind==='calendar' && times.layout!=='Билеты'){
          for(const node of targets){node.style.display=node.hidden?'none':''}
          const style=document.createElement('style')
          style.textContent='#times:not([hidden]){display:grid;height:240px}#times .session{height:auto;min-height:0}'
          document.head.append(style)
        }else if(!['gap','padding'].includes(key))targets=all(selector+' '+row)
      }
      if(kind==='queue'&&id==='list'&&key==='fontSize')targets=all('.job b')
      for(const el of targets){
        if(key==='text'){
          el.textContent=value
          el.style.whiteSpace='pre-line'
        }else if(key==='columns'){
          if(value==='Срок справа'){
            el.style.gridTemplateColumns='1fr 108px 66px'
            el.firstElementChild.style.order='1'
          }
        }else if(key==='split'){
          if(value==='Слева'){
            el.style.gridTemplateColumns='1fr 1.56fr'
            el.querySelector('aside').style.order='-1'
          }
        }else{
          if(key==='height'&&kind==='calendar'&&id==='poster')el.style.flex='none'
          if(key==='backgroundColor'&&id==='action'){
            const style=document.createElement('style')
            style.textContent=selector+':enabled:not(.undo){background:'+value+'}'
            document.head.append(style)
          }else el.style[key]=value+(typeof value==='number'?'px':'')
        }
      }
    }
  }
}

// Isolated frames describe the visible demo, never input values or executable commands.
export function instrument(code,item,nonce,preview){
  const kit=schema(item)||{parts:{},states:[]}
  return script(code,observe,kitOf(item),kit,nonce,preview,kitOf(item)==='queue'?queueScenes:null,
    preview?.interactive?waypointPlan(item,preview.example):null)
}
function observe(kind,{parts,states,steps},nonce,preview,scenes,plan){
  const find=s=>document.querySelector(s)
  // In the embedded browser srcdoc can finish loading while its viewport
  // is still 0 × 0. No visible action can be resolved until layout exists.
  const laidOut=()=>innerWidth&&innerHeight&&document.documentElement.getClientRects().length
  function loaded(fn){
    if(document.readyState!=='complete')
      return addEventListener('load',()=>loaded(fn),{once:true})
    if(laidOut())return fn()
    const observer=new ResizeObserver(()=>{
      if(!laidOut())return
      observer.disconnect()
      fn()
    })
    observer.observe(document.documentElement)
  }
  const emit=message=>parent.postMessage({nonce,...message},'*')
  const all=s=>[...document.querySelectorAll(s)]
  const visible=(s,text='')=>all(s).filter(n=>n.getClientRects().length&&
    n.checkVisibility({opacityProperty:true,visibilityProperty:true})&&(!text||n.innerText.includes(text)))
  const one=(s,text)=>{const nodes=visible(s,text);if(nodes.length===1)return nodes[0]}
  const flat=s=>s.replace(/\s/g,'').toLowerCase()
  const disabled=n=>n.matches(':disabled')||n.control?.disabled||n.closest('[inert],[aria-disabled=true]')
  function matches(step){
    if(step.text){
      const area=one(step.within||'body')
      if(!area||!flat(area.innerText).includes(flat(step.text)))return false
    }
    if(step.disabled){
      const blocked=one(step.disabled)
      if(!(blocked?.control||blocked)?.matches(':disabled,[aria-disabled=true]'))return false
    }
    return !step.shows||step.shows.every(({within,text})=>{
      const area=one(within)
      const normalize=s=>s.trim().replace(/\s+/g,' ')
      return area&&normalize(area.innerText)===normalize(text)
    })
  }
  const tick=()=>new Promise(resolve=>requestAnimationFrame(resolve))
  async function act(step,live=false){
    let el
    if(step.click)el=live||step.goal?one(step.click):visible(step.click)[0]
    else if(step.job){
      const row=one('tr,article',step.job)
      if(!row){
        one('button,label',step.job)?.click()
        await tick()
      }
      el=(row||one('aside',step.job))?.querySelector('button')
      if(step.selectOnly){el?.scrollIntoView({block:'nearest'});return}
    }else if(step.match)el=one('button,label',step.match)
    if(!el||disabled(el)||live&&find('dialog[open]')&&!el.closest('dialog[open]')||
      step.goal&&step.click&&matches(step))throw Error(step.name)
    if(live&&!kind&&!privateInput&&el.matches('button')&&trail.length<50)trail.push(label(el))
    el.click()
    if(!live)await tick()
    const start=performance.now()
    while(!matches(step)){
      if(performance.now()-start>1800)throw Error(step.name)
      await new Promise(resolve=>setTimeout(resolve,25))
    }
  }
  let manual=!!(preview?.state||preview?.trail?.length),at=preview?.route?.length||(manual?-1:0)
  let revision=0,privateInput=false
  function hasShow(text,slot){
    const [time,hall,price]=plan.shows[slot]
    return text.includes(time)&&new RegExp('зал\\D{0,6}'+hall+'(?!\\d)','i').test(text)&&
      new RegExp('(?<!\\d)'+price+'\\s*₽').test(text)
  }
  const choiceText=n=>n.querySelector('input')?.getAttribute('aria-label')||n.innerText
  function filmState(){
    const unknown={goal:null}
    const summaries=visible('#summary,#review,section.summary,dialog[open]')
    const review=summaries[0]
    const selected=all('button[aria-pressed=true],label:has(input:checked)')
      .filter(n=>plan.shows.some(([time])=>n.innerText.includes(time)))
    const proceed=one('button','Продолжить')
    const text=flat(document.body.innerText)
    if(summaries.length>1||!text.includes('18мая')||!text.includes('северныйветер'))return unknown
    if(!selected.length){
      const sold=one('button,label','21:10')
      if(!review&&proceed?.disabled&&sold&&disabled(sold)&&plan.shows.every(([time],i)=>{
        const n=one('button,label',time)
        return n&&!disabled(n)&&hasShow(choiceText(n),i)
      }))return {goal:'sessions'}
      return unknown
    }
    if(selected.length!==1)return unknown
    const choice=selected[0]
    const slot=plan.shows.findIndex(([time])=>choice.innerText.includes(time))
    if(review&&!one('button','Изменить'))return unknown
    if(!review&&(!proceed||disabled(proceed)||!choice.getClientRects().length))return unknown
    const details=review?review.innerText:choiceText(choice)
    if(!hasShow(details,slot)||details.includes(plan.shows[1-slot][0]))return unknown
    return {goal:review?'review':'choice',slot}
  }
  function current(){
    if(plan.shows)return filmState()
    const step=plan.route[at-1]
    // A linked screen may already open on the result. Recognise it without
    // clicking through again only when a unique, exact set of facts is visible.
    const found=plan.route.filter(s=>s.goal&&matches(s))
    if(found.length===1&&(found[0]===step||found[0].shows?.length))return {goal:found[0].goal}
    return {goal:null}
  }
  // Only a declared prefix may run. Never start the example over a manual
  // choice, a field edit, an ambiguous state or a click outside the route.
  async function go(goal){
    const before=current()
    if(before.goal===goal)return true
    const end=plan.route.findIndex(s=>s.goal===goal)+1
    if(!end)return false
    const version=revision
    if(plan.shows){
      if(before.goal==='review'&&goal==='choice'){
        await act({match:'Изменить'},true)
        return version===revision&&current().slot===before.slot
      }
      if(!before.goal||before.goal==='sessions'&&manual)return false
      at=before.goal==='sessions'?0:1
    }
    if(at<0||at>=end||at&&!matches(plan.route[at-1]))return false
    while(at<end){
      const next=plan.route[at]
      await act(next,true)
      if(version!==revision)return false
      at++
      if(plan.shows){
        const now=current()
        if(now.goal!==next.goal||now.slot!==(before.slot??1))return false
      }
    }
    return true
  }
  // Only report bounds of a known editable part. The parent draws the overlay.
  let highlighted
  function bounds(){
    if(!highlighted)return
    const el=find(parts[highlighted].selector)
    if(!el?.getClientRects().length)return emit({bounds:null,highlighted})
    const {x,y,width,height}=el.getBoundingClientRect()
    emit({bounds:[x,y,width,height],highlighted})
  }
  if(preview?.review){
    addEventListener('message',e=>{
      if(e.source!==parent||e.data?.nonce!==nonce)return
      if(e.data.desk==='clear')highlighted=null
      if(e.data.desk!=='highlight'||!Object.hasOwn(parts,e.data.part))return
      highlighted=e.data.part
      const element=find(parts[highlighted].selector)
      const box=element?.getBoundingClientRect()
      if(box&&(box.top<4||box.bottom>innerHeight-4))element.scrollIntoView({block:'center',inline:'nearest'})
      bounds()
    })
    addEventListener('scroll',bounds,true)
    addEventListener('resize',bounds)
    emit({deskReady:true})
  }
  const buttons=()=>[...document.querySelectorAll(kind==='calendar'?'.session':kind==='queue'?'.job':'.ticket input')]
  const action=()=>find(kind==='calendar'?'.action':kind==='queue'?'#action':'#continue')
  let object
  const report=(reply={})=>{
    if(highlighted)bounds()
    // A display:none ancestor removes every box inside a frame. Keep the
    // last measured state until the prototype has a layout again.
    if(plan&&!reply.request&&!laidOut())return
    const result={...reply,changedByUser:revision>0}
    if(plan){
      let state
      try{state=current()}catch{state={goal:null}}
      result.waypoint={...state,manual}
    }
    let n=0
    if(kind==='queue'){
      const label=find('aside h2').textContent
      const running=['1041','1043'].filter(id=>buttons().some(b=>b.textContent.includes(id)&&b.textContent.includes('В печати')))
      n=scenes.findIndex(([id,jobs])=>label.includes(id)&&jobs.join()===running.join())
    }else if(kind==='calendar'||kind==='ticket'){
      // The kit restores selection and summary from its own controls. An edit
      // can invalidate the demo's named checkpoint without undoing that choice.
      const i=buttons().findIndex(el=>el.checked||el.getAttribute('aria-pressed')==='true')
      if(i>=0)n=(i?1:3)+(find('#summary').hidden?0:1)
    }else{
      const summary=privateInput?null:visible('h1,h2,h3,[aria-pressed=true],output,footer p,.total,.big,.note strong,[role=status]')
        .map(n=>n.innerText.trim()).filter(Boolean).join(' · ').slice(0,420)||null
      emit({...result,summary,scroll:Math.round(scrollY),trail,object})
      return
    }
    emit({...result,state:n,object})
  }
  const trail=[]
  const label=b=>(b.getAttribute('aria-label')||b.innerText).trim().slice(0,100)
  function watch(){
    let task,ready=false
    function schedule(){
      if(!ready)return
      cancelAnimationFrame(task)
      task=requestAnimationFrame(()=>report())
    }
    const toggles='input[type=radio],input[type=checkbox]'
    // At window bubble the prototype has handled the action. For native
    // toggles, change follows the label click, control click and input.
    function afterAction(e){
      if(!ready)return
      if(!e.isTrusted||e.type!=='change'&&(e.target.closest('label')?.control||e.target).matches(toggles))return schedule()
      cancelAnimationFrame(task)
      report()
    }
    if(preview?.interactive)addEventListener('keydown',e=>{
      if(e.isTrusted&&plan?.shows&&e.target.matches('[role=radio]')&&e.key.startsWith('Arrow'))manual=true
      if(e.key!=='Escape'||!e.isTrusted||e.repeat||e.defaultPrevented||e.isComposing||
        e.target.isContentEditable||e.target.closest('input:not([type=radio],[type=checkbox],[type=button]),textarea,select,[role=textbox],[role=combobox]')||
        find('dialog[open],:popover-open'))return
      setTimeout(()=>{if(!e.defaultPrevented)emit({escape:true})})
    },true)
    if(plan){
      let request,lastRequest
      addEventListener('message',async e=>{
        const data=e.data
        if(!ready||e.source!==parent||data?.nonce!==nonce||data.desk!=='reach'||typeof data.request!=='string'||typeof data.goal!=='string')return
        if(lastRequest===data.request)return
        if(request)return report({request:data.request,ok:false})
        request=lastRequest=data.request
        let ok=false
        try{ok=await go(data.goal)&&current().goal===data.goal}
        catch{if(!plan.shows)at=-1}
        report({request,ok})
        request=null
      })
    }
    addEventListener('input',e=>{
      if(!e.isTrusted||e.target.matches(toggles))return
      privateInput=manual=true
      object=undefined
      at=-1
      revision++
      schedule()
    },true)
    addEventListener('click',e=>{
      if(!e.isTrusted)return
      manual=true
      revision++
      if(plan&&!plan.shows){
        const next=plan.route[at]
        try{at=next&&one(next.click)?.contains(e.target)&&(!next.goal||!matches(next))?at+1:-1}
        catch{at=-1}
      }
      const b=e.target.closest('button,a,label')
      object=b&&!privateInput?label(b):undefined
    },true)
    // Let the prototype load and replay saved clicks before announcing an
    // empty trail or accepting a command. A real user action takes priority.
    async function start(){
      if(!kind&&(preview?.trail?.length||preview?.scroll)){
        for(const name of preview?.trail||[]){
          if(revision)break
          const found=[...document.querySelectorAll('button:enabled')].filter(n=>n.getClientRects().length&&label(n)===name)
          if(found.length!==1)break
          found[0].click()
          trail.push(name)
          await tick()
        }
        if(!revision&&preview?.scroll)scrollTo(0,preview.scroll)
      }
      ready=true
      if(plan)emit({waypointReady:true})
      schedule()
    }
    if(!kind){
      addEventListener('click',e=>{
        const b=e.target.closest('button:enabled')
        if(e.isTrusted&&!privateInput&&b&&label(b)&&trail.length<50)trail.push(label(b))
      },true)
      addEventListener('scroll',schedule,{passive:true})
    }
    if(!kind||plan)new MutationObserver(schedule).observe(document.body,{subtree:true,childList:true,characterData:true,
      attributes:true,attributeFilter:plan?undefined:['hidden','aria-pressed']})
    addEventListener('click',afterAction)
    addEventListener('change',afterAction)
    addEventListener('input',afterAction)
    addEventListener('resize',schedule)
    loaded(start)
  }
  if(!preview)return watch()
  const {part,state,interactive}=preview
  if(preview.route){
    loaded(async()=>{
      try{
        for(const step of preview.route)await act(step)
        watch()
      }catch{emit({failure:'Не удалось воспроизвести шаг'})}
    })
    return
  }
  if(state && steps){
    for(const selector of steps[state])find(selector)?.click()
  }else if(state && (kind==='ticket'||kind==='calendar')){
    buttons()[state<3?1:0].click()
    if(state%2===0)action().click()
  }else if(kind==='queue'&&state){
    const [order,jobs]=scenes[state]
    const pick=id=>buttons().find(b=>b.textContent.includes(id))?.click()
    for(const job of jobs){pick(job);action().click()}
    pick(order)
  }
  if(interactive)return watch()
  const select=id=>{
    document.querySelectorAll('[data-ds-focus]').forEach(el=>el.removeAttribute('data-ds-focus'))
    const selector=parts[id].selector,el=find(selector)
    if(!el){emit({part:id,visible:false});return}
    document.querySelectorAll(selector).forEach(n=>n.setAttribute('data-ds-focus',''))
    const metrics={complex:!kind&&!!el.childElementCount&&!parts[id].emphasis}
    const {x,y,width:w,height:h}=el.getBoundingClientRect()
    const rect={x,y,w,h}
    for(const key of parts[id].fields){
      let n=el
      if(id==='times'&&['ticket','calendar'].includes(kind)){
        if(key==='fontSize')n=find(kind==='calendar'?'.session b':'.ticket time')
        else if(['borderRadius','color','backgroundColor'].includes(key))n=find(kind==='calendar'?'.session':'.ticket')
      }
      const val=getComputedStyle(n)[key]
      metrics[key]=key==='text'?el.textContent:val
    }
    emit({part:id,metrics,rect,visible:!!el.getClientRects().length})
  }
  const style=document.createElement('style')
  style.textContent=Object.values(parts).map(p=>p.selector).join(',')+'{cursor:crosshair!important} [data-ds-focus]{outline:2px solid #5544f2!important;outline-offset:-2px}'
  document.head.append(style)
  function hit({x,y}){
    for(let n=document.elementFromPoint(x,y);n;n=n.parentElement){
      const id=Object.keys(parts).find(k=>n.matches(parts[k].selector))
      if(id)return id
    }
  }
  addEventListener('message',e=>{
    if(e.source!==parent||e.data?.nonce!==nonce||!e.data.point)return
    const id=hit(e.data.point)
    if(id)select(id)
    else emit({miss:true})
  })
  loaded(()=>requestAnimationFrame(()=>{
    const id=preview.point?hit(preview.point):part
    if(id)select(id)
    else emit({miss:true})
  }))
}
