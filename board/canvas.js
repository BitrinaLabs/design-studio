import {layout,intersects} from './model.js'

// The artboards scale, their labels stay in CSS pixels. Try whole series on
// each line before wrapping variants. A manual move always takes precedence.
export function arrangeSeries({items,groups},width,height){
  if(!items.size)return {}
  const frames=[...items.values()]
  const w=Math.max(...frames.map(v=>v.w)),h=Math.max(...frames.map(v=>v.h))
  const gap=width<540?12:22
  let best
  for(let cols=1;cols<=items.size;cols++){
    const lines=[]
    for(const {files} of groups){
      const span=Math.min(cols,files.length)
      let line=lines.find(r=>r.used+span<=cols)
      if(!line){
        line={used:0,width:0,rows:Math.ceil(files.length/span),blocks:[]}
        lines.push(line)
      }
      const tracks=Array(span).fill(0)
      files.forEach((f,i)=>{tracks[i%span]=Math.max(tracks[i%span],items.get(f).w)})
      line.blocks.push({files,tracks})
      line.width+=tracks.reduce((sum,size)=>sum+size,0)
      line.used+=span
    }
    const rows=lines.reduce((n,r)=>n+r.rows,0)
    const horizontal=Math.min(...lines.map(r=>(width-(r.used-1)*gap)/r.width))
    const scale=(series,wrap)=>Math.min(1,horizontal,
      (height-(lines.length-1)*series-(rows-lines.length)*wrap)/(h*rows))
    let z=scale(84,40),series=84,wrap=40
    if(w*z<75||h*z<62){
      series=46
      wrap=18
      z=Math.min(scale(series,wrap),Math.max(74/w,61/h))
    }
    if(z>0&&(!best||best.z<z))best={z,lines,series,wrap}
    if(z===1)break
  }
  if(!best)return layout({items,groups})
  const {z,lines,series,wrap}=best
  const extent=line=>line.width+(line.used-1)*gap/z
  const widest=Math.max(...lines.map(extent))
  const positions={}
  let top=0
  for(const line of lines){
    let x=(widest-extent(line))/2
    for(const {files,tracks} of line.blocks){
      const starts=tracks.map(size=>{
        const left=x
        x+=size+gap/z
        return left
      })
      files.forEach((f,i)=>{
        positions[f]={x:starts[i%tracks.length],y:top+Math.floor(i/tracks.length)*(h+wrap/z)}
      })
    }
    top+=line.rows*h+((line.rows-1)*wrap+series)/z
  }
  return positions
}

// Show the same edges the existing snap calculation brought together.
export function alignment(moving,others){
  const axes=[]
  for(const [key,len] of [['x','w'],['y','h']]){
    const edges=rects=>rects.flatMap(r=>[r[key],r[key]+r[len]])
    const targets=edges(others)
    axes.push(edges(moving).find(a=>targets.some(b=>Math.abs(a-b)<.05)))
  }
  return axes
}

// Keep the existing coordinates. Search outwards from the source for a
// free horizontal run so a continuation doesn't split the original series.
export function placeBatch(index,positions,files,base){
  const origin=positions[base]
  if(!origin)return layout(index,positions)
  const {w,h}=index.items.get(base)
  const occupied=Object.entries(positions).flatMap(([f,p])=>index.items.has(f)?[{...index.items.get(f),...p}]:[])
  const width=files.reduce((sum,f)=>sum+index.items.get(f).w+48,-48)
  const height=Math.max(...files.map(f=>index.items.get(f).h))
  const slot={x:origin.x+w+48,y:origin.y,w:width,h:height}
  if(occupied.some(r=>intersects(slot,r,48))){
    slot.x=origin.x
    slot.y=origin.y+h+140
    for(;;){
      const hits=occupied.filter(r=>intersects(slot,r,80))
      if(!hits.length)break
      slot.y=Math.max(...hits.map(r=>r.y+r.h))+140
    }
  }
  const next={...positions}
  for(const file of files){
    next[file]={x:slot.x,y:slot.y}
    slot.x+=index.items.get(file).w+48
  }
  return next
}
