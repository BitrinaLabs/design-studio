import {$,icon} from './ui.js'
import {guide} from './brief.js'
import {validateHTML} from './manifest.js'
import {digest,schema} from './design.js'
import {directionData} from './directions.js'
import {instrument} from './render.js'
import {readWaypoint} from './waypoints.js'
import {sandbox} from './sandbox.js'
export {sandbox}

export const phoneScale=([w,h],width,height)=>Math.min(1,width/w,height/h)

export async function read(path) {
  const res=await fetch(path,{cache:'no-store'})
  if(!res.ok) throw Error(path+' · HTTP '+res.status)
  const workspace=res.headers.get('X-Studio-Id')
  if(workspace&&workspace!==document.documentElement.dataset.studio)throw Error('На этом адресе открыта другая студия')
  return res.text()
}

// The original string stays available for Code. Only the sandbox copy receives the CSP.
export async function verify(c){
  if(c.item.local)return
  const hash=await digest(await read(c.file))
  if(hash!==c.hash)throw Error('Файл изменился · '+c.file+' · перезагрузите экран и сверьте версию.')
}

export function readReport(row,e,example){
  const {summary,state,object,scroll,trail}=e.data
  if('summary' in e.data){
    if(typeof summary!=='string'&&summary!==null||!Array.isArray(trail)||trail.length>50||!trail.every(x=>typeof x==='string'&&x.length<=100))return false
    row.visible={summary:summary?.slice(0,420),scroll:Number(scroll)||0,trail}
    row.state=row.visible.summary||''
  }else if(Number.isInteger(state))row.state=schema(row.item)?.states?.[state]||''
  else return false
  row.changedByUser=e.data.changedByUser===true
  row.object=typeof object==='string'?object.slice(0,100):undefined
  const waypoint=readWaypoint(e,row,example)
  if(waypoint)row.waypoint=waypoint
  return true
}
export async function loadFrame(c) {
  const request=++c.request
  try {
    const code=c.item.local?c.item.html:await read(c.file)
    if(typeof code!=='string')throw Error('Восстановите версию из экспорта')
    const hash=await digest(code)
    if(c.item.local&&hash!==c.item.hash)throw Error('Содержимое версии изменилось')
    if(!c.el.isConnected || request!==c.request)return
    validateHTML(code,c.file)
    // A saved direction retains its own preview size, even in older exports.
    const {recipe}=c.item
    if(recipe?.renderer===4||recipe?.rootRecipe?.renderer===4)c.phone=directionData(code).phone
    c.code=code
    c.hash=hash
    c.error=null
    c.errorBox.hidden=true
    c.nonce=crypto.randomUUID()
    c.changedByUser=false
    c.waypoint=undefined
    c.visible=c.object=undefined
    c.state=''
    if(c.session?.hash&&c.session.hash!==hash)c.restoreState=0
    const saved=c.session?.hash===hash?c.session:{}
    c.frame.srcdoc=sandbox(instrument(code,c.item,c.nonce,{interactive:true,state:c.restoreState,trail:saved.trail,scroll:saved.scroll}))
    c.interactive=c.item.interactive??!!(c.item.route?.length||/<(?:button|input|textarea|select|summary|a\s[^>]*href)\b|\bon(?:click|pointerdown)=|addEventListener\(['"](?:click|pointerdown)/i.test(code))
    c.play.hidden=!c.interactive
    if(!c.interactive)c.cover.title='Статичный экран. Попросите Codex добавить взаимодействие.'
    c.session=null
    c.restoreState=0
    c.play.disabled=false
  } catch(e) {
    if(!c.el.isConnected || request!==c.request)return
    c.error='Файл недоступен · '+e.message
    c.errorBox.textContent=c.error
    c.errorBox.hidden=false
  }
}

export function updateFrame(c,item){
  if(c.item?.w!==item.w || c.item?.narrow!==item.narrow){
    c.width=!c.item || c.width===c.item.w?item.w:item.narrow || item.w
    c.frame.width=c.width
  }
  if(c.item?.h!==item.h)c.frame.height=item.h
  c.item=item
  c.name.textContent=c.frame.title=item.name
  c.name.title=c.cover.title=item.name+' · '+item.idea+' · '+item.file
  c.cover.setAttribute('oai-annotatable',item.name)
  c.cover.setAttribute('aria-label','Выбрать · '+item.name)
  c.star.setAttribute('aria-label',c.star.title='В избранное · '+item.name)
}

export function createFrame(project,item){
  const {file}=item
  const el=$('card').content.firstElementChild.cloneNode(true)
  const find=s=>el.querySelector(s)
  const c={el,file,request:0,frame:find('iframe'),surface:find('.surface'),name:find('.name'),
    star:find('.star'),pick:find('.pick'),options:find('.options'),play:find('.play'),cover:find('.cover'),errorBox:find('.error'),marks:find('.marks')}
  window.addEventListener('message',function listen(e){
    if(!c.el.isConnected){window.removeEventListener('message',listen);return}
    if(e.source!==c.frame.contentWindow||!c.nonce||e.data?.nonce!==c.nonce)return
    if(e.data.escape===true)return c.escape?.()
    if(!readReport(c,e))return
    if(!('summary' in e.data))c.onstate?.(c.state)
    c.onview?.()
  })
  el.dataset.file=file
  c.cover.setAttribute('oai-annotation-metadata',JSON.stringify({guide,project,file}))
  updateFrame(c,item)
  icon(c.star)
  icon(c.play)
  icon(c.options)
  icon(c.pick)
  c.play.disabled=true
  return c
}
