import {memory,sourceVersions,versionContext} from './design.js'
import {screenBase} from './model.js'
import {waypointLabel} from './waypoints.js'

// Keep the example the person saw separate from both the version and the
// live frame. Never persist a trail, a field, a note or an open task here.
export function demoState(card){
  if(!card.state&&!card.waypoint?.name)return
  return {width:card.frame.clientWidth||undefined,state:card.state||null,waypoint:card.waypoint}
}
export function stateLabel(demo){
  const point=demo?.waypoint
  return point?.name?waypointLabel(point):demo?.state||'Состояние не записано'
}

function connection(index,items,i){
  const from=items[i-1]?.file
  const expected=screenBase(index,items[i].file)?.previousScreen
  if(!expected)return {from,status:from?'unlinked':'start'}
  const name=index.items.get(expected)?.name||expected
  if(expected===from)return {from,expected,status:'linked',message:'Переход с экрана № '+i+' · '+name}
  const position=items.findIndex(v=>v.file===expected)+1
  if(position)return {from,expected,status:'order',message:'Поставьте этот экран сразу после № '+position+' «'+name+'».'}
  if(from&&screenBase(index,from)?.file===screenBase(index,expected)?.file){
    const outcomes=steps=>steps?.map(step=>step.text).filter(Boolean)||[]
    const here=outcomes(items[i-1].steps),there=outcomes(index.items.get(expected)?.route)
    const example=here.length===1&&there.length===1&&here[0]!==there[0]?
      'В № '+i+' ожидается «'+here[0]+'», в связанной версии — «'+there[0]+'». ':''
    return {from,expected,status:'version',message:'Связь с другой версией · «'+name+'». '+example+'Сверьте результат и возврат.'}
  }
  return {from,expected,status:'missing',message:'Предыдущего экрана «'+name+'» нет в списке. Проверьте переход.'}
}

export function review(project,index,items){
  const warnings=[]
  let linked=true,conflict=false
  for(const [i,item] of items.entries()){
    const link=item.transition=connection(index,items,i)
    if(link.status==='unlinked')linked=false
    if(['order','version','missing'].includes(link.status)){
      conflict=true
      warnings.push('№ '+(i+1)+' · '+link.message)
    }
    if(item.parent&&items.some(v=>v.file===item.parent))warnings.push('Выбраны и основа, и её версия «'+item.name+'». Уточните назначение каждой.')
  }
  if(!linked)warnings.push('Есть отдельные экраны. Переходы между ними не описаны.')
  if(items.length){
    warnings.push('Целевой проект не указан. Назовите его в чате или в задании.')
    if(project.design?.components.length||items.some(s=>s.bindings?.length))
      warnings.push('Ссылки на компоненты нужно проверить в целевом проекте.')
  }
  const errors=items.map(v=>v.error).filter(Boolean)
  const status=errors.length?'unavailable':!items.length?'empty':conflict?'conflict':linked&&items.length>1?'linked':'separate'
  return {status,items,warnings:[...errors,...warnings],destination:null}
}

export function transferSnapshot(session){
  const {project,data,cards,index}=session
  const approved=data.approvals.map((file,i)=>({position:i+1,file,hash:data.approvedHashes[file],
    name:index.items.get(file)?.name||file,atApproval:data.approvedStates[file]}))
  const items=approved.map(row=>{
    const {file,hash}=row,card=cards.get(file)
    const {waypoint,...version}=versionContext(session,file)
    const {rules,components}=memory(project,data,index,file)
    // On gallery reload, hidden cards have no frame bytes yet. Their saved
    // recipes and known hashes are still available for independent checking.
    for(const entry of sourceVersions(version)){
      entry.hash??=index.items.get(entry.file)?.hash||data.approvedHashes[entry.file]
    }
    const changed=!card||card.error||!hash||version.branch.at(-1)?.hash!==hash||
      card.item.local&&!card.item.html
    const current=card?.code?demoState(card):undefined
    return {...version,...row,current,components,
      bindings:rules.filter(r=>r.type==='source'),error:changed?'Сверьте файл и утвердите заново · '+file:undefined}
  })
  return {approved,handoff:review(project,index,items)}
}
