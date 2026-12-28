import {$,button,node,icon} from './ui.js'
import {contextLines,lineage} from './design.js'

const strip=$('strip'),tabs=$('variants'),pickers=$('pickers'),split=$('split')
export const wide=matchMedia('(min-width:720px)')
export function route(){
  const [project,...files]=location.hash.slice(1).split(':')
  return {project,files:files.join('').split('+').filter(Boolean)}
}
function picker(cards,file,label,onchange){
  const wrap=node(pickers,'label','','picker')
  const s=node(wrap,'select')
  s.setAttribute('aria-label',label)
  let group
  for(const [key,c] of cards){
    if(group?.label!==c.item.group){
      group=node(s,'optgroup')
      group.label=c.item.group
    }
    group.append(new Option(c.item.name,key))
  }
  s.value=file
  s.title=cards.get(file).item.name+' · '+cards.get(file).item.idea
  s.onchange=()=>onchange(s.value)
  icon(wrap,'down')
}
export function controls({project,cards,files,choose,collapse,other,menu}){
  const [left,right]=files,dual=!!right
  strip.classList.toggle('dual',dual)
  split.hidden=cards.size<2||!wide.matches
  const label=dual?'Один экран':'Сравнить'
  if(!dual)split.title='Сравнить с «'+(cards.get(other)?.item.name||'')+'»'
  split.lastChild.textContent=label
  split.setAttribute('aria-label',label)
  split.onclick=dual?collapse:()=>choose([left,other])
  tabs.replaceChildren()
  pickers.replaceChildren()
  const swap=()=>choose([right,left])
  if(dual){
    picker(cards,left,'Слева',f=>f===right?swap():choose([f,right]))
    button(pickers,'',swap,'switchSides','swap','Поменять стороны')
    picker(cards,right,'Справа',f=>f===left?swap():choose([left,f]))
  }else if(cards.size>1){
    for(const [file,c] of cards){
      const tab=button(tabs,c.item.name,()=>choose([file]))
      tab.title=c.item.group+' · '+c.item.idea
      tab.id='tab-'+c.el.id
      tab.setAttribute('role','tab')
      tab.setAttribute('aria-selected',file===left)
      tab.tabIndex=file===left?0:-1
      tab.setAttribute('aria-controls',c.el.id)
    }
    tabs.onkeydown=e=>{
      const list=[...tabs.children],n=list.length
      const i=list.indexOf(e.target)
      const next={Home:0,End:n-1,ArrowRight:(i+1)%n,ArrowLeft:(i+n-1)%n}[e.key]
      if(Number.isInteger(next)){e.preventDefault();list[next].click()}
    }
  }
  tabs.hidden=dual||cards.size<2
  pickers.hidden=!dual
  if(!tabs.hidden&&tabs.scrollWidth>tabs.clientWidth+1){
    tabs.hidden=true
    pickers.hidden=false
    const list=[...cards.keys()],i=list.indexOf(left)
    const step=n=>choose([list[(i+n+list.length)%list.length]])
    button(pickers,'',()=>step(-1),'step','left','Предыдущий по списку')
    picker(cards,left,'Вариант',f=>choose([f]))
    button(pickers,'',()=>step(1),'step','right','Следующий по списку')
    node(pickers,'small',(i+1)+' / '+list.length)
  }
  for(const c of cards.values()){
    if(tabs.hidden){
      c.el.removeAttribute('role')
      c.el.removeAttribute('aria-labelledby')
    }else{
      c.el.setAttribute('role','tabpanel')
      c.el.setAttribute('aria-labelledby','tab-'+c.el.id)
    }
  }
  $('more').onclick=menu
  document.title=project.title.split(' · ')[0]+' · '+files.map(f=>cards.get(f).item.name).join(' / ')
  window.history.replaceState(null,'','#'+project.id+':'+files.join('+'))
}

export function screenDetail({project,index,cards,data},f){
    const c=cards.get(f)
    if(!c)return null
    const {item:v}=c
    return {file:f,name:v.name,hash:c.hash,width:c.frame.clientWidth,state:c.state||null,lastAction:c.object,visible:c.visible,
      error:c.error,locks:v.locks,recipe:v.recipe,request:v.request,trace:v.trace,
      branch:lineage(index,f).map(k=>{
        const item=index.items.get(k)
        return {file:k,hash:cards.get(k)?.hash,previousScreen:item?.previousScreen,recipe:item?.recipe,sources:item?.sources}
      }),context:contextLines(project,data,index,f),notes:data.notes[f]?.filter(n=>!n.deleted&&!n.done)}
}

// One atomic, read-only snapshot of what the tab shows. No chat or clipboard writes.
export function describe({project,index,cards,data,mode,active,files,sources,previous}){
  const visible=files.map(f=>screenDetail({project,index,cards,data},f))
  const snapshot={origin:location.origin,studio:document.documentElement.dataset.studio,project:project.id,goal:project.brief,mode,panel:innerWidth,
    active,previous:previous&&{file:previous,hash:cards.get(previous)?.hash,recipe:cards.get(previous)?.item.recipe},visible,
    candidate:files[1],sources:sources.map(f=>({file:f,hash:cards.get(f)?.hash})),
    approved:data.approvals.map(f=>({file:f,hash:data.approvedHashes[f]}))}
  if(data.exploration?.seen?.length){
    const {pins,excluded,history,seen,kitHash}=data.exploration
    snapshot.study={pins,excluded,history,seen,kitHash}
  }
  $('view').dataset.context=JSON.stringify(snapshot)
}
