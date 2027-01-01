import {kits,properties,schema} from './design.js'

function check(ok,message) {
  if(!ok) throw Error(message)
}
const text=s=>typeof s==='string' && s.trim()
const dimension=n=>Number.isSafeInteger(n) && n>0
export function validateRoute(steps){
  if(steps===undefined)return
  check(Array.isArray(steps)&&steps.length&&steps.every(s=>text(s?.name)&&text(s.click)&&
    (text(s.text)||text(s.disabled))&&(!s.within||text(s.within))),'Нужны шаги с действием и ожидаемым результатом')
  const goals=new Set()
  for(const {goal,shows} of steps){
    if(goal!==undefined){
      check(text(goal)&&/^[a-z][a-z0-9_-]*$/.test(goal)&&!goals.has(goal),'Нужен уникальный ключ результата в маршруте')
      goals.add(goal)
    }
    if(shows!==undefined)check(goal&&Array.isArray(shows)&&shows.length&&shows.every(s=>text(s?.within)&&text(s.text)),
      'Для проверки результата укажите область и видимый текст')
  }
}
export function validateLayers(editable,file){
  const {focus,parts,states,steps}=editable
  check(parts&&Object.hasOwn(parts,focus)&&Array.isArray(states)&&states.length&&states.every(text)&&
    Object.values(parts).every(p=>text(p.name)&&text(p.selector)&&Array.isArray(p.fields)&&p.fields.every(k=>Object.hasOwn(properties,k))),
    file+' · проверь описание редактора')
  if(states.length>1)check(Array.isArray(steps)&&steps.length===states.length&&steps.every(row=>Array.isArray(row)&&row.every(text)),
    file+' · нужны шаги для каждого состояния')
  for(const [id,p] of Object.entries(parts)){
    const seen=new Set([id])
    for(let k=p.parent;k!==undefined;k=parts[k].parent){
      check(Object.hasOwn(parts,k)&&!seen.has(k),file+' · неверная вложенность слоёв')
      seen.add(k)
    }
    const movable=p.fields.filter(k=>['left','top','order'].includes(k))
    check(!p.move&&!movable.length||p.move==='free'&&movable.length===2&&movable.includes('left')&&movable.includes('top')||
      p.move==='row'&&p.parent&&movable.length===1&&movable[0]==='order',file+' · проверьте перемещение слоя '+id)
  }
}
export function validate(book) {
  check(Array.isArray(book?.projects),'Нужен список проектов')
  if(!book.projects.length && book.active===null)return new Set()
  const ids=new Set(),paths=new Set()
  for(const p of book.projects){
    const {id,title,brief,rounds}=p
    validateRoute(p.route)
    check(text(id) && /^[a-z0-9_-]+$/.test(id) && !ids.has(id),'Неверный или повторный id проекта '+id)
    ids.add(id)
    check(text(title) && text(brief) && dimension(p.width) && dimension(p.height),id+' · название, задача или размеры')
    check(p.narrow===undefined || dimension(p.narrow) && p.narrow<p.width,id+' · проверь узкую ширину')
    check(Array.isArray(rounds),id+' · нужен список серий')
    if(p.design){
      const {required,tokens,components}=p.design
      check(Array.isArray(required)&&required.every(text)&&tokens&&typeof tokens==='object'&&
        Object.values(tokens).every(v=>Number.isFinite(v)||/^#[a-f0-9]{6}$/i.test(v))&&
        Array.isArray(components)&&components.every(c=>Array.isArray(c)&&c.length===4&&c.every(text)),id+' · проверь описание системы')
    }
    const names=new Set(),keys=new Set(),files=new Map()
    for(const {id:key,name,variants,exploration} of rounds){
      check(text(name)&&!names.has(name)&&Array.isArray(variants)&&variants.length,id+' · имя серии повторяется или серия пуста')
      if(exploration){
        const picks=exploration.files
        check(Array.isArray(picks)&&picks.length&&new Set(picks).size===picks.length&&picks.every(f=>variants.some(v=>v.file===f)),id+' · проверьте состав серии идей')
      }
      names.add(name)
      const groupKey=key??variants[0].file
      check(text(groupKey)&&!keys.has(groupKey),'Неверный ключ серии '+name)
      keys.add(groupKey)
      for(const v of variants) {
        validateRoute(v.route)
        if(v.trace)check(Array.isArray(v.trace.parts)&&v.trace.parts.every(part=>text(part.layer)&&text(part.name))&&
          (!v.trace.blend||Array.isArray(v.trace.blend)&&v.trace.blend.every(part=>text(part.from)&&text(part.layer))),v.file+' · неверное описание сборки')
        check(!('local' in v||'html' in v||'scenario' in v),'Служебное поле варианта · '+v.file)
        const {file,name,idea}=v
        if(v.kit)check(Object.hasOwn(kits,v.kit),file+' · неизвестный шаблон')
        if(v.editable)validateLayers(v.editable,file)
        if(v.interactive!==undefined)check(typeof v.interactive==='boolean',file+' · интерактивность')
        if(v.locks)check(Array.isArray(v.locks)&&v.locks.every(k=>Object.hasOwn(schema(v)?.parts||{},k)),file+' · неизвестная закреплённая часть')
        check(text(name)&&text(idea),id+' · нужны имя и отличие варианта')
        check(text(file)&&/^[\w-]+\/[\w-]+\.html$/.test(file)&&!paths.has(file),'Проверь путь или повтор файла '+file)
        check((v.width===undefined && v.height===undefined || dimension(v.width)&&dimension(v.height)) &&
          (v.narrow===undefined || dimension(v.narrow)&&v.narrow<(v.width??p.width)),file+' · неверные размеры')
        paths.add(file)
        files.set(file,v)
      }
    }
    check(!p.start || names.has(p.start),id+' · неизвестная стартовая серия')
    check(p.picks===undefined || Array.isArray(p.picks)&&p.picks.every(f=>files.has(f)),id+' · проверь подборку')
    validateLinks(files)
  }
  check(ids.has(book.active),'Неизвестный активный проект')
  return paths
}
function validateLinks(files) {
  const visited=new Set(),pending=new Set()
  function visit(file) {
    if(visited.has(file))return
    check(!pending.has(file),'Цикл происхождения · '+file)
    pending.add(file)
    const v=files.get(file)
    if(v.parent)visit(v.parent)
    if(v.previousScreen)visit(v.previousScreen)
    for(const s of v.sources||[])visit(s.file)
    pending.delete(file)
    visited.add(file)
  }
  for(const v of files.values()){
    for(const k of ['parent','previousScreen','root']) {
      if(v[k]!==undefined)check(files.has(v[k]),v.file+' · неверная ссылка '+k)
    }
    if(v.sources!==undefined){
      check(Array.isArray(v.sources),'Ожидается список источников · '+v.file)
      const unique=new Set()
      for(const s of v.sources){
        check(files.has(s.file)&&!unique.has(s.file)&&['base','reference','detail'].includes(s.role)&&
          (s.note===undefined || text(s.note)),v.file+' · неверный источник')
        unique.add(s.file)
      }
      const bases=v.sources.filter(s=>s.role==='base')
      check(bases.length===1 && bases[0].file===v.parent,v.file+' · нужна одна основа, совпадающая с parent')
    }
  }
  for(const file of files.keys())visit(file)
}

export function validateHTML(code,file){
  check(/<html\b/i.test(code),file+' · нужен самостоятельный HTML')
  check(!/<form\b[^>]*\bmethod\s*=\s*['"]?dialog/i.test(code),file+' · закрой диалог кнопкой через close()')
  check(!/<(?:script|iframe|img|link|source|video|audio|embed|object|base)\b[^>]*\b(?:src|srcset|href|data|poster)\s*=\s*['"]?\s*(?!data:|#)[^'"\s>]/i.test(code) &&
    !/@import\s|url\(\s*['"]?(?:https?:|\/\/)/i.test(code),file+' · вложи ресурсы в макет')
}
