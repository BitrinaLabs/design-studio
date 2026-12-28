import {properties,schema,kitOf,queueScenes} from './design.js'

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
  if(!kind&&renderer===3)return script(code,applyEditable,parts,values)
  return script(code,apply,parts,kind,values,values.times?.layout==='Билеты'?tickets:'')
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
  return script(code,observe,kitOf(item),kit,nonce,preview,kitOf(item)==='queue'?queueScenes:null)
}
function observe(kind,{parts,states,steps},nonce,preview,scenes){
  const find=s=>document.querySelector(s)
  const loaded=fn=>document.readyState==='complete'?fn():addEventListener('load',fn,{once:true})
  const emit=message=>parent.postMessage({nonce,...message},'*')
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
  const report=()=>{
    if(highlighted)bounds()
    let n=0
    if(kind==='queue'){
      const label=find('aside h2').textContent
      const running=['1041','1043'].filter(id=>buttons().some(b=>b.textContent.includes(id)&&b.textContent.includes('В печати')))
      n=scenes.findIndex(([id,jobs])=>label.includes(id)&&jobs.join()===running.join())
    }else if(kind==='calendar'||kind==='ticket'){
      const i=buttons().findIndex(el=>el.checked||el.getAttribute('aria-pressed')==='true')
      if(i>=0)n=(i?1:3)+(find('#summary').hidden?0:1)
    }else{
      const read=s=>[...document.querySelectorAll(s)].filter(n=>n.getClientRects().length)
      const labels=read('h1,h2,h3,[aria-pressed=true],output,footer p,.total,.big,.note strong,[role=status]')
        .map(n=>n.innerText.trim()).filter(Boolean)
      emit({summary:labels.join(' · ').slice(0,420)||null,scroll:Math.round(scrollY),trail,object})
      return
    }
    emit({state:n,object})
  }
  const trail=[]
  function watch(){
    let task
    function schedule(){cancelAnimationFrame(task);task=requestAnimationFrame(report)}
    const label=b=>(b.getAttribute('aria-label')||b.innerText).trim().slice(0,100)
    addEventListener('click',e=>{
      if(!e.isTrusted)return
      const b=e.target.closest('button,a,label')
      object=b?label(b):undefined
    },true)
    if(!kind){
      async function restore(){
        if(!preview?.trail?.length&&!preview?.scroll)return
        for(const name of preview?.trail||[]){
          const found=[...document.querySelectorAll('button:enabled')].filter(n=>n.getClientRects().length&&label(n)===name)
          if(found.length!==1)break
          found[0].click()
          trail.push(name)
          await new Promise(ok=>requestAnimationFrame(ok))
        }
        if(preview?.scroll)scrollTo(0,preview.scroll)
        schedule()
      }
      loaded(restore)
      addEventListener('click',e=>{
        const b=e.target.closest('button:enabled')
        if(e.isTrusted&&b&&label(b)&&trail.length<50)trail.push(label(b))
      },true)
      addEventListener('scroll',schedule,{passive:true})
      new MutationObserver(schedule).observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['hidden','aria-pressed']})
    }
    addEventListener('click',schedule)
    addEventListener('change',schedule)
    addEventListener('resize',schedule)
    schedule()
  }
  if(!preview)return watch()
  const {part,state,interactive}=preview
  if(preview.route){
    loaded(async()=>{
      const visible=(selector,text='')=>[...document.querySelectorAll(selector)].find(el=>el.getClientRects().length&&el.innerText.includes(text))
      const tick=()=>new Promise(resolve=>requestAnimationFrame(resolve))
      try{
        for(const step of preview.route){
          let el
          if(step.click)el=visible(step.click)
          else if(step.job){
            const row=visible('tr,article',step.job)
            if(!row){
              visible('button,label',step.job)?.click()
              await tick()
            }
            el=(row||visible('aside',step.job))?.querySelector('button')
            if(step.selectOnly){el?.scrollIntoView({block:'nearest'});continue}
          }else if(step.match)el=visible('button,label',step.match)
          if(!el||el.disabled||el.getAttribute('aria-disabled')==='true')throw Error(step.name)
          el.click()
          await tick()
          if(step.text||step.disabled){
            const flat=s=>s.replace(/\s/g,'').toLowerCase()
            const ok=()=> (!step.text||flat(visible(step.within||'body')?.innerText||'').includes(flat(step.text)))&&
              (!step.disabled||visible(step.disabled)?.matches(':disabled,[aria-disabled=true]'))
            const start=performance.now()
            while(!ok()){
              if(performance.now()-start>1800)throw Error(step.name)
              await tick()
            }
          }
        }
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
    const metrics={complex:!kind&&!!el.childElementCount}
    for(const key of parts[id].fields){
      let n=el
      if(id==='times'&&['ticket','calendar'].includes(kind)){
        if(key==='fontSize')n=find(kind==='calendar'?'.session b':'.ticket time')
        else if(['borderRadius','color','backgroundColor'].includes(key))n=find(kind==='calendar'?'.session':'.ticket')
      }
      const val=getComputedStyle(n)[key]
      metrics[key]=key==='text'?el.innerText:val
    }
    emit({part:id,metrics,visible:!!el.getClientRects().length})
  }
  const style=document.createElement('style')
  style.textContent=Object.values(parts).map(p=>p.selector).join(',')+'{cursor:crosshair!important} [data-ds-focus]{outline:2px solid #5544f2!important;outline-offset:-2px}'
  document.head.append(style)
  addEventListener('click',e=>{
    e.preventDefault()
    e.stopImmediatePropagation()
    for(let n=e.target;n;n=n.parentElement){
      const id=Object.keys(parts).find(k=>n.matches(parts[k].selector))
      if(id){select(id);break}
    }
  },true)
  loaded(()=>requestAnimationFrame(()=>select(part)))
}
