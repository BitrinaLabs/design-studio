export const clamp = (x,min,max) => Math.max(min,Math.min(x,max))
export const filesOf = project => project.rounds.flatMap(r=>r.variants.map(v=>v.file))

// A revision replaces its original on a path. Only an explicit previousScreen
// starts a new step, and outgoing links still refer to the exact version.
export function screenBase(index,file){
  let item=index.items.get(file)
  while(item?.parent&&!item.previousScreen)item=index.items.get(item.parent)
  return item
}

export function indexProject(project) {
  const items = new Map()
  const groups = project.rounds.map(round=>{
    const files = round.variants.map(v=>v.file)
    for (const [i,v] of round.variants.entries()) {
      const w = v.width ?? project.width
      const narrow = v.narrow ?? (project.narrow < w ? project.narrow : undefined)
      items.set(v.file,{number:i+1,...v,group:round.name,w,h:v.height ?? project.height,narrow})
    }
    return {name:round.name,note:round.note,files,key:round.id || files[0]}
  })
  const index={items,groups}
  for(const entry of items.values()){
    const node=screenBase(index,entry.file)||entry
    entry.scenario=node.previousScreen?'screen':project.example||'custom'
    entry.route=entry.route??node.route??(node.previousScreen?undefined:project.route)
  }
  return index
}

export function bounds(rects) {
  if (!rects.length) return null
  const x = Math.min(...rects.map(r=>r.x)), y = Math.min(...rects.map(r=>r.y))
  return {x,y,w:Math.max(...rects.map(r=>r.x+r.w))-x,h:Math.max(...rects.map(r=>r.y+r.h))-y}
}
export const intersects = (a,b,gap=0) => a.x < b.x+b.w+gap && a.x+a.w+gap > b.x &&
  a.y < b.y+b.h+gap && a.y+a.h+gap > b.y
export function layout({items,groups},saved={}) {
  const result = {}, placed = []
  function put(file,x,y) {
    const {w,h}=items.get(file)
    result[file]={x,y}
    placed.push({x,y,w,h})
  }
  for(const [file,pos] of Object.entries(saved)) {
    if(items.has(file) && Number.isFinite(pos?.x) && Number.isFinite(pos.y)) put(file,pos.x,pos.y)
  }
  let top = placed.length ? Math.max(...placed.map(r=>r.y+r.h))+260 : 0
  // Keep the original three rows. Wrap large, fresh boards by section.
  const sections=groups.filter(g=>g.files.some(f=>!items.get(f).parent))
  const columns=placed.length ? 1 : Math.max(1,Math.floor(Math.sqrt(sections.length)))
  let left=0,column=0,bottom=top
  for(const {files} of groups) {
    let x=left,y=top,height=0,count=0,right=left
    for(const file of files) {
      if(result[file]) continue
      const {w,h,parent}=items.get(file)
      if(result[parent]) {
        const p=result[parent]
        const slot = {x:p.x+items.get(parent).w+48,y:p.y,w,h}
        for(;;) {
          const collisions=placed.filter(r=>intersects(slot,r,48))
          if(!collisions.length) break
          slot.y=Math.max(...collisions.map(r=>r.y+r.h))+260
        }
        put(file,slot.x,slot.y)
        continue
      }
      if(count===3){ y+=height+152; x=left; height=count=0 }
      while(placed.some(r=>intersects({x,y,w,h},r,48))) y+=h+260
      put(file,x,y)
      height=Math.max(height,h)
      right=Math.max(right,x+w)
      x+=w+48
      count++
    }
    if(count) {
      bottom=Math.max(bottom,y+height+260)
      left=right+96
      if(++column===columns){column=left=0;top=bottom}
    }
  }
  return result
}
export function fit(rect, width, height, pad, head=0) {
  if (!rect) return null
  const z=Math.min(1,Math.max(1,width-2*pad)/rect.w,Math.max(1,height-2*pad-head)/rect.h)
  return {x:rect.x+rect.w/2,y:rect.y+rect.h/2-head/(2*z),z}
}
// Pointer coordinates are relative to the centre of the unobstructed viewport.
export function zoomAt(c,z,x=0,y=0) {
  return {x:c.x+x*(1/c.z-1/z),y:c.y+y*(1/c.z-1/z),z}
}
export const projectPoint=(r,c,w,h)=>({x:w/2+(r.x-c.x)*c.z,y:h/2+(r.y-c.y)*c.z,w:r.w*c.z,h:r.h*c.z})

export function snap(moving,others,delta,z) {
  const result={...delta}
  for(const [key,length] of [['x','w'],['y','h']]){
    let best=6/z
    for(const a of moving)for(const b of others){
      for(const edge of [0,a[length]])for(const target of [0,b[length]]){
        const d=b[key]+target-(a[key]+edge+delta[key])
        if(Math.abs(d)<best){best=Math.abs(d);result[key]=delta[key]+d}
      }
    }
  }
  return result
}
export const comparisonColumns=width=>width<720?1:width<1080?2:3
