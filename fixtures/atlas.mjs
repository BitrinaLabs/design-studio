// Synthetic responsive project for testing a third-party workspace with no built-in kit.
import {readFileSync as read,writeFileSync as write,mkdirSync} from 'node:fs'
import {join} from 'node:path'
import {digest} from '../board/design.js'

const part=(name,selector,...fields)=>({name,selector,fields})
const editable={focus:'title',states:['Начало'],parts:{
  title:part('Название','h1','text','fontSize'),
  lead:part('Обложка','#lead','backgroundColor'),
  action:part('Кнопка','#primary','backgroundColor','borderRadius','height'),
  map:part('Карта','#map','text'),
  time:part('Время','#time','text')
}}
const route=[{name:'Маршрут',click:'#primary',text:'Путь вдоль реки'},{name:'Назад',click:'#back',text:'Открыть маршрут'}]
const first='atlas/round-01-cards.html'
const variants=[
  ['cards','Карточки'],['columns','Колонки'],['list','Список'],['actions','Действия'],['status','Сводка']
].map(([key,name],i)=>({name,idea:'Показать прогулки · '+name,editable,
  file:'atlas/round-0'+(i===0?1:i===4?3:2)+'-'+key+'.html',parent:i?first:undefined}))
export const atlas={id:'atlas',title:'Атлас · Прогулки',brief:'Найти прогулку',width:1366,narrow:390,height:1040,route,
  rounds:[{name:'Начало',variants:variants.slice(0,1)},{name:'Варианты',variants:variants.slice(1,4)},{name:'Итог',variants:variants.slice(4)}]}
export const screen=read(new URL('atlas.html',import.meta.url),'utf8')
const layer=(title,keys)=>({title,items:keys.map(k=>[k,k,'Сравнить '+k])})
const layers=[layer('Старт',['search','list','time','area','price','date']),
  layer('Способ',['input','pick','walk','ride','nearest','saved']),
  layer('Компоновка',['row','stack','center']),layer('Навигация',['back','all','again'])]
for(const item of layers[0].items)item.push(['input','row','back'])
export const directions=screen.replace('data-choice="cards"','data-choice=""').replace('</head>',
  '<script id="directions" type="application/json">'+JSON.stringify({project:'atlas',facts:'Прогулка',layers,editable,route})+'</script></head>')

export async function addAtlas(dir){
  const book=JSON.parse(read(join(dir,'board/board.json')))
  const hashes=JSON.parse(read(join(dir,'published.json')))
  mkdirSync(join(dir,'board/atlas'))
  mkdirSync(join(dir,'board/ideas'),{recursive:true})
  write(join(dir,'board/ideas/atlas.html'),directions)
  for(const v of variants){
    const key=v.file.split('-').at(-1).split('.')[0]
    const code=screen.replace('data-choice="cards"','data-choice="'+key+'"')
    hashes[v.file]=await digest(code)
    write(join(dir,'board',v.file),code)
  }
  // Record the same measured changes as a real publication.
  const {verifyScreens}=await import('../browser-check.mjs')
  const files=new Map(variants.map(v=>[v.file,read(join(dir,'board',v.file),'utf8')]))
  const checks=await verifyScreens({projects:[atlas]},files)
  for(const v of variants)v.checks=checks.get(v.file)
  book.projects.push(atlas)
  write(join(dir,'board/board.json'),JSON.stringify(book))
  write(join(dir,'published.json'),JSON.stringify(hashes))
}
