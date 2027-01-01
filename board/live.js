import {$} from './ui.js'
import {versionContext,sourceVersions} from './design.js'
import {transferSnapshot} from './handoff.js'
import {read,verify} from './frames.js'

export function route(hash=location.hash){
  const [project,...files]=hash.slice(1).split(':')
  return {project,files:files.join('').split('+').filter(Boolean)}
}
export function screenDetail(session,f,c=session.cards.get(f)){
  if(!c)return null
  return {...versionContext(session,f,c),number:c.item.number,series:c.item.group,width:c.frame.clientWidth||c.w||c.width,state:c.state||null,
    lastAction:c.object,visible:c.visible,error:c.error,notes:session.data.notes[f]?.filter(n=>!n.deleted&&!n.done)}
}

// Re-read published dependencies without opening frames. Local HTML has
// already passed the IndexedDB checksum check. capture rebuilds it as well.
export async function verifyHandoff(cards,items){
  const hashes=new Map()
  for(const item of items){
    if(item.error)throw Error(item.error)
    for(const entry of sourceVersions(item)){
      const inputs=[entry,...(entry.sources||[])]
      if(entry.recipe?.root)inputs.push({file:entry.recipe.root,hash:entry.recipe.rootHash})
      for(const {file,hash} of inputs){
        const c=cards.get(file)
        const known=c?.hash||c?.item.hash||hashes.get(file)
        if(!c||c.error||c.item.local&&!c.item.html||hash&&known&&hash!==known)throw Error('Источник недоступен или изменён · '+file)
        hashes.set(file,hash||known)
      }
    }
  }
  for(const [file,hash] of hashes){
    if(hash)await verify({item:cards.get(file).item,file,hash})
    else await read(file)
  }
}

// One atomic, read-only snapshot of what the tab shows. No chat or clipboard writes.
export function describe(session){
  const {project,index,cards,data,active,files,previous,items,selection,study,playing,layer,mode}=session
  const detail=f=>{
    const row=screenDetail(session,f)
    if(row&&mode==='ideas')row.key=study.key(cards.get(f).item)
    return row
  }
  const visible=files.map(detail)
  const snapshot={origin:location.origin,studio:document.documentElement.dataset.studio,project:project.id,goal:project.brief,
    mode,panel:innerWidth,active,playing,layer,previous:previous&&detail(previous),visible,selection,
    candidate:files[1],sources:files.map(f=>({file:f,hash:cards.get(f)?.hash})),...transferSnapshot(session)}
  const list=items.map((c,i)=>({...detail(c.file),position:i+1,key:study.key(c.item)}))
  if(mode==='ideas'){
    const base=items.find(c=>study.key(c.item)===study.base())
    snapshot.exploration={...study.snapshot(),items:list,base:base&&detail(base.file),origin:data.exploration.origin}
  }else{
    snapshot.canvas={items:list}
    if(data.exploration.seen.length)snapshot.study=study.snapshot()
  }
  $('view').dataset.context=JSON.stringify(snapshot)
}
