import {readFileSync as read,realpathSync,mkdirSync,writeFileSync as write} from 'node:fs'
import {openWorkspace} from './workspace.mjs'
import {identity} from './server.mjs'
import {indexProject} from './board/model.js'
import {digest,system} from './board/design.js'
import {validate} from './board/manifest.js'
import {render} from './board/render.js'
import {recoverDirection,planning,readKit,ideaSummary} from './board/directions.js'
import {sep} from 'node:path'

const [requested,intent,...args]=process.argv.slice(2)
const input=args.find(x=>!x.startsWith('--'))
const flag=name=>args.find(x=>x.startsWith('--'+name+'='))?.split('=')[1]
if(!['edit','merge','previous','more','screen','explore'].includes(requested)||!intent?.trim())throw Error('Нужны действие и цель')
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
function seed(){
  const path=realpathSync(root+'/ideas/'+project.id+'.html')
  if(!path.startsWith(root+sep))throw Error('Набор вне проекта')
  return read(path,'utf8')
}
const disk=async file=>{
  if(!index.items.has(file)||!realpathSync(root+'/'+file).startsWith(root+sep))throw Error('Неизвестный путь '+file)
  const src=read(root+'/'+file,'utf8')
  if(await digest(src)!==baseline[file])throw Error('Изменился исходник '+file)
  return src
}
async function verify({file,hash,recipe}){
  if(prepared.get(file)?.hash===hash&&hash)return
  let bytes
  if(recipe&&!index.items.has(file)){
    if(file!==recipe.file||!/^[-\w]+\/edit-[\da-f-]+\.html$/.test(file))throw Error('Неверная локальная версия')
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
  }else bytes=await disk(file)
  if(!hash||await digest(bytes)!==hash)throw Error('Версия изменилась или ещё не загружена · '+file)
}
if(flag('pick')){
  const choices=ctx.workspace?.items||ctx.exploration?.items||ctx.visible
  ctx.visible=flag('pick').split(',').map(i=>choices[Number(i)-1])
}
const visible=action==='explore'?[]:ctx.visible
if(action!=='explore'&&(!visible?.length||visible.some(s=>!s?.width||s.error)))throw Error('Какой экран взять за основу?')
if(action==='merge'&&visible.length!==2)throw Error('Какие два варианта объединить?')
if(!['merge','previous','explore'].includes(action)&&visible.length!==1)throw Error('Изменить левый или правый экран?')
for(const v of visible){
  await verify(v)
  for(const s of v.branch||[])await verify(s)
}
const target=action==='previous'?ctx.previous:visible[0]
if(action==='previous'){
  if(!target||target.file===visible[0].file)throw Error('К какому варианту вернуться?')
  await verify(target)
}
const study=ctx.exploration||ctx.study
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
const request={action,intent,target:target?.file,hash:target?.hash,
  sources:(action==='merge'?visible:target?[target]:[]).map(({file,hash},i)=>({file,hash,role:i?'detail':'base'})),
  ...(['explore','more'].includes(action)?{focus,count,plan:planning(action,focus,count)}:{}),
  root,manifest:await digest(raw),view:ctx,design:system(project),
  explored:[...Array.from(index.items.values(),({file,name,idea,tradeoff,decision,parent})=>({file,name,idea,tradeoff,decision,parent})),
    ...memory]}
request.prepared=[...prepared.values()]
const dir='.studio'
mkdirSync(dir,{recursive:true})
const name=crypto.randomUUID()+'.json'
write(dir+'/'+name,JSON.stringify(request,null,2),{flag:'wx',mode:0o600})
console.log(JSON.stringify({snapshot:'.studio/'+name,action,count:request.count,target:request.target,sources:request.sources}))
