import {$,icon} from './ui.js'
import {guide} from './brief.js'
import {validateHTML} from './manifest.js'
import {digest,schema} from './design.js'
import {instrument} from './render.js'
import {sandbox} from './sandbox.js'
export {sandbox}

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
export async function loadFrame(c) {
  const request=++c.request
  try {
    const code=c.item.local?c.item.html:await read(c.file)
    if(typeof code!=='string')throw Error('Восстановите версию из экспорта')
    const hash=await digest(code)
    if(c.item.local&&hash!==c.item.hash)throw Error('Содержимое версии изменилось')
    if(!c.el.isConnected || request!==c.request)return
    validateHTML(code,c.file)
    c.code=code
    c.hash=hash
    c.nonce=crypto.randomUUID()
    c.state=''
    c.error=null
    c.errorBox.hidden=true
    const saved=c.session?.hash===hash?c.session:{}
    c.frame.srcdoc=sandbox(instrument(code,c.item,c.nonce,{interactive:true,state:c.restoreState,trail:saved.trail,scroll:saved.scroll}))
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
  c.play.setAttribute('aria-label',c.play.title='Запустить · '+item.name)
}

export function createFrame(project,item){
  const {file}=item
  const el=$('card').content.firstElementChild.cloneNode(true)
  const find=s=>el.querySelector(s)
  const c={el,file,request:0,frame:find('iframe'),surface:find('.surface'),name:find('.name'),
    star:find('.star'),play:find('.play'),cover:find('.cover'),errorBox:find('.error'),marks:find('.marks')}
  window.addEventListener('message',function listen(e){
    if(!c.el.isConnected){window.removeEventListener('message',listen);return}
    if(e.source!==c.frame.contentWindow||!c.nonce||e.data?.nonce!==c.nonce)return
    c.object=typeof e.data.object==='string'?e.data.object.slice(0,100):undefined
    if('summary' in e.data){
      const {summary,scroll,trail}=e.data
      if(typeof summary!=='string'&&summary!==null||!Array.isArray(trail)||trail.length>50||!trail.every(x=>typeof x==='string'&&x.length<=100))return
      c.visible={summary:summary?.slice(0,420),scroll:Number(scroll),trail}
      c.state=c.visible.summary||''
      c.onview?.()
      return
    }
    if(!Number.isInteger(e.data.state))return
    const state=schema(item)?.states?.[e.data.state]||''
    c.state=state
    c.onstate?.(state)
    c.onview?.()
  })
  el.dataset.file=file
  c.cover.setAttribute('oai-annotation-metadata',JSON.stringify({guide,project,file}))
  updateFrame(c,item)
  icon(c.star)
  icon(c.play)
  c.play.disabled=true
  return c
}
