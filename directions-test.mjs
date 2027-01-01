import {readFileSync as read,writeFileSync as write,mkdirSync} from 'node:fs'
import {strict as assert} from 'node:assert'
import {launch,responseDigest} from './browser-check.mjs'
import {readKit,variants,makeDirection,recoverDirection} from './board/directions.js'
import {sandbox} from './board/sandbox.js'
import {inspect,cases} from './board/audit.js'
import {validateHTML} from './board/manifest.js'
import {digest} from './board/design.js'

const [projectId='film',dir,run='branch']=process.argv.slice(2)
const project=JSON.parse(read('board/board.json')).projects.find(p=>p.id===projectId)
const kit=await readKit(project,read('board/ideas/'+projectId+'.html','utf8'))
const basis=variants(kit)
const plans=new Set(basis)
if(run==='all'){
  let all=['']
  for(const layer of kit.layers)all=all.flatMap(key=>layer.items.map(([id])=>[key,id].filter(Boolean).join('.')))
  for(const k of all)plans.add(k)
}else if(run!=='initial'){
  for(const key of basis)for(let i=1;i<kit.layers.length;i++)for(const child of variants(kit,key,i))plans.add(child)
}
if(dir)mkdirSync(dir,{recursive:true})
const b=await launch(), fail=[],stats=[],paint=new Set(),examples=new Set()
try{
 const p=await b.newPage({viewport:{width:Math.max(project.width,960)+16,height:project.height+16},reducedMotion:'reduce'})
 p.setDefaultTimeout(7500)
 await p.context().setOffline(true)
 let current
 p.on('pageerror',err=>fail.push([current,err.message]))
 const keys=[...plans]
 for(const [index,key] of keys.entries()){
   const v=await makeDirection(kit,key)
   current=key
   if(basis.includes(key)){
     validateHTML(v.html,v.file)
     assert.equal((await recoverDirection(project,kit.source,v.recipe)).html,v.html)
   }
   for(const width of [...new Set([project.narrow,project.width].filter(Boolean))]){
     await p.setContent('<style>*{margin:0;border:0}</style><iframe sandbox="allow-scripts" width="'+width+'" height="'+project.height+'"></iframe>')
     const frame=p.locator('iframe')
     await frame.evaluate((f,src)=>new Promise(ok=>{f.onload=ok;f.srcdoc=src}),sandbox(v.html))
     const inner=p.frames()[1]
     const initial=await inner.evaluate(async()=>{
       await document.fonts.ready
       const rect=n=>n.getBoundingClientRect()
       const controls=[...document.querySelectorAll('button,input,select,h1,h2,.hero,.copy,.visual')].filter(n=>n.getClientRects().length)
       const cropped=controls.filter(n=>rect(n).left< -1||rect(n).right>innerWidth+1||n.scrollWidth>n.clientWidth+2&&getComputedStyle(n).overflowX==='hidden')
       return {height:document.documentElement.scrollHeight,cropped:cropped.map(n=>n.id||n.className||n.innerText.slice(0,40))}
     })
     if(initial.cropped.length)fail.push([key,width,'обрезка',initial.cropped])
     let hash
     if(basis.includes(key)){
       const png=await frame.screenshot({animations:'disabled'})
       hash=await digest(png.toString('base64'))
       paint.add(hash)
       if(dir)write(dir+'/'+projectId+'-'+key.split('.')[0]+'-'+width+'.png',png)
     }
     const result=await inner.evaluate(inspect,{project:project.example,width,parts:kit.editable?.parts||{},tests:cases[project.example],route:v.route,observe:!!hash})
     if(hash){
       const example=hash+await responseDigest(result.observations)
       if(examples.has(example))fail.push([key,width,'одинаковый снимок и сценарий'])
       examples.add(example)
     }
     if(result.errors.length)fail.push([key,width,...result.errors])
     if(result.coverage.includes('Сценарий не проверен'))fail.push([key,width,result.coverage])
     stats.push({key,width,height:initial.height,coverage:result.coverage})
   }
   if((index+1)%24===0)console.log(projectId,index+1,'/',plans.size,'errors',fail.length)
 }
}finally{await b.close()}
if(dir)write(dir+'/'+projectId+'-'+run+'.json',JSON.stringify({fail,stats},null,2))
console.log('Проверено',projectId,plans.size,'сочетаний,',stats.length,'прохождений,',paint.size,'уникальных снимков,',fail.length,'ошибок')
if(fail.length){console.error(fail.slice(0,15));process.exitCode=1}
