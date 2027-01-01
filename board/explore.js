import {read,sandbox} from './frames.js'
import {digest} from './design.js'
import {readKit,variants,resolve,makeDirection,ideaSummary,anotherRound} from './directions.js'
import {probe,compareChecks} from './audit.js'

const generated=key=>!!key&&!key.includes('/')
export async function collection(project,data){
  const res=await fetch('ideas/'+project.id+'.html',{cache:'no-store'})
  const saved=data.exploration
  if(!res.ok&&(res.status!==404||project.ideasHash||saved.kitHash))throw Error('Не удалось прочитать идеи проекта')
  const kit=res.ok?await readKit(project,await res.text()):null
  const layers=kit?.layers||[]
  if(saved.kitHash&&saved.kitHash!==kit?.hash){
    saved.archive={...saved}
    saved.current={}
    for(const key of ['pins','excluded','history','seen'])saved[key]=(saved[key]||[]).filter(k=>!generated(k))
  }
  saved.kitHash=kit?.hash
  const pins=saved.pins??=[],excluded=saved.excluded??=[],history=saved.history??=[],seen=saved.seen??=[]
  const page=saved.current??={}
  const key=v=>kit&&v.recipe?.renderer===4&&v.recipe.kitHash===kit.hash?v.recipe.key:v.file
  const summarize=k=>generated(k)?{...ideaSummary(kit,k),name:resolve(kit,k).map(row=>row[1]).join(' · ')}:{file:k}
  const cache=new Map()
  const base=()=>page.path?.at(-1)?.key
  function reset(){
    Object.assign(page,{kind:kit?'grid':'project',axis:0,path:[],batches:[],mix:[],focus:'',pair:'',incoming:[]})
  }
  if(!page.kind)reset()
  if(page.kind==='saved')page.kind='favorites'
  function route(target,project){
    const [,direct,...args]=target.split('/')
    if(direct==='favorites')page.kind='favorites'
    else if(direct==='all'||!direct&&page.kind==='project')reset()
    else if(direct==='series'){
      const r=project.rounds.find(r=>r.variants.some(v=>v.file===args.join('/')))
      if(!r)throw Error('Серия отсутствует в текущем проекте')
      page.kind='new'
      page.incoming=r.exploration?.files||r.variants.map(v=>v.file)
    }else if(direct&&kit){
      resolve(kit,direct)
      if(page.focus!==direct){
        reset()
        if(!variants(kit).includes(direct)){
          page.path=[{key:direct,axis:0,kind:'grid'}]
          page.axis=layers.length>1?1:0
        }
      }
      page.focus=direct
    }
  }
  function develop(v,number){
    const k=key(v)
    page.path.push({key:k,number,axis:page.axis,batches:page.batches,kind:page.kind})
    page.batches=[]
    if(!history.includes(k))history.push(k)
    page.axis=generated(k)?Math.min(page.kind==='grid'?page.axis+1:1,layers.length-1):0
    page.kind='grid'
    page.focus=k
  }
  function back(){
    if(page.kind!=='grid'){reset();return}
    if(page.batches.length){page.batches.pop();return}
    const last=page.path.pop()
    if(last)Object.assign(page,{axis:last.axis,kind:last.kind,focus:last.key,batches:last.batches||[]})
  }
  function batch(){
    const keys=anotherRound(kit,base(),page.axis,{seen,pins:pins.filter(generated),excluded:excluded.filter(generated)})
    if(!keys.length)throw Error('Сочетания закончились. Новые решения можно попросить в чате.')
    page.batches.push(keys)
    page.focus=''
  }
  function blend(mix){
    const keys=pins.filter(generated)
    page.mix=mix||layers.map((_,i)=>keys[i%keys.length])
    page.focus=page.mix.map((k,i)=>k.split('.')[i]).join('.')
    page.kind='mix'
  }
  function choices(){
    switch(page.kind){
      case 'favorites':return [...pins,...data.stars]
      case 'hidden':return excluded
      case 'history':return history.toReversed()
      case 'new':return page.incoming
      case 'mix':return [page.focus]
      case 'project':return []
    }
    const list=page.batches.at(-1)||variants(kit,base(),page.axis)
    return (base()?[base(),...list]:list).filter(k=>k===base()||!excluded.includes(k))
  }
  async function entries(){
    return Promise.all(choices().map(async(k,i)=>{
      if(!generated(k))return k
      if(!cache.has(k)){
        const v=await makeDirection(kit,k)
        const [width,height]=kit.preview||[project.width,project.height]
        const number=variants(kit).indexOf(k)+1||i+1
        const title=resolve(kit,k)[page.axis]?.[1]
        cache.set(k,{...v,width,height,number,title})
      }
      if(!seen.includes(k))seen.push(k)
      return cache.get(k)
    }))
  }
  function snapshot(){
    return {screen:page.kind,kitHash:kit?.hash,layers:layers.map(l=>l.title),axis:layers[page.axis]?.title,
      path:page.path.map(p=>({...summarize(p.key),number:p.number})),pins:pins.map(summarize),
      rejected:excluded.map(summarize),history:history.map(summarize),seen,
      blend:page.kind==='mix'?page.mix.map((k,i)=>({from:summarize(k),part:layers[i].title})):undefined}
  }
  async function keep(v,prefs){
    if(await digest(await read('ideas/'+project.id+'.html'))!==kit.hash)throw Error('Набор обновился. Сверьте исходник.')
    const checks=[]
    for(const size of [v.narrow,v.w].filter(Boolean)){
      const res=await probe(v.html,v,project.example,sandbox,size)
      if(res.errors.length)throw Error(size+' px · '+res.errors.join(' · '))
      checks.push(compareChecks(size,v.editable?.parts||{},[],res,res))
    }
    const trace={chosen:page.path.map(p=>summarize(p.key)),parts:ideaSummary(kit,key(v)).parts,
      blend:page.kind==='mix'?page.mix.map((from,i)=>({from,layer:layers[i].title})):[]}
    return prefs.add({...cache.get(key(v)),trace,checks})
  }
  return {kit,page,entries,key,base,reset,route,develop,back,batch,blend,snapshot,keep,pins,excluded,history,
    choices:()=>pins.filter(generated),generated:v=>generated(key(v))}
}
