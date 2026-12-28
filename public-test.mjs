import {strict as assert} from 'node:assert'
import {execFileSync} from 'node:child_process'
import {readFileSync as read} from 'node:fs'
import {validate} from './board/manifest.js'

const book=JSON.parse(read('examples/board/board.json'))
assert.deepEqual(book.projects.map(p=>p.id),['film','print','sloy'])
const files=[...validate(book)].sort()
assert.deepEqual(Object.keys(JSON.parse(read('examples/published.json'))).sort(),files)
const demo=['examples/published.json','examples/board/board.json',
  ...book.projects.map(p=>'examples/board/ideas/'+p.id+'.html'),...files.map(f=>'examples/board/'+f)].sort()
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).split('\0').filter(Boolean)
const tracked=git('ls-files','-z')
assert.deepEqual(git('ls-files','-ci','--exclude-standard','-z'),[],'В Git есть локальные файлы')
const [pack]=JSON.parse(execFileSync('npm',['pack','--json','--ignore-scripts','--dry-run']))
const archive=pack.files.map(f=>f.path)
for(const names of [tracked,archive]){
  assert.deepEqual(names.filter(n=>n.startsWith('examples/')).sort(),demo)
  for(const name of names){
    assert(!/(^|\/)(\.design-studio|\.studio|node_modules|evidence|\.env[^/]*)(\/|$)/.test(name),name)
    if(name.startsWith('board/'))assert(/^board\/(index\.html|[\w-]+\.(js|css))$/.test(name),name)
  }
}
assert.deepEqual(archive.filter(n=>!tracked.includes(n)),[],'В архив попал файл вне Git')
console.log('Состав проверен · Git',tracked.length,'· npm',archive.length,'· учебные экраны',files.length)
