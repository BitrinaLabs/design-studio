import {readFileSync as read,realpathSync,mkdirSync,existsSync,writeFileSync as write} from 'node:fs'
import {openWorkspace} from './workspace.mjs'
import {identity} from './server.mjs'
import {indexProject} from './board/model.js'
import {digest,system,sourceVersions} from './board/design.js'
import {review} from './board/handoff.js'
import {validate} from './board/manifest.js'
import {render} from './board/render.js'
import {recoverDirection,planning,readKit,ideaSummary} from './board/directions.js'
import {sep} from 'node:path'
import {isDeepStrictEqual} from 'node:util'

const [requested,intent,...args]=process.argv.slice(2)
const input=args.find(x=>!x.startsWith('--'))
const flag=name=>args.find(x=>x.startsWith('--'+name+'='))?.split('=')[1]
if(!['edit','merge','previous','more','screen','explore','build'].includes(requested)||!intent?.trim())throw Error('Нужны действие и цель')
const build=requested==='build'
if(build&&args.some(x=>x.startsWith('--')))throw Error('Для build не нужны флаги. Используйте утверждённый порядок без --pick.')
const ctx=JSON.parse(read(input||0,'utf8'))
const action=requested==='more'&&ctx.mode==='ideas'&&!ctx.visible?.length&&!flag('pick')?'explore':requested
if(!/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(ctx.origin))throw Error('Нужен локальный экземпляр')
const {port}=new URL(ctx.origin)
const workspace=openWorkspace()
const root=realpathSync('board')
if(Number(port)!==workspace.config.port||ctx.studio!==workspace.id||await identity(port)!==workspace.id)
  throw Error('Вкладка открыта в другой копии. Сверьте папку работающего процесса.')
const raw=read(root+'/board.json','utf8'),book=JSON.parse(raw)
validate(book)
const project=book.projects.find(p=>p.id===ctx.project)
if(!project)throw Error('Другой проект')
const index=indexProject(project)
const focus=flag('focus')||(action==='more'?'branch':'open')
const count=Number(flag('count')??(/(^|\s)(три|3)(?=\s|$|[.,!])/i.test(intent)?3:focus==='branch'?4:6))
if(!Number.isSafeInteger(count)||count<1||!['open','branch','style'].includes(focus))throw Error('Проверьте --count и --focus')
const baseline=JSON.parse(read('published.json'))
const prepared=new Map()
const localFile=/^[-\w]+\/edit-[\da-f-]+\.html$/
function seed(){
  const path=realpathSync(root+'/ideas/'+project.id+'.html')
  if(!path.startsWith(root+sep))throw Error('Набор вне проекта')
  return read(path,'utf8')
}
const disk=async file=>{
  if(!index.items.has(file)&&localFile.test(file))
    throw Error('В снимке нет рецепта локальной версии · '+file+'. Откройте ту же версию в прежнем профиле и сохраните свежий снимок. Если профиля нет, восстановите экспорт.')
  if(!index.items.has(file)||!realpathSync(root+'/'+file).startsWith(root+sep))throw Error('Неизвестный путь '+file)
  const src=read(root+'/'+file,'utf8')
  if(await digest(src)!==baseline[file])throw Error('Изменился исходник '+file)
  return src
}
async function verify({file,hash,recipe}){
  if(prepared.get(file)?.hash===hash&&hash)return
  let bytes
  if(recipe&&!index.items.has(file)){
    if(file!==recipe.file||!localFile.test(file))throw Error('Неверная локальная версия')
    if(build&&(file.split('/')[0]!==project.id||recipe.hash!==hash||![2,3,4].includes(recipe.renderer??2)))
      throw Error('Проверьте рецепт · '+file)
    if(recipe.renderer===4){
      const {html,local,...source}=await recoverDirection(project,seed(),recipe)
      bytes=html
      prepared.set(file,source)
    }else{
      const idea=recipe.rootRecipe
      if(idea&&idea.file!==recipe.root)throw Error('Неверная связь с идеей')
      const src=idea?(await recoverDirection(project,seed(),idea)).html:await disk(recipe.root)
      if(await digest(src)!==recipe.rootHash)throw Error('Другая основа')
      bytes=render(src,recipe,recipe.values,recipe.renderer??2)
    }
    if(build&&existsSync(root+'/'+file)&&(realpathSync(root+'/'+file)!==root+'/'+file||await digest(read(root+'/'+file,'utf8'))!==hash))
      throw Error('Путь занят другой версией · '+file)
  }else bytes=await disk(file)
  if(!hash||await digest(bytes)!==hash)throw Error('Версия изменилась или ещё не загружена · '+file)
}
if(flag('pick')){
  const choices=ctx.workspace?.items||ctx.exploration?.items||ctx.canvas?.items||ctx.visible
  ctx.visible=flag('pick').split(',').map(i=>choices[Number(i)-1])
}
const visible=build?ctx.handoff?.items:action==='explore'?[]:ctx.visible
if(build){
  if(!Array.isArray(ctx.approved)||!ctx.approved.length)throw Error('В списке для разработки пока нет версий.')
  if(!Array.isArray(visible)||visible.length!==ctx.approved.length||new Set(ctx.approved.map(v=>v.file)).size!==visible.length)
    throw Error('Нужен свежий снимок передачи со всеми утверждёнными версиями.')
  for(const [i,v] of visible.entries()){
    const a=ctx.approved[i],leaf=v.branch?.at(-1)
    if(!a.hash||a.file!==v.file||a.hash!==v.hash||a.name!==v.name||a.position!==i+1||v.position!==i+1||
      !isDeepStrictEqual(a.atApproval,v.atApproval)||leaf?.hash!==a.hash||!isDeepStrictEqual(leaf.recipe,v.recipe))
      throw Error('Порядок или версия не совпадает с утверждением · '+a.file)
    if(v.error)throw Error(v.error)
  }
}else if(action!=='explore'&&(!visible?.length||visible.some(s=>!s?.width||s.error)))throw Error('Какой экран взять за основу?')
if(action==='merge'&&visible.length!==2)throw Error('Какие два варианта объединить?')
if(!build&&!['merge','previous','explore'].includes(action)&&visible.length!==1)throw Error('Изменить левый или правый экран?')
const transferIndex=build?new Map(index.items):null
for(const v of visible){
  await verify(v)
  const versions=sourceVersions(v)
  for(const entry of versions){
    if(build){
      entry.hash??=baseline[entry.file]
      const saved=transferIndex.get(entry.file)
      if(saved&&(saved.parent!==entry.parent||saved.previousScreen!==entry.previousScreen||saved.hash&&saved.hash!==entry.hash))
        throw Error('Изменилась версия или её связь · '+entry.file)
      if(saved?.sources?.some(s=>!entry.sources?.some(x=>s.file===x.file&&s.role===x.role&&s.hash===x.hash&&s.note===x.note)))
        throw Error('Не совпадают источники · '+entry.file)
      if(!saved)transferIndex.set(entry.file,entry)
    }
    await verify(entry)
    for(const s of entry.sources||[])if(build||s.role==='detail'){
      const donor=versions.find(v=>v.file===s.file)
      if(donor){
        if(s.hash&&s.hash!==donor.hash)throw Error('Изменился источник детали · '+s.file)
      }else await verify({file:s.file,hash:s.hash||baseline[s.file]})
    }
  }
  if(build){
    let file=v.file
    for(const entry of v.branch.toReversed()){
      if(file!==entry.file)throw Error('Проверьте происхождение · '+v.file)
      file=entry.parent||entry.previousScreen
    }
    if(file)throw Error('Не хватает источника · '+file)
  }
}
const target=build?undefined:action==='previous'?ctx.previous:visible[0]
if(action==='previous'){
  if(!target||target.file===visible[0].file)throw Error('К какому варианту вернуться?')
  await verify(target)
}
const study=!build&&(ctx.exploration||ctx.study)
const memory=[]
if(study?.seen?.length){
  const kit=await readKit(project,seed())
  if(study.kitHash&&study.kitHash!==kit.hash)throw Error('Открыт другой выпуск идей. Сверьте вкладку.')
  const matches=(a,k)=>a?.some(p=>p===k||p.key===k)
  for(const key of study.seen){
    const {parts}=ideaSummary(kit,key)
    memory.push({key,name:parts.map(p=>p.name).join(' · '),selected:matches(study.history,key),
      liked:matches(study.pins,key),rejected:matches(study.rejected||study.excluded,key)})
  }
}
const common={action,intent,root,manifest:await digest(raw),design:system(project),prepared:[...prepared.values()]}
const handoff=build?review(project,{items:transferIndex},visible):undefined
const request=build?{...common,status:handoff.status,
  sources:ctx.approved.map(({file,hash,position})=>({file,hash,position})),
  view:{origin:ctx.origin,studio:ctx.studio,project:project.id,goal:project.brief,approved:ctx.approved,handoff}
}:{...common,target:target?.file,hash:target?.hash,
  sources:(action==='merge'?visible:target?[target]:[]).map(({file,hash},i)=>({file,hash,role:i?'detail':'base'})),
  requireDetailNote:action==='merge'||undefined,
  ...(['explore','more'].includes(action)?{focus,count,plan:planning(action,focus,count)}:{}),
  view:ctx,
  explored:[...Array.from(index.items.values(),({file,name,idea,tradeoff,decision,parent})=>({file,name,idea,tradeoff,decision,parent})),
    ...memory]}
const dir='.studio'
mkdirSync(dir,{recursive:true})
const name=crypto.randomUUID()+'.json'
write(dir+'/'+name,JSON.stringify(request,null,2),{flag:'wx',mode:0o600})
console.log(JSON.stringify({snapshot:'.studio/'+name,action,count:request.count,target:request.target,sources:request.sources,
  status:handoff?.status,warnings:handoff?.warnings}))
