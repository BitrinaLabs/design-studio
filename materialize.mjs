import {readFileSync,writeFileSync,existsSync,realpathSync,lstatSync,mkdirSync} from 'node:fs'
import {sep,dirname} from 'node:path'
import {digest} from './board/design.js'
import {validateHTML,validate} from './board/manifest.js'
import {render} from './board/render.js'
import {recoverDirection} from './board/directions.js'
import {openWorkspace} from './workspace.mjs'

openWorkspace()
const recipe=JSON.parse(readFileSync(process.argv[2],'utf8'))
const {file,values,hash}=recipe
const book=JSON.parse(readFileSync('board/board.json')),paths=validate(book)
const idea=recipe.renderer===4?recipe:recipe.rootRecipe
const project=book.projects.find(p=>p.id===idea?.project)
const root=idea?'ideas/'+idea.project+'.html':recipe.root
if(!(idea?project:paths.has(root))||!/^[-\w]+\/edit-[\da-f-]+\.html$/.test(file)||idea&&file.split('/')[0]!==project.id)
  throw Error('Неверные пути локальной версии')
const base=realpathSync('board')+sep,folder=dirname('board/'+file)
if(!realpathSync('board/'+root).startsWith(base))throw Error('Источник вне проекта')
let src=readFileSync('board/'+root,'utf8')
if(idea)src=(await recoverDirection(project,src,idea)).html
if(recipe.renderer!==4&&(idea&&recipe.root!==idea.file||await digest(src)!==recipe.rootHash))throw Error('Источник изменился · '+root)
if(recipe.renderer&&!([2,3,4].includes(recipe.renderer)))throw Error('Нужен экспорт HTML этой версии')
const html=recipe.renderer===4?src:render(src,recipe,values,recipe.renderer??2)
validateHTML(html,file)
if(await digest(html)!==hash)throw Error('Расхождение с просмотренной версией. Запросите экспорт HTML.')
if(!existsSync(folder)&&book.projects.some(p=>p.id===file.split('/')[0]))mkdirSync(folder)
if(!realpathSync(folder).startsWith(base)||lstatSync(folder).isSymbolicLink()||
  existsSync('board/'+file)&&lstatSync('board/'+file).isSymbolicLink())throw Error('Путь за пределами проекта или ссылка')
if(!existsSync('board/'+file))writeFileSync('board/'+file,html,{flag:'wx'})
if(await digest(readFileSync('board/'+file,'utf8'))!==hash)throw Error('Путь занят · '+file)
console.log(file,hash)
