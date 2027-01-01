// Run the interactive checks on an isolated copy. The publication and
// capture checks intentionally write to the directory they run from.
import {cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs'
import {join, resolve} from 'node:path'
import {spawn, execFileSync} from 'node:child_process'
import {createInterface} from 'node:readline'

import {initialize} from './workspace.mjs'
import {addAtlas} from './fixtures/atlas.mjs'

const root=mkdtempSync(resolve('.studio-test-ui-'))
const lab=initialize(root,true).dir
const output=resolve('evidence')
const read=file=>JSON.parse(readFileSync(file,'utf8'))
const run=(script,...args)=>execFileSync(process.execPath,[resolve(script),...args],{cwd:lab,stdio:'inherit'})

function addWorkshop(){
  const book=read(join(lab,'board/board.json'))
  const workshop=read('fixtures/workshop/project.json')
  workshop.route=read('workshop.json')
  for(const v of workshop.rounds[0].variants){
    const id=v.file.split('/')[1]
    cpSync('fixtures/workshop/mobile-'+id,join(lab,'board',v.file))
    if(id==='A.html')continue
    const steps=id==='B.html'?workshop.route.filter(s=>!['#s0','#s3'].includes(s.click)):workshop.route
    v.route=steps.map(s=>s.disabled?{...s,disabled:id==='B.html'?'#prev':'#n4'}:s)
  }
  book.projects.push(workshop)
  writeFileSync(join(lab,'candidate.json'),JSON.stringify(book))
  run('check.mjs','candidate.json','--browser','--publish')
}

let server
try{
  await addAtlas(lab)
  cpSync('workshop.json',join(lab,'workshop.json'))
  mkdirSync(output,{recursive:true})
  server=spawn(process.execPath,['studio.mjs','start',root],{
    env:{...process.env,STUDIO_PORT:'0'},stdio:['ignore','pipe','inherit']
  })
  let url
  for await(const line of createInterface({input:server.stdout})){
    if(line.startsWith('http://localhost:')){url=line;break}
  }
  if(!url)throw Error('Тестовый сервер не запустился.')

  for(const name of ['workspace-check','visual-check','live-check','acceptance','exploration-check','gallery-check','recovery'])
    run(name+'.mjs',url,join(output,name))
  addWorkshop()
  run('scenario-check.mjs',url,join(output,'scenario-check'))
  console.log('Проверки интерфейса пройдены. Результаты в '+output)
}finally{
  server?.kill()
  rmSync(root,{recursive:true,force:true})
}
