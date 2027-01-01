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
// Both publication and the full combination sweep compare what happens
// after each interaction, excluding headings and other unchanged copy.
export function responseDigest(observations){
  const initial=new Set(observations[0].text)
  return digest(JSON.stringify(observations.map(s=>[s.actions,s.text.filter(t=>!initial.has(t))])))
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
function reviewPage(proof,files){
  const ids=[...new Set(proof.map(r=>r.id))]
  const widths=[...new Set(proof.map(r=>r.width))].sort((a,b)=>a-b)
  const rows=widths.map(w=>{
    const items=proof.filter(r=>r.width===w)
    const screens=items.map(({file,id,height,image})=>{
      const source=sandbox(files.get(file)).replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;')
      return `<figure class="v${id}">
        <figcaption>Вариант ${id}</figcaption>
        <div style="aspect-ratio:${w}/${height}">
          <iframe title="Вариант ${id}" sandbox="allow-scripts" width="${w}" height="${height}" srcdoc="${source}"></iframe>
          <a href="${image}"><img src="${image}" alt="Начальный снимок варианта ${id}"></a>
        </div></figure>`
    })
    return `<article class="${items.map(r=>'v'+r.id).join(' ')}"><h2>${w} px</h2>
      <section style="--width:${w}px">${screens.join('')}</section></article>`
  })
  return `<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
    <meta http-equiv="Content-Security-Policy" content="frame-src 'none'; connect-src 'none'; base-uri 'none'; form-action 'none'">
    <title>Сравнение без подписей</title>
    <style>
    body{background:#f3f3f3;color:#242424;font:14px system-ui;margin:0 clamp(12px,2vw,28px) 28px}
    header{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;position:sticky;top:0;z-index:1;background:#f3f3f3;padding:10px 0}
    h1{font-size:19px;margin:0}h2{font-size:16px;margin:16px 0 0}figcaption{padding:8px 0}
    section{display:flex;flex-wrap:wrap;justify-content:center;gap:16px}
    figure{container-type:inline-size;margin:0;flex:1 1 clamp(312px,var(--width) / 2,500px);max-width:min(100%,var(--width))}
    label{display:inline-flex;align-items:center;gap:6px;min-height:36px;cursor:pointer}input{margin:0}
    fieldset{display:flex;flex-wrap:wrap;column-gap:18px;border:0;padding:0;margin:0;min-width:0}legend{padding:0;color:#555}
    body:has(fieldset :checked) :is(figure,article){display:none}
    ${ids.map(id=>'body:has(#pick'+id+':checked) .v'+id).join(',')}{display:block}
    figure div{overflow:hidden;background:white}iframe{display:block;border:0;transform-origin:top left;transform:scale(calc(100cqw / var(--width)))}
    img{display:block;width:100%}body:not(:has(#shots:checked)) a,body:has(#shots:checked) iframe{display:none}
    </style>
    <header><h1>Сравнение без подписей</h1><label><input id="shots" type="checkbox"> Начальные снимки</label></header>
    <fieldset><legend>Отметьте варианты для сравнения на всех ширинах. Без отметок видны все.</legend>
    ${ids.map(id=>'<label><input type="checkbox" id="pick'+id+'"> '+id+'</label>').join('')}</fieldset>
    ${rows.join('')}</html>`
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
                proof.push({id,file,width,height:v.h,image,paint})
              }
            }
            const result=await p.frames()[1].evaluate(inspect,{project:item.scenario,parts:file===v.file?parts:schema(item)?.parts||parts,
              tests:cases[item.scenario],width,route:item.route,values:item.values,observe})
            if(observe){
              const obs=result.observations
              frames.push({width,paint,layout:await digest(JSON.stringify(obs.map(s=>s.shape))),
                events:await responseDigest(obs)})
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
      writeFileSync(join(review,'index.html'),reviewPage(proof,files),{flag:'wx'})
      console.log('Сравнение без подписей · '+join(review,'index.html'))
    }
    if(errors.length)throw Error(errors.join('\n'))
    return results
  }finally{await browser.close()}
}
