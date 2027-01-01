export const $=id=>document.getElementById(id)
const paths={
  pointer:'M4 3l16 8-7 2-2 7z',hand:'M6 13V6a1.5 1.5 0 0 1 3 0v5-7a1.5 1.5 0 0 1 3 0v7-6a1.5 1.5 0 0 1 3 0v6-4a1.5 1.5 0 0 1 3 0v8c0 8-9 9-12 4l-4-6q0-3 3-1l1 1',
  settings:'M3 7h3m5 0h10M3 17h10m5 0h3M6 7a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0m7 10a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0',
  comment:'M21 11a9 9 0 0 1-9 9H3l1.5-4A9 9 0 1 1 21 11z',
  download:'M4 20h16M12 3v12m-5-5 5 5 5-5',
  arrange:'M4 3v18M20 3v18M8 6h8v4H8zM8 14h8v4H8z',
  swap:'M4 8h16l-4-4M20 16H4l4 4',
  left:'M15 5l-7 7 7 7',
  right:'M9 5l7 7-7 7',
  brief:'M6 3h12q2 0 2 2v14q0 2-2 2H6q-2 0-2-2V5q0-2 2-2M8 8h8M8 12h8M8 16h4',
  grip:'M9 5v.1M15 5v.1M9 12v.1M15 12v.1M9 19v.1M15 19v.1',
  heart:'M12 20.3 4 12.6C-1 7.6 5.4 0 11 5.4l1 1 1-1C18.6 0 25 7.6 20 12.6Z',
  fork:'M5 19 19 5M6 5h13v13',
  branch:'M6 20v-9m0 4c6 0 12-1.6 12-8M9 5a3 3 0 1 0-6 0 3 3 0 1 0 6 0m12 0a3 3 0 1 0-6 0 3 3 0 1 0 6 0',
  split:'M5 4h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V6q0-2 2-2M12 4v16',
  grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  edit:'M4 20l5-1L21 7l-4-4L5 15zM14 6l4 4',
  down:'M6 9l6 6 6-6',
  search:'M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0M16 16l5 5',
  undo:'M9 5l-6 6 6 6M3 11h11q7 0 7 8',
  redo:'M15 5l6 6-6 6M21 11H10q-7 0-7 8',
  help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 4 3q-1 .5-1 2M12 17v.2',
  plus:'M5 12h14M12 5v14',minus:'M5 12h14',close:'M5 5l14 14M19 5L5 19',
  fit:'M3 9V4h5m8 0h5v5M3 15v5h5m8 0h5v-5',
  panel:'M3 4h18v16H3zM9 4v16',
  stack:'M2 8l10-5 10 5-10 5zM2 12l10 5 10-5M2 16l10 5 10-5',
  target:'M5 12a7 7 0 1 1 14 0 7 7 0 1 1-14 0M12 2v5m0 10v5M2 12h5m10 0h5',
  back:'M10 5l-7 7 7 7M3 12h18',play:'M6 4l13 8-13 8z',
  more:'M5 12h.2M12 12h.2M19 12h.2',frame:'M5 3h14v18H5z',
  check:'M4 13l5 5L20 6',code:'M7 6l-6 6 6 6m10-12 6 6-6 6M14 4l-4 16',
  mark:'M21 11a9 9 0 0 1-9 9H3l1.5-4A9 9 0 1 1 21 11zM8 11h8M12 7v8'
}
export function icon(btn,name=btn.dataset.icon) {
  if(btn.tagName==='BUTTON'&&!btn.textContent&&!btn.childElementCount)btn.classList.add('iconOnly')
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
  svg.setAttribute('viewBox','0 0 24 24')
  svg.setAttribute('aria-hidden','true')
  const path=document.createElementNS(svg.namespaceURI,'path')
  path.setAttribute('d',paths[name])
  svg.append(path)
  btn.dataset.icon=name
  btn.prepend(svg)
  if(btn.title) btn.setAttribute('aria-label',btn.title)
}
export function button(parent,text,click,cls='',symbol,title=''){
  const b=document.createElement('button')
  b.textContent=text
  b.title=title
  b.className=cls
  if(symbol) icon(b,symbol)
  b.onclick=click
  parent.append(b)
  return b
}
export function pressed(b,on){b.setAttribute('aria-pressed',String(!!on))}
export function node(root,tag,text='',cls=''){
  const n=document.createElement(tag)
  n.textContent=text
  n.className=cls
  root.append(n)
  return n
}
export function select(root,title,options,value,change){
  const el=node(root,'select')
  el.setAttribute('aria-label',title)
  for(const [k,v] of Object.entries(options))el.add(new Option(v,k))
  el.value=value
  el.onchange=()=>change(el.value)
  return el
}
export function field(root,title,value,change,placeholder=''){
  const label=node(root,'label',title)
  const el=node(label,'input')
  el.value=value??''
  el.placeholder=placeholder
  el.oninput=()=>change(el.value)
  return el
}
export function tick(root,text,checked,change){
  const label=node(root,'label','','toggle')
  const el=node(label,'input')
  el.type='checkbox'
  el.checked=checked
  el.onchange=()=>change(el.checked)
  label.append(text)
  return el
}
document.querySelectorAll('[data-icon]').forEach(b=>icon(b))
for(const b of document.querySelectorAll('[data-close]')) b.onclick=()=>b.closest('dialog').close()
$('info').onclick=()=>$('guide').showModal()
