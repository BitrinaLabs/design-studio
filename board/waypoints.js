// Only the shipped film prototypes share a data model. Other HTML opts in
// with a named result on a particular action, independently of its position.
const shows=[['16:20','1','450'],['18:40','2','590']]
const film=[
  {goal:'choice',name:'Выбор',match:'18:40'},
  {goal:'review',name:'Сводка',match:'Продолжить'}
]
export function waypointPlan(item,example){
  if(item.route?.some(step=>step.goal))return {route:item.route}
  const recipe=item.recipe?.rootRecipe||item.recipe
  if((item.scenario||example)==='film'&&!item.route&&
    (/^film\/(?:(?:hill|lake|park)-[ABC]|sea-tickets)\.html$/.test(item.root||item.file)||
      recipe?.renderer===4&&recipe.project==='film'))return {route:film,shows}
}
export function waypoints(item,example){
  const plan=waypointPlan(item,example)
  if(!plan)return []
  const steps=plan.shows?[{goal:'sessions',name:'Сеансы',route:[]}]:[]
  plan.route.forEach(({goal,name},i)=>{
    if(goal)steps.push({goal,name,route:plan.route.slice(0,i+1)})
  })
  return steps
}

// A project's verified facts can already include the name of the step.
export function waypointLabel({name,detail}){
  if(typeof detail==='string'&&detail.split(' · ').includes(name))return detail
  return [name,detail].filter(Boolean).join(' · ')
}

// The frame can identify a step and the index of a known session. Captions
// and facts always come from the parent, never from arbitrary frame text.
export function readWaypoint(event,row,example){
  if(!row.nonce||!row.frame.contentWindow||event.source!==row.frame.contentWindow||event.data?.nonce!==row.nonce)return
  const state=event.data.waypoint
  if(typeof state?.manual!=='boolean')return
  const {goal,manual,slot}=state,plan=waypointPlan(row.item,example)
  if(!plan)return
  if(goal===null)return {goal,name:'',detail:'',manual}
  const step=waypoints(row.item,example).find(s=>s.goal===goal)
  if(!step)return
  let detail=''
  if(plan.shows&&goal!=='sessions'){
    if(!Number.isInteger(slot)||!shows[slot])return
    const [time,hall,price]=shows[slot]
    detail=time+' · Зал '+hall+' · '+price+' ₽'
  }else if(!plan.shows)detail=step.route.at(-1).shows?.map(s=>s.text).join(' · ')||''
  return {goal,name:step.name,detail,manual}
}
export async function reach(row,goal,example){
  const step=waypoints(row.item,example).find(s=>s.goal===goal)
  if(!step)throw Error('В этой версии шаг не описан')
  const {frame,nonce}=row
  if(!nonce||!frame.contentWindow)throw Error('Макет ещё не загружен')
  if(!frame.getClientRects().length)throw Error('Откройте макет, чтобы проверить шаг')
  const request=crypto.randomUUID()
  return new Promise((resolve,reject)=>{
    const send=()=>frame.contentWindow?.postMessage({desk:'reach',nonce,request,goal},'*')
    const timeout=setTimeout(()=>finish(null,'Макет не подтвердил шаг'),2000+1800*step.route.length)
    function finish(state,message){
      clearTimeout(timeout)
      window.removeEventListener('message',receive)
      if(message)reject(Error(message))
      else resolve(state)
    }
    function receive(event){
      if(event.source!==frame.contentWindow||event.data?.nonce!==nonce||nonce!==row.nonce)return
      // srcdoc may still have been loading at the first request.
      if(event.data.waypointReady===true)return send()
      if(event.data.request!==request)return
      const state=readWaypoint(event,row,example)
      if(event.data.ok===true&&state?.goal===goal)finish(state)
      else finish(null,'Не удалось открыть шаг с текущим выбором')
    }
    window.addEventListener('message',receive)
    send()
  })
}
