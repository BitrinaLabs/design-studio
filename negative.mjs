import {mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {initialize,examples} from './workspace.mjs'
const root=mkdtempSync(join(process.cwd(),'.studio-test-regression-'))
try{
  const dir=initialize(root,true).dir
  const original=readFileSync(join(examples,'board/board.json'),'utf8')
  function reject(book,reason){
    writeFileSync(join(dir,'candidate.json'),JSON.stringify(book))
    const result=spawnSync(process.execPath,[join(import.meta.dirname,'check.mjs'),'candidate.json','--publish'],{cwd:dir,encoding:'utf8'})
    assert.equal(result.status,1,result.stdout)
    assert.match(result.stderr,reason)
    assert.equal(readFileSync(join(dir,'board/board.json'),'utf8'),original)
    console.log(result.stderr.trim().split('\n')[0])
  }
  for(const [src,from,to,reason] of [
    ['film/park-B.html','590 ₽','599 ₽',/ожидалось 590 ₽, получено 599 ₽/],
    ['film/park-B.html','name="show" disabled','name="show"',/21:10 должен быть заблокирован/],
    ['print/lake-C.html',"job.status !== 'Готов' && !job.started","false",/1042 · запуск разрешён/],
    ['film/lake-C.html','margin:3px 0','margin:7px 0 3px',/Дата слева · Начало · y · 397 → 401/]
  ]){
    const text=readFileSync(join(examples,'board',src),'utf8')
    assert.equal(text.split(from).length,2)
    const file=src.split('/')[0]+'/broken.html'
    const book=JSON.parse(original)
    const project=book.projects.find(p=>file.startsWith(p.id+'/'))
    const kit=src.includes('park')?'ticket':src.startsWith('print')?'queue':'calendar'
    const variant={name:'Контроль',idea:'Отрицательный тест',parent:src,file,kit,locks:kit==='calendar'?['date']:[]}
    project.rounds.push({name:'Дефект',variants:[variant]})
    writeFileSync(join(dir,'board',file),text.replace(from,to))
    reject(book,reason)
  }
  const book=JSON.parse(original)
  book.projects[0].rounds[0].variants.shift()
  reject(book,/Пропал исходный путь/)
  const f='board/film/park-B.html'
  writeFileSync(join(dir,f),readFileSync(join(examples,f),'utf8')+' ')
  reject(JSON.parse(original),/Изменён или удалён исходник/)
}finally{rmSync(root,{recursive:true})}
