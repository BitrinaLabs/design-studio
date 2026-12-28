import {writeFileSync,mkdirSync} from 'node:fs'
import {join} from 'node:path'
import {inspect,compareChecks,cases} from './board/audit.js'
import {sandbox} from './board/sandbox.js'
import {schema,digest} from './board/design.js'
import {indexProject} from './board/model.js'

export async function launch(profile,args){
  const {chromium}=await import('playwright')
  const executablePath=process.env.STUDIO_CHROMIUM
  if(profile)return chromium.launchPersistentContext(profile,{executablePath,args,reducedMotion:'reduce'})
  return chromium.launch({executablePath,args})
}
// Compare the starting frame and observed responses. Headings, filenames and
// implementation details alone are insufficient evidence of a new approach.
function checkAlternatives(samples,requested,strict,errors){
  for(const [i,[file,frames]] of samples.entries()){
    for(const [other,previous] of samples.slice(0,i)){
      if(!requested.has(file)&&!requested.has(other))continue
      if(frames.length!==previous.length||!frames.every((f,k)=>f.width===previous[k].width))continue
      const sameInteraction=frames.every((f,k)=>f.events===previous[k].events)
      const samePaint=frames.every((f,k)=>f.paint===previous[k].paint)
      const sameLayout=frames.every((f,k)=>f.layout===previous[k].layout)
      if(samePaint&&sameInteraction)errors.push('Повтор экрана и сценария · '+other+' / '+file)
      else if(strict&&sameLayout&&sameInteraction)
        errors.push('Совпадают композиция и действия · '+other+' / '+file+' · измените первый шаг или иерархию')
    }
  }
}
export async function verifyScreens(book,files,only,exploration=new Set(),strict=false,review){
  const browser=await launch()
  const results=new Map()
  try{
    const p=await browser.newPage()
    p.setDefaultTimeout(4500)
    await p.context().setOffline(true)
    const errors=[],proof=[]
    p.on('pageerror',err=>errors.push(err.message))
    for(const project of book.projects){
      const idx=indexProject(project)
      const compare=[...idx.items.keys()].some(f=>exploration.has(f))
      const samples=[]
      for(const v of idx.items.values()){
        if(!compare&&only&&!only.has(v.file))continue
        const parts=schema(v)?.parts||{}
        const checks=[],frames=[]
        for(const width of [v.narrow,v.w].filter(Boolean)){
          const test=async(file)=>{
            await p.setContent('<style>body{margin:0}iframe{display:block;border:0}</style><iframe sandbox="allow-scripts" width="'+width+'" height="'+v.h+'"></iframe>')
            await p.locator('iframe').evaluate((el,html)=>new Promise(resolve=>{el.onload=()=>resolve();el.srcdoc=html}),sandbox(files.get(file)))
            const item=idx.items.get(file)
            const record=review&&file===v.file&&(!only||only.has(file))
            const observe=(compare||record)&&file===v.file
            let paint
            if(observe){
              await p.frames()[1].waitForFunction(()=>document.fonts.status==='loaded')
              const png=await p.locator('iframe').screenshot({animations:'disabled'})
              paint=await digest(png.toString('base64'))
              if(record){
                mkdirSync(review,{recursive:true})
                const index=proof.findIndex(x=>x.file===file)
                const id=index<0?new Set(proof.map(r=>r.file)).size+1:proof[index].id
                const image=id+'-'+width+'.png'
                writeFileSync(join(review,image),png,{flag:'wx'})
                proof.push({id,file,width,image,paint})
              }
            }
            const result=await p.frames()[1].evaluate(inspect,{project:item.scenario,parts:file===v.file?parts:schema(item)?.parts||parts,
              tests:cases[item.scenario],width,route:item.route,values:item.values,observe})
            if(observe){
              const obs=result.observations
              frames.push({width,paint,layout:await digest(JSON.stringify(obs.map(s=>s.shape))),
                events:await digest(JSON.stringify(obs.map(s=>s.actions)))})
            }
            return result
          }
          const after=await test(v.file)
          if(only&&!only.has(v.file))continue
          const base=v.parent?await test(v.parent):after
          const row=compareChecks(width,parts,v.locks||[],base,after)
          if(v.locks?.some(k=>!parts[k]))throw Error('Неизвестная граница · '+v.file)
          checks.push(row)
          for(const issue of row.issues)errors.push(v.file+' '+width+' px · '+issue.text)
        }
        if(compare)samples.push([v.file,frames])
        if(checks.length)results.set(v.file,checks)
      }
      if(compare)checkAlternatives(samples,exploration,strict,errors)
    }
    if(proof.length){
      writeFileSync(join(review,'key.json'),JSON.stringify(proof,null,2),{flag:'wx'})
      const sets=[...new Set(proof.map(r=>r.width))].sort((a,b)=>a-b)
      const rows=sets.map(w=>'<h2>'+w+' px</h2><section>'+proof.filter(r=>r.width===w)
        .map(r=>'<figure><a href="'+r.image+'"><img src="'+r.image+'" alt="Вариант '+r.id+'"></a><figcaption>'+r.id+'</figcaption></figure>')
        .join('')+'</section>').join('')
      writeFileSync(join(review,'index.html'),'<!doctype html><html lang="ru"><meta charset="utf-8"><title>Сравнение без подписей</title><style>body{background:#eee;color:#222;font:14px system-ui;margin:28px}section{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,328px),1fr));gap:18px}figure{margin:0}img{width:100%;border-radius:8px}figcaption{text-align:center;padding:8px;font-variant-numeric:tabular-nums}</style>'+rows+'</html>',{flag:'wx'})
      console.log('Сравнение без подписей · '+join(review,'index.html'))
    }
    if(errors.length)throw Error(errors.join('\n'))
    return results
  }finally{await browser.close()}
}
