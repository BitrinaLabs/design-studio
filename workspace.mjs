import {copyFileSync,existsSync,lstatSync,mkdirSync,readFileSync,realpathSync,writeFileSync} from 'node:fs'
import {join,resolve,dirname,basename} from 'node:path'
import {fileURLToPath} from 'node:url'
import {spawnSync} from 'node:child_process'
import {createHash,randomUUID} from 'node:crypto'
import {validate} from './board/manifest.js'

export const engine=fileURLToPath(new URL('.',import.meta.url))
export const examples=join(engine,'examples')
const folder='.design-studio'
const read=path=>readFileSync(path,'utf8')
const write=(path,data)=>writeFileSync(path,data,{flag:'wx'})
const git=(cwd,...args)=>spawnSync('git',args,{cwd,encoding:'utf8'})

export function projectRoot(path){
  if(path)return realpathSync(path)
  const root=git(process.cwd(),'rev-parse','--show-toplevel')
  return realpathSync(root.status===0?root.stdout.trimEnd():process.cwd())
}

// Resolve paths before handling any data. An existing directory belongs to
// its owner until we have checked both its marker and its Git protection.
export function openWorkspace(dir=process.cwd()){
  dir=resolve(dir)
  if(basename(dir)!==folder||lstatSync(dir).isSymbolicLink())
    throw Error('Ожидается локальная папка .design-studio. Запустите design-studio init.')
  const root=dirname(dir)
  for(const name of ['.gitignore','workspace.json','board','board/board.json','published.json','.studio']){
    if(lstatSync(join(dir,name)).isSymbolicLink())throw Error('Ссылка в рабочей папке · '+name)
  }
  const config=JSON.parse(read(join(dir,'workspace.json')))
  if(config.version!==1||typeof config.id!=='string'||!config.id||read(join(dir,'.gitignore')).trim()!=='*')
    throw Error('Проверьте workspace.json и .design-studio/.gitignore')
  const tracked=git(root,'ls-files','--',folder)
  if(tracked.status===0){
    if(tracked.stdout||git(root,'check-ignore','-q','--',folder+'/board/board.json').status!==0)
      throw Error('Git отслеживает данные студии или не игнорирует их. Проверьте .design-studio.')
  }else if(existsSync(join(root,'.git'))||tracked.error&&tracked.error.code!=='ENOENT'){
    throw Error('Не удалось проверить защиту .design-studio в Git')
  }
  const id=createHash('sha256').update(realpathSync(dir)+'\0'+config.id).digest('hex')
  return {dir,root,id,config}
}

export function initialize(root,demo=false){
  const dir=join(root,folder)
  if(!existsSync(dir)){
    if(git(root,'ls-files','--',folder).stdout)
      throw Error('Git отслеживает .design-studio. Проверьте индекс до инициализации.')
    mkdirSync(dir,{mode:0o700})
    write(join(dir,'.gitignore'),'*\n')
    mkdirSync(join(dir,'.studio'))
    mkdirSync(join(dir,'board'))
    write(join(dir,'workspace.json'),JSON.stringify({version:1,id:randomUUID()},null,2)+'\n')
    if(demo){
      const book=JSON.parse(read(join(examples,'board/board.json')))
      const files=validate(book)
      for(const p of book.projects)files.add('ideas/'+p.id+'.html')
      files.add('board.json')
      for(const file of files){
        const dest=join(dir,'board',file)
        mkdirSync(dirname(dest),{recursive:true})
        copyFileSync(join(examples,'board',file),dest)
      }
      copyFileSync(join(examples,'published.json'),join(dir,'published.json'))
    }else{
      write(join(dir,'board/board.json'),'{"active":null,"projects":[]}\n')
      write(join(dir,'published.json'),'{}\n')
    }
    copyFileSync(join(engine,'WORKFLOW.md'),join(dir,'WORKFLOW.md'))
    const cli=join(engine,'studio.mjs')
    write(join(dir,'AGENTS.md'),read(join(engine,'AGENTS.md'))+
      '\nЕсли design-studio нет в PATH, используй Node.js для запуска локального файла `'+cli+'`.\n')
  }
  return openWorkspace(dir)
}

// List entry points, never read the project's source or run its build scripts.
export function context({root,dir}){
  const list=git(root,'ls-files','-z','--cached','--others','--exclude-standard','--','.')
  const paths=list.status===0?list.stdout.split('\0'):['AGENTS.md','DESIGN.md','README.md','package.json','src','components'].filter(f=>existsSync(join(root,f)))
  const relevant=pattern=>paths.filter(p=>!p.startsWith(folder+'/')&&pattern.test(p))
  const current=join(engine,'WORKFLOW.md'),local=join(dir,'WORKFLOW.md')
  const status=!existsSync(local)||!lstatSync(local).isFile()?'unavailable':
    read(local)===read(current)?'same':'different'
  return {root,workspace:dir,workflow:{engine:current,local,status},
    instructions:relevant(/(^|\/)(AGENTS|DESIGN|README)\.md$/i),
    themes:relevant(/(^|\/)(tokens?|theme|globals?|variables|tailwind\.config)[.\/]/i),
    components:relevant(/(^|\/)(components|ui)\/.*\.(jsx?|tsx?|vue|svelte|swift|kt|dart|html)$/i),
    manifests:relevant(/(^|\/)(package\.json|Cargo\.toml|pyproject\.toml|pubspec\.yaml|go\.mod|Package\.swift|build\.gradle(\.kts)?)$/)}
}
