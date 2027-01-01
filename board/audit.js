import {schema} from './design.js'
import {script} from './render.js'

// Independent expectations, also used by the publication gate.
export const cases={
  film:[['18:40','590','2'],['16:20','450','1'],['21:10','690','1']],
  print:['1041','1042','1043'],sloy:[]
}
export async function inspect({project,parts,tests,width,route,values,observe=false}){
  await document.fonts.ready
  if(document.readyState!=='complete')await new Promise(ok=>addEventListener('load',ok,{once:true}))
  const all=s=>[...document.querySelectorAll(s)]
  const visible=n=>!!n?.getClientRects().length&&n.checkVisibility({opacityProperty:true,visibilityProperty:true})
  const find=(s,text)=>all(s).find(n=>visible(n)&&n.innerText.includes(text))
  const errors=[],shots={},observations=[]
  const expect=(ok,what)=>{if(!ok)errors.push(what)}
  function reachable(n){
    if(!visible(n))return false
    const r=n.getBoundingClientRect()
    const target=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)
    return !!target&&n.contains(target)
  }
  const flat=t=>(t||'').replace(/\s/g,'').toLowerCase()
  const body=()=>flat(document.body.innerText)
  async function until(ok){
    const start=performance.now()
    do{
      await new Promise(done=>requestAnimationFrame(done))
      if(ok())return true
    }while(performance.now()-start<1800)
    return false
  }
  const fingerprint=el=>JSON.stringify([el,...el.querySelectorAll('*')].map(n=>{
    const s=getComputedStyle(n),r=n.getBoundingClientRect()
    return [n.tagName,visible(n),n.matches(':disabled'),n.getAttribute('aria-label'),n.getAttribute('aria-pressed'),
      s.opacity,s.visibility,s.pointerEvents,s.color,s.backgroundColor,s.borderRadius,s.border,s.padding,s.font,
      s.letterSpacing,s.filter,s.boxShadow,s.clipPath,s.textDecoration,s.transform,
      n.matches('button,a,input')&&reachable(n),Math.round(r.width),Math.round(r.height)]
  }))
  if(innerWidth!==width)throw Error('Ожидалось '+width+' px, получено '+innerWidth+' px. Проверьте масштаб эмуляции.')
  function snapshot(state){
    const shot=shots[state]={}
    if(observe){
      // Record what actually changed, independently of names, selectors and authors' descriptions.
      const points=all('h1,h2,h3,button,input,select,a,textarea,summary,[role=button],img,svg,canvas').filter(visible)
      const shape=points.map(el=>{
        const r=el.getBoundingClientRect()
        return [el.localName,...[r.x+scrollX,r.y+scrollY,r.width,r.height].map(n=>Math.round(n/12))]
      }).sort()
      const actions=points.filter(n=>n.matches('button,input,select,summary,a,textarea,[role=button]')).map(n=>[
        n.localName,n.matches(':disabled'),n.matches(':checked'),n.getAttribute('aria-pressed'),
        flat(n.innerText||n.placeholder)
      ])
      observations.push({shape,actions,text:document.body.innerText.split('\n').map(flat)})
    }
    expect(document.documentElement.scrollWidth<=innerWidth,'Горизонтальное переполнение · '+state)
    for(const [id,p] of Object.entries(parts||{})){
      const el=document.querySelector(p.selector)
      if(!visible(el))continue
      const r=el.getBoundingClientRect(),s=getComputedStyle(el)
      const m=shot[id]={x:r.x,y:r.y,w:r.width,h:r.height,size:parseFloat(s.fontSize),ink:s.color,fill:s.backgroundColor,
        family:s.fontFamily,weight:s.fontWeight,text:el.innerText}
      m.appearance=all(p.selector).map(fingerprint).join()
      if(p.parent)expect(el.parentElement?.closest(parts[p.parent].selector),p.name+' · проверьте родительский слой')
      if(p.move==='free')expect(['absolute','fixed'].includes(s.position),p.name+' · требуется свободное размещение')
      if(p.move==='row')expect(/flex|grid/.test(getComputedStyle(el.parentElement).display),p.name+' · требуется ряд')
      if(values?.[id]?.order!=null)expect(+s.order===values[id].order,p.name+' · порядок не применён')
      if(el.matches('button:enabled')&&r.bottom<=innerHeight)expect(reachable(el),p.name+' · действие перекрыто')
      if(values?.[id]&&!['film','print'].includes(project)){
        for(const [k,value] of Object.entries(values[id])){
          if(k==='text')expect(el.textContent===value,p.name+' · текст не применён')
          if(typeof value==='number'&&['borderRadius','fontSize','height'].includes(k))
            expect(Math.abs(parseFloat(s[k])-value)<.1,p.name+' · не применено '+k)
        }
      }
      if(id==='times')m.arrangement=[...el.querySelectorAll('button,label')].map(n=>{
        const bounds=n.getBoundingClientRect()
        return [bounds.x,bounds.y,bounds.width,bounds.height].map(Math.round)
      }).join('|')
      if(id==='poster')m.art=el.querySelector('svg')?.outerHTML||''
      if(id==='date')m.text=el.closest('.date')?.innerText||m.text
      expect(r.right<=innerWidth+1&&r.left>=-1&&(!tests||r.bottom<=innerHeight+1&&r.top>=-1),p.name+' выходит за экран · '+state)
      if(s.overflowX!=='visible')expect(el.scrollWidth<=el.clientWidth+1,p.name+' · обрезка по ширине')
      if(s.overflowY!=='visible')expect(el.scrollHeight<=el.clientHeight+1,p.name+' · обрезка по высоте')
    }
  }
  snapshot('Начало')
  let coverage='Только размеры. Сценарий не проверен'
  if(project==='film'){
    coverage='Сеансы, цены и возврат'
    expect(body().includes('18мая'),'Дата · ожидалось 18 мая')
    const pick=t=>find('button,label',t)
    const proceed=()=>find('button','Продолжить')
    const sold=pick(tests[2][0])
    expect(sold?.matches(':disabled')||sold?.querySelector(':disabled'),'21:10 должен быть заблокирован')
    expect(proceed()?.disabled,'Начало · продолжение доступно без выбора')
    for(const [t,price,hall] of tests){
      const choice=pick(t)
      if(choice){
        const bounds=choice.getBoundingClientRect()
        expect(bounds.right<=innerWidth+1&&bounds.bottom<=innerHeight+1&&bounds.x>=-1&&bounds.y>=-1,t+' · сеанс выходит за границы экрана')
      }
      const actual=choice?.innerText.match(/(\d{3})\s*₽/)?.[1]
      expect(actual===price,t+' · ожидалось '+price+' ₽, получено '+(actual||'нет цены')+' ₽')
      if(t===tests[2][0])continue
      choice?.click()
      snapshot(t)
      expect(proceed()&&!proceed().disabled,t+' · продолжение недоступно')
      expect(reachable(proceed()),t+' · нельзя нажать «Продолжить»')
      proceed()?.click()
      const change=find('button','Изменить')
      const detail=change?.closest('dialog,section,main,body')?.innerText||''
      expect(change&&detail.includes(t)&&detail.includes(price)&&new RegExp('зал\\D{0,6}'+hall,'i').test(detail),
        t+' · нужна сводка, зал '+hall+', '+price+' ₽. Получено '+detail.slice(-100))
      snapshot('Сводка '+t)
      change?.click()
      expect(visible(pick(t)),t+' · нет возврата')
      snapshot('Возврат '+t)
    }
  }else if(project==='print'){
    coverage='Запуск, отмена и запрет'
    for(const id of ['1041','1042','1043','1044'])expect(body().includes(id),'Не найден заказ '+id)
    const [first,blocked,second]=tests
    function action(id){
      const row=find('tr,article',id)
      if(row)return row.querySelector('button')
      find('button,label',id)?.click()
      expect(find('aside',id),'Не показан заказ '+id)
      return find('aside',id)?.querySelector('button')
    }
    for(const id of [first,second]){
      const start=action(id)
      expect(reachable(start)&&!start.disabled&&/В печать/.test(start.innerText),id+' · недоступен запуск')
      start?.click()
      snapshot('В печати '+id)
      const undo=action(id)
      expect(reachable(undo)&&!undo.disabled&&/Отменить/.test(undo.innerText),id+' · недоступна отмена')
      undo?.click()
      expect(/В печать/.test(action(id)?.innerText),id+' · отмена не сработала')
    }
    const locked=action(blocked)
    expect(!locked||locked.disabled,blocked+' · запуск разрешён на проверке')
    snapshot('На проверке')
    for(const b of all('button,aside,.job b,.job small').filter(visible)){
      const s=getComputedStyle(b)
      expect(parseFloat(s.fontSize)>=14,'Кегль меньше 14 px')
      expect(!/gradient/.test(s.backgroundImage)&&s.boxShadow==='none','Тень или градиент')
      expect(parseFloat(s.borderRadius)<=8||s.borderRadius==='50%','Скругление больше 8 px')
    }
  }else if(project==='sloy'){
    coverage='Четыре доклада, выбор и отмена'
    if(document.querySelector('#next')){
      const talks=new Set()
      for(let i=0;i<4;i++){talks.add(document.querySelector('h1')?.innerText);document.querySelector('#next').click()}
      expect(talks.size===4,'Ожидалось четыре доклада')
    }else expect(all('[aria-pressed]').filter(visible).length===4,'Ожидалось четыре доклада')
    const toggle=all('[aria-pressed]').find(visible)
    const value=toggle?.getAttribute('aria-pressed')
    toggle?.click()
    expect(toggle&&toggle.getAttribute('aria-pressed')!==value,'Доклад не выбран')
    toggle?.click()
    expect(toggle&&toggle.getAttribute('aria-pressed')===value,'Выбор доклада не снят')
  }

  if(route){
    for(const [i,step] of route.entries()){
      const n=document.querySelector(step.click)
      n?.scrollIntoView({block:'nearest'})
      if(!reachable(n)||n.matches(':disabled,[aria-disabled=true]')){
        errors.push(step.name+' · действие недоступно')
        break
      }
      n.click()
      const textMatches=()=>{
        const area=step.within?document.querySelector(step.within):document.body
        return visible(area)&&flat(area.innerText).includes(flat(step.text))
      }
      if(step.text)expect(await until(textMatches),step.name+' · ожидалось '+step.text)
      else await new Promise(ok=>requestAnimationFrame(ok))
      if(step.disabled){
        const blocked=document.querySelector(step.disabled)
        expect(visible(blocked)&&(blocked.control||blocked).matches(':disabled'),step.name+' · нет блокировки')
      }
      if(step.shows){
        const normalize=s=>s.trim().replace(/\s+/g,' ')
        const shown=()=>step.shows.every(({within,text})=>{
          const nodes=all(within).filter(visible)
          return nodes.length===1&&normalize(nodes[0].innerText)===normalize(text)
        })
        expect(await until(shown),step.name+' · показанные данные не совпадают с описанием результата')
      }
      snapshot(i+1+' · '+step.name)
    }
    coverage='Маршрут · '+route.length+' действий'
  }
  return {shots,coverage,errors:[...new Set(errors)],observations}
}
export function compareChecks(width,parts,locks,base,next){
  const issues=next.errors.map(text=>({text,width}))
  const changed=new Set(),diffs=[]
  const differentFlow=Object.keys(next.shots).join('\n')!==Object.keys(base.shots).join('\n')
  for(const [id,p] of Object.entries(parts||{})){
    let found=false
    for(const [state,shot] of Object.entries(base.shots)){
      if(differentFlow&&state!=='Начало')continue
      const a=shot[id],b=next.shots[state]?.[id]
      if(!a&&!b)continue
      found=true
      const key=!a||!b?'видимость':Object.keys(a).find(k=>typeof a[k]==='number'?Math.abs(b[k]-a[k])>(k==='size'?0:1):a[k]!==b[k])
      if(!key)continue
      const labels={appearance:'Оформление, вложенные элементы или доступность',arrangement:'Расположение сеансов',text:'Текст',ink:'Цвет',fill:'Заливка',family:'Шрифт',weight:'Насыщенность',art:'Иллюстрация'}
      const delta=typeof a?.[key]==='number'?key+' · '+(+a[key].toFixed(2))+' → '+(+b[key].toFixed(2))+' px':labels[key]||key
      const text=p.name+' · '+state+' · '+delta
      changed.add(p.name)
      diffs.push({text,width,id,state})
      if(locks.includes(id))issues.push({text,width,id,state})
      break
    }
    if(!found&&locks.includes(id))issues.push({text:p.name+' · не удалось измерить',width,id})
  }
  const metrics=Object.fromEntries(Object.entries(next.shots['Начало']).map(([id,m])=>[id,[m.x,m.y,m.w,m.h,m.size].map(n=>+n.toFixed(2))]))
  const coverage=next.coverage+(differentFlow?' · разные действия, замки сопоставлены только на старте':'')
  return {width,coverage,issues,changed:[...changed],diffs,metrics}
}
export function probe(code,item,project,policy,width){
  return new Promise((resolve,reject)=>{
    const iframe=document.createElement('iframe')
    iframe.setAttribute('sandbox','allow-scripts')
    iframe.style.cssText='position:fixed;left:0;top:0;opacity:0;pointer-events:none'
    iframe.inert=true
    iframe.width=width
    iframe.height=item.h
    const nonce=crypto.randomUUID()
    const timeout=setTimeout(()=>finish(null,'Макет не ответил на проверку'),6000)
    function finish(result,error){
      clearTimeout(timeout)
      window.removeEventListener('message',onMessage)
      iframe.remove()
      if(error)reject(Error(error))
      else resolve(result)
    }
    function onMessage(e){
      if(e.source!==iframe.contentWindow||e.data?.nonce!==nonce)return
      finish(e.data.result,e.data.error)
    }
    window.addEventListener('message',onMessage)
    const scenario=item.scenario||project
    const spec={project:scenario,parts:schema(item)?.parts,tests:cases[scenario],width,route:item.route,values:item.values}
    const run=script(code,inspect,spec)
    const end=run.lastIndexOf('</script>')
    document.body.append(iframe)
    if(iframe.clientWidth!==width)return finish(null,'Не удалось задать ширину '+width+' px')
    iframe.srcdoc=policy(run.slice(0,end)+'.then(result=>parent.postMessage({nonce:"'+nonce+'",result},"*"),err=>parent.postMessage({nonce:"'+nonce+'",error:err.message},"*"))'+run.slice(end))
  })
}
