import {readFileSync,realpathSync,renameSync,writeFileSync,unlinkSync} from 'node:fs'
import {sep,join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {engine,examples,openWorkspace} from './workspace.mjs'
import {validate,validateHTML} from './board/manifest.js'
import {digest,schema,sourceVersions} from './board/design.js'
import {verifyScreens} from './browser-check.mjs'
import {readKit,makeDirection,variants} from './board/directions.js'

const demo=process.cwd()===realpathSync(engine)
const dir=demo?examples:openWorkspace().dir
const root=pathToFileURL(join(dir,'board')+sep),current=new URL('board.json',root)
const lock=join(dir,'published.json')
const get=f=>readFileSync(f,'utf8')
function snapshot(book){
  const actual=new Set(),files=new Map(),base=realpathSync(root)+sep
  for(const f of validate(book)){
    const path=realpathSync(new URL(f,root))
    if(!path.startsWith(base)||actual.has(path))throw Error('Файл вне доски или повтор · '+f)
    actual.add(path)
    const code=get(path)
    validateHTML(code,f)
    files.set(f,code)
  }
  return files
}
function additions(old,book){
  for(const [i,p] of old.projects.entries()){
    const target=book.projects[i]
    if(target?.id!==p.id)throw Error('Пропал проект или изменён порядок · '+p.id)
    for(const [j,{variants,...metadata}] of p.rounds.entries()){
      const {variants:items,...next}=target.rounds[j]||{}
      if(JSON.stringify(next)!==JSON.stringify(metadata))throw Error('Конфликт серии · '+metadata.name)
      for(const [k,v] of variants.entries()){
        const copy=items[k]
        if(copy?.file!==v.file)throw Error('Пропал исходный путь или изменён порядок · '+v.file)
        if(JSON.stringify(copy)!==JSON.stringify(v))throw Error('Изменена опубликованная версия · '+v.file)
      }
    }
    for(const k of Object.keys(p).filter(k=>k!=='rounds'))if(JSON.stringify(p[k])!==JSON.stringify(target[k]))
      throw Error('Конфликт метаданных · '+p.id+' · '+k)
  }
}
try{
  const args=process.argv.slice(2)
  const candidate=args.find(a=>!a.startsWith('--'))
  const request=args.find(a=>a.startsWith('--task='))?.slice(7)
  const review=args.includes('--review')?join(dir,'.studio','review-'+crypto.randomUUID()):null
  const publish=args.includes('--publish')
  if(demo&&(candidate||review||publish))throw Error('Для работы с проектами запустите design-studio check в подключённом проекте.')
  if(publish&&!candidate)throw Error('Нет кандидата')
  const original=get(current),published=JSON.parse(original)
  const book=candidate?JSON.parse(get(candidate)):published
  const files=snapshot(book),old=validate(published)
  if(candidate)additions(published,book)
  for(const project of book.projects){
    let kit
    if(project.ideasHash){
      const path=realpathSync(new URL('ideas/'+project.id+'.html',root))
      if(!path.startsWith(realpathSync(root)+sep))throw Error('Идеи вне проекта')
      kit=await readKit(project,get(path))
    }
    const first=project.rounds[0],series=first?.exploration
    if(series&&(kit||series.count!==undefined)&&!published.projects.some(p=>p.id===project.id)){
      const keys=kit&&variants(kit),{count=keys?.length,files:list}=series
      if(count!==first.variants.length||count!==list.length||keys&&count!==keys.length)
        throw Error('Первая серия · ожидается '+count+', в серии '+first.variants.length+', в галерее '+list.length+(keys?', в первом слое '+keys.length:''))
      if(first.variants.some((v,i)=>v.file!==list[i]||v.recipe?.key!==keys?.[i]))
        throw Error('Первая серия · сверьте состав и порядок с галереей и исходником идей')
    }
    if(!kit)continue
    for(const v of project.rounds.flatMap(r=>r.variants).filter(v=>v.recipe?.renderer===4)){
      const source=await makeDirection(kit,v.recipe.key)
      if(source.file!==v.file||files.get(v.file)!==source.html)throw Error('Идея не совпадает с опубликованным вариантом · '+v.file)
    }
  }
  const hashes=Object.fromEntries(await Promise.all([...files].map(async([f,html])=>[f,await digest(html)])))
  const baseline=get(lock),expected=JSON.parse(baseline)
  const changed=Object.keys(expected).filter(f=>hashes[f]!==expected[f])
  const added=new Set([...files.keys()].filter(f=>!old.has(f)))
  const exploration=new Set()
  let strict=false
  let link
  for(const p of book.projects)for(const r of p.rounds){
    const batch=r.variants.filter(v=>added.has(v.file))
    if(batch.length>1){
      for(const v of batch)exploration.add(v.file)
      if(r.exploration?.focus==='open')strict=true
    }
  }
  if(request){
    const task=JSON.parse(get(request))
    if(task.root!==realpathSync(root)||task.manifest!==await digest(original))
      throw Error('Снимок относится к другой копии или редакции доски')
    const target=book.projects.find(p=>p.id===task.view.project)
    if(!target||!['edit','merge','screen','more','explore'].includes(task.action))throw Error('Нет задачи на изменение проекта')
    const series=['more','explore'].includes(task.action)
    const entries=target.rounds.flatMap(r=>r.variants).filter(v=>added.has(v.file))
    const versions=task.view.visible.flatMap(sourceVersions)
    const results=entries.filter(v=>{
      const restored=versions.find(a=>a.recipe&&a.file===v.file&&a.hash===hashes[v.file])
      for(const s of restored?.sources||[])if(s.role==='detail'&&
        !v.sources?.some(x=>x.role==='detail'&&x.file===s.file&&x.hash===s.hash&&x.note===s.note))
        throw Error('Изменился источник детали · '+s.file)
      return !restored
    })
    if(entries.length!==added.size||results.length!==(series?(task.count??3):1))throw Error('Проверьте состав задачи')
    if(series){
      strict=task.focus!=='style'
      for(const v of results)exploration.add(v.file)
      const group=target.rounds.find(r=>results.every(v=>r.variants.includes(v)))
      if(!group||group.variants.some(v=>old.has(v.file)))throw Error('Сохраните идеи вместе в новой серии')
      group.exploration={files:results.map(v=>v.file),focus:task.focus||'open',base:task.target}
      link=task.view.origin+'/#'+target.id+':ideas/series/'+results[0].file
    }
    const ideas=new Set()
    for(const v of results){
      if((task.action==='screen'?v.previousScreen:v.parent)!==task.target)throw Error('Адресат не совпадает с принятой задачей')
      if(task.sources.some(s=>hashes[s.file]!==s.hash||task.action!=='screen'&&
        !v.sources?.some(x=>x.file===s.file&&x.hash===s.hash&&x.role===s.role)))throw Error('Изменились источники задачи')
      if(task.requireDetailNote){
        const missing=v.sources.find(s=>s.role==='detail'&&!/\p{L}/u.test(s.note||''))
        if(missing)throw Error('В sources[].note укажите, какую деталь перенесли из '+missing.file)
      }
      if(!['screen','explore'].includes(task.action)&&task.view.visible[0]?.locks?.some(k=>!v.locks?.includes(k)))
        throw Error('Не перенесены закрепления основы')
      const {approach,reason,facts}=v.decision||{}
      if(![approach,reason,facts,v.tradeoff].every(s=>typeof s==='string'&&s.trim()))throw Error('Опишите подход, причины, данные и компромисс')
      const key=approach.trim().toLowerCase()
      if(ideas.has(key)||series&&task.explored.some(x=>[x.name,x.idea,x.decision?.approach].some(s=>s?.trim().toLowerCase()===key)))
        throw Error('Подход уже исследован · '+approach)
      ideas.add(key)
    }
  }
  for(const p of book.projects)for(const r of p.rounds)for(const v of r.variants){
    for(const s of [{file:v.root,hash:v.rootHash},...(v.sources||[]),{file:v.file,hash:v.hash}]){
      if(s.hash!==undefined&&hashes[s.file]!==s.hash)throw Error('Неверный хеш · '+s.file)
    }
    if(added.has(v.file)){
      if(Object.keys(hashes).some(f=>f!==v.file&&hashes[f]===hashes[v.file]))throw Error('Точная копия существующего экрана · '+v.file)
      if(v.locks?.length){
        const base=p.rounds.flatMap(r=>r.variants).find(item=>item.file===v.parent)
        if(!base||v.locks.some(k=>schema(v)?.parts[k]?.selector!==schema(base)?.parts[k]?.selector))
          throw Error('Закреплённая область не совпадает с основой · '+v.file)
      }
      if(v.previousScreen&&!v.route)throw Error('Сценарий следующего шага не проверен · '+v.file)
    }
  }
  const subset=args.includes('--browser')||!candidate&&review?null:new Set([...added,...changed.filter(f=>files.has(f))])
  let results
  try{
    if(!subset||subset.size)results=await verifyScreens(book,files,subset,exploration,strict,review)
  }catch(e){if(changed.length)e.message+='\nИзменён исходник · '+changed.join(', ');throw e}
  if(changed.length)throw Error('Изменён или удалён исходник · '+changed.join(', '))
  if(candidate&&[...old].some(f=>!expected[f]))throw Error('Есть исходники без снимка. Сначала сверьте опубликованные файлы.')
  if(publish){
    for(const p of book.projects)for(const r of p.rounds)for(const v of r.variants)if(added.has(v.file)){
      v.checks=results.get(v.file)
      if(v.locks?.length&&v.checks.some(c=>c.coverage.includes('замки сопоставлены только на старте')))throw Error('Для замков нужна сопоставимая проверка после действия · '+v.file)
      if(v.checks.some(c=>c.coverage.includes('Сценарий не проверен')))throw Error('Нужен проверяемый маршрут · '+v.file)
    }
    const mutex=join(dir,'.publishing')
    writeFileSync(mutex,String(process.pid),{flag:'wx'})
    try{
      for(const [f,html] of snapshot(book))if(html!==files.get(f))throw Error('Изменился файл · '+f)
      const next=join(dir,'candidate-'+crypto.randomUUID()+'.json')
      const stamp=join(dir,'snapshot-'+crypto.randomUUID()+'.json')
      writeFileSync(next,JSON.stringify(book,null,2)+'\n',{flag:'wx'})
      writeFileSync(stamp,JSON.stringify(hashes,null,2)+'\n',{flag:'wx'})
      if(get(current)!==original||get(lock)!==baseline)throw Error('Манифест изменился во время проверки')
      renameSync(next,current)
      renameSync(stamp,lock)
    }finally{unlinkSync(mutex)}
  }
  for(const [f,rows] of results||[])for(const row of rows)console.log(f,row.width,row.coverage)
  console.log('Проекты — '+book.projects.length+'. Проверены файлы макетов — '+files.size+'. В браузере — '+(results?.size||0)+'.')
  if(publish&&link)console.log('Открыть серию · '+link)
}catch(error){
  console.error('Проверка не пройдена. '+error.message)
  process.exitCode=1
}
