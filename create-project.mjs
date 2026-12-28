import {readFileSync as read,writeFileSync as write,existsSync,mkdirSync,realpathSync,lstatSync} from 'node:fs'
import {resolve,sep,dirname} from 'node:path'
import {validate} from './board/manifest.js'
import {readKit,variants,makeDirection} from './board/directions.js'
import {openWorkspace} from './workspace.mjs'

const workspace=openWorkspace()
const [projectPath,kitPath,candidate,focusFlag]=process.argv.slice(2)
if(!candidate)throw Error('Нужны project.json, directions.html и путь к новому кандидату')
if(focusFlag&&focusFlag!=='--focus=style')throw Error('Для вариантов одной компоновки используйте --focus=style')
const project=JSON.parse(read(projectPath,'utf8'))
const book=JSON.parse(read('board/board.json','utf8'))
const root=realpathSync('board')
if(realpathSync(dirname(resolve(candidate)))!==workspace.dir||existsSync(candidate))
  throw Error('Выберите свободный путь в корне .design-studio')
if(project.rounds?.length)throw Error('Для существующего проекта подготовьте отдельную серию')
project.rounds=[]
book.projects.push(project)
book.active=project.id
validate(book)
const kit=await readKit(project,read(kitPath,'utf8'))
const drafts=await Promise.all(variants(kit).map(key=>makeDirection(kit,key)))
const files=drafts.map(v=>v.file)
project.rounds.push({name:'Направления',exploration:{focus:focusFlag?'style':'open',files},variants:drafts.map(({html,local,...v})=>v)})
project.ideasHash=kit.hash
validate(book)
const writes=[[kit.source,'ideas/'+project.id+'.html'],...drafts.map(v=>[v.html,v.file])]
for(const [content,file] of writes){
  const folder='board/'+dirname(file)
  if(!existsSync(folder))mkdirSync(folder)
  const path='board/'+file
  if(lstatSync(folder).isSymbolicLink()||!realpathSync(folder).startsWith(root+sep)||
    existsSync(path)&&(lstatSync(path).isSymbolicLink()||read(path,'utf8')!==content))throw Error('Путь занят или ненадёжен · '+file)
}
for(const [content,file] of writes)if(!existsSync('board/'+file))write('board/'+file,content,{flag:'wx'})
write(candidate,JSON.stringify(book,null,2)+'\n',{flag:'wx'})
console.log('Подготовлен проект ·',project.title,'· направлений',drafts.length)
console.log('Для проверки запустите design-studio check '+candidate+' --browser')
