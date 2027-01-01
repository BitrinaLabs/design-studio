import {$} from './ui.js'
import {digest} from './design.js'
import {validateHTML,validate} from './manifest.js'

const memory=new Map()
const failed=new Set()
const namespace='studio:'+document.documentElement.dataset.studio+':'
function read(key,session=false){
  if(failed.has(key))return memory.get(key)
  try {return (session?sessionStorage:localStorage).getItem(namespace+key)}
  catch { $('temporary').hidden=false; return memory.get(key) }
}
function write(key,value,session=false) {
  memory.set(key,value)
  try {
    const store=session?sessionStorage:localStorage
    store.setItem(namespace+key,value)
    if(store.getItem(namespace+key)!==value)throw Error('Запись не подтверждена')
    failed.delete(key)
  }
  catch {failed.add(key);$('temporary').hidden=false}
}
function parse(raw,fallback) {
  try {return JSON.parse(raw) ?? fallback}
  catch {$('temporary').hidden=false; return fallback}
}
export const lastProject=()=>read('studio:v2:current') || read('studio:v1:current') || read('currentProject')
export const rememberProject=id=>write('studio:v2:current',id)
export const draftText=key=>read(key,true)
export const readJSON=(key,fallback)=>parse(read(key),fallback)
export const saveJSON=(key,value)=>write(key,JSON.stringify(value))
export const durable=key=>!failed.has(key)

export function withLocal(project,data) {
  const files=new Set(project.rounds.flatMap(r=>r.variants.map(v=>v.file)))
  const versions=data.versions.filter(v=>!files.has(v.file))
  if(!versions.length)return project
  return {...project,rounds:[...project.rounds,{name:'На этом устройстве',variants:versions}]}
}

// Immutable HTML lives separately. Only commit the index after verifying the bytes.
async function content(hash,html){
  const db=await new Promise((ok,fail)=>{
    const request=indexedDB.open(namespace+'DesignStudio',1)
    request.onupgradeneeded=()=>request.result.createObjectStore('html')
    request.onsuccess=()=>ok(request.result)
    request.onerror=()=>fail(request.error)
  })
  function run(put){
    return new Promise((ok,fail)=>{
      const tx=db.transaction('html',put?'readwrite':'readonly')
      const store=tx.objectStore('html')
      const req=put?store.put(html,hash):store.get(hash)
      tx.oncomplete=()=>ok(req.result)
      tx.onabort=()=>fail(tx.error)
    })
  }
  try{
    if(html!==undefined){
      if(await digest(html)!==hash)throw Error('Неверное содержимое версии')
      await run(true)
    }
    const saved=await run(false)
    if(typeof saved!=='string'||await digest(saved)!==hash)throw Error('Не удалось прочитать версию '+hash)
    return saved
  }finally{db.close()}
}
export function pending(id){
  const prefix='studio:edit:'+id+':'
  const keys=new Set(memory.keys())
  try{for(const key of Object.keys(localStorage))if(key.startsWith(namespace))keys.add(key.slice(namespace.length))}catch{$('temporary').hidden=false}
  return Object.fromEntries([...keys].filter(k=>k.startsWith(prefix)).map(k=>[k,readJSON(k,null)]).filter(([,v])=>v))
}
export async function preferences(project,index) {
  const key='studio:v3:'+project.id
  let raw=read(key)
  const saved=parse(raw??read('studio:v2:'+project.id)??read('studio:v1:'+project.id),{})
  const versions=saved.versions||[]
  let blocked=false
  for(const v of versions){
    try{
      v.hash??=await digest(v.html)
      v.html=await content(v.hash,v.html)
    }catch(error){
      blocked=true
      $('temporary').hidden=false
      console.error(v.file,error)
    }
  }
  const known=f=>index.items.has(f)||versions.some(v=>v.file===f)
  const picks=['Подборка',...project.rounds.map(r=>r.name),'Избранное'].map(r=>read('pick:'+project.id+':'+r))
  const legacy=parse(read('favoriteFiles'),[])
  const c=saved.camera
  const data={
    exploration:saved.exploration||{},tried:saved.tried,
    live:saved.live?.filter(known),previous:saved.previous,sessions:saved.sessions||{},
    positions:saved.positions||{},camera:c && [c.x,c.y,c.z].every(Number.isFinite) && c.z>0?c:null,
    stars:(Array.isArray(saved.stars)?saved.stars:Array.isArray(legacy)?legacy:[]).filter(known),
    last:known(saved.last)?saved.last:picks.find(known),
    approvals:Array.isArray(saved.approvals)?saved.approvals:[],pinned:saved.pinned,
    approvedHashes:saved.approvedHashes||{},approvedStates:saved.approvedStates||{},
    versions,rules:saved.rules||[],widths:saved.widths||{},
    selection:saved.selection?.filter(known),states:saved.states||{},
    notes:Object.fromEntries(Object.entries(saved.notes||{}).map(([file,n])=>[file,
      Array.isArray(n)?n:[{...n,file,id:1,kind:'Справка',state:''}]]))
  }
  function conflict(){
    const changed=read(key)!==raw
    $('conflict').hidden=!changed
    return changed
  }
  function save() {
    if(blocked||conflict())return false
    const next=JSON.stringify({...data,versions:data.versions.map(({html,...item})=>item)})
    if(next===raw)return durable(key)
    write(key,next)
    raw=next
    return durable(key)
  }
  async function add(version){
    try{await content(version.hash,version.html)}
    catch(error){
      console.error(error)
      blocked=true
      $('temporary').hidden=false
    }
    if(conflict())throw Error('Проект изменён в другой вкладке. Сверьте обе версии.')
    data.versions.push(version)
    return save()
  }
  return {key:namespace+key,data,save,conflict,add}
}

export async function restoreExport(project,prefs,backup){
  const {versions,drafts=[],edits={},project:id}=backup
  if(id!==project.id||!Array.isArray(versions))throw Error('Выберите экспорт этого проекта.')
  const archive='studio:tasks:'+id
  const clean=()=>{
    const {versions,notes,rules,stars,approvals,exploration}=prefs.data
    if(prefs.conflict()||versions.length||rules.length||stars.length||approvals.length||Object.keys(notes).length||
      exploration.pins?.length||exploration.excluded?.length||exploration.history?.length||
      Object.keys(pending(id)).length||Object.keys(readJSON(archive,{})).length)
      throw Error('Есть локальные изменения. Восстановите копию в чистом профиле, чтобы сохранить обе версии.')
  }
  clean()
  if(backup.exploration){
    for(const key of ['pins','excluded','history','seen']){
      const entries=backup.exploration[key]||[]
      if(!Array.isArray(entries)||!entries.every(x=>typeof x==='string'))throw Error('Повреждён список идей')
    }
  }
  const restored=versions.map(({html,local,scenario,...v})=>v)
  const rounds=project.rounds.slice()
  if(restored.length)rounds.push({name:'На этом устройстве',variants:restored})
  validate({active:id,projects:[{...project,rounds}]})
  const hashes=new Map()
  for(const v of versions){
    if(!v.local||typeof v.html!=='string'||await digest(v.html)!==v.hash)throw Error('Проверьте содержимое '+v.file)
    validateHTML(v.html,v.file)
    hashes.set(v.file,v.hash)
  }
  for(const v of versions){
    for(const s of [...(v.sources||[]),{file:v.root,hash:v.rootHash}]){
      if(!s.hash)continue
      if(!hashes.has(s.file)){
        if(!project.rounds.some(r=>r.variants.some(x=>x.file===s.file)))throw Error('Неизвестный источник')
        const res=await fetch(s.file,{cache:'no-store'})
        if(!res.ok)throw Error('Исходник недоступен · '+s.file)
        hashes.set(s.file,await digest(await res.text()))
      }
      if(hashes.get(s.file)!==s.hash)throw Error('Другая версия исходника · '+s.file)
    }
    await content(v.hash,v.html)
  }
  const tasks=Object.fromEntries(drafts.map(d=>[d.id,d]))
  if(Object.keys(edits).some(k=>!k.startsWith('studio:edit:'+id+':')))throw Error('Чужой черновик')
  clean()
  for(const key of Object.keys(prefs.data))if(Object.hasOwn(backup,key))prefs.data[key]=backup[key]
  if(!prefs.save())throw Error('Нет подтверждения записи. Сохраните экспорт.')
  for(const [k,v] of Object.entries({...edits,[archive]:tasks})){
    saveJSON(k,v)
    if(!durable(k))throw Error('Версии записаны, часть черновиков не поместилась. Сохраните экспорт.')
  }
}
