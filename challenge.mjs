import {launch,verifyScreens} from './browser-check.mjs'
import {mkdirSync,readFileSync as read, writeFileSync as write} from 'node:fs'
import {sandbox} from './board/sandbox.js'
import {atlas,screen} from './fixtures/atlas.mjs'
import {validateHTML,validate} from './board/manifest.js'
import {strict as assert} from 'node:assert'
const out=(process.argv[3]||'evidence')+'/'
const fixture=process.argv[2]?process.argv[2]+'/experiments/Y/':'fixtures/workshop/'
mkdirSync(out,{recursive:true})
const book=JSON.parse(read('examples/board/board.json')),ceramic=JSON.parse(read(fixture+'project.json'))
ceramic.route=JSON.parse(read('workshop.json'))
book.projects.push(ceramic,atlas)
const films='film/lake-C.html',print='print/park-A.html',sloy='01/A.html',clay='mobile/A.html',trip='atlas/round-01-cards.html'
const cases=[
 ['F1',films,'Изменена сумма 18:40','590 ₽','599 ₽'],
 ['F2',films,'Исчезла кнопка','<button class="action"','<button style="opacity:0" class="action"',{locks:['action']}],
 ['F3',films,'Кнопка не принимает клик','<button class="action"','<button style="pointer-events:none" class="action"',{locks:['action']}],
 ['F4',films,'День сдвинулся на сутки','18</span> мая','19</span> мая'],
 ['F5',films,'Исчезло второе слово','<i>ветер</i>','<i style="color:transparent">ветер</i>',{locks:['title']}],
 ['P1',print,'Запуск заказа на проверке','button disabled aria-label="В печать, заказ 1042"','button aria-label="В печать, заказ 1042"'],
 ['P2',print,'Потерян заказ 1044','<td>1044</td>','<td>1099</td>'],
 ['S0',sloy,'Контроль старой пробы hidden','<article><time>16:30','<article hidden><time>16:30'],
 ['S1',sloy,'Недоступен один из четырёх докладов','<article><time>16:30','<article style="display:none"><time>16:30'],
 ['C1',clay,'Не видно суммы при подтверждении','<b>'+ "'+money(count)+'" +'</b></div></section>','<b>0 ₽</b></div></section>'],
 ['C2',clay,'Группа из двух попадает на одно место','slots[i][2]>=count','slots[i][2]>=1'],
 ['C3',clay,'Отмена переноса теряет старую бронь',"if(id==='cancel'){mode='done';selected=booked;focus='move'}","if(id==='cancel'){booked=selected;mode='done';focus='move'}"],
 ['C4',clay,'Недоступен шаг переноса',"btn('move','Перенести бронь',!slots.some((_,k)=>can(k))","btn('move','Перенести бронь',true"],
 ['B1',trip,'Высота главной кнопки 28 px','</head>','<style>#primary{height:28px!important}</style></head>',{locks:['action']}],
 ['B2',trip,'Потерян фон карточки','</head>','<style>#lead{background:#ff00cc!important}</style></head>',{locks:['lead']}]
]
const browser=await launch(),res=[]
const exists=async l=>await l.count()&&await l.isVisible()
async function independent(src,w,h,file,parts){
 const page=await browser.newPage({viewport:{width:w,height:h},reducedMotion:'reduce'})
 page.setDefaultTimeout(1550)
 const r={w,issues:[]},check=(ok,label)=>{if(!ok)r.issues.push(label)}
 try{
  await page.context().setOffline(true)
  await page.setContent('<style>*{margin:0;border:0}</style><iframe sandbox="allow-scripts" width="'+w+'" height="'+h+'"></iframe>')
  await page.locator('iframe').evaluate((n,c)=>new Promise(resolve=>{n.onload=()=>resolve();n.srcdoc=c}),sandbox(src))
  const f=page.frameLocator('iframe'),body=f.locator('body'),txt=async()=> (await body.innerText()).replace(/\s/g,''),hit=key=>f.locator('#'+key).click()
  if(file===films){
   check((await txt()).includes('18мая'),'дата')
   check(await f.locator('h1 i').evaluate(n=>getComputedStyle(n).color!=='rgba(0, 0, 0, 0)'),'заголовок')
   await f.getByText('18:40',{exact:true}).click()
   const cta=f.locator('.action')
   check(await cta.evaluate(n=>getComputedStyle(n).opacity==='1'),'видимость')
   await cta.click();check((await txt()).includes('590₽'),'итог')
  }
  if(file===print){
   for(const id of [1041,1042,1043,1044])check((await txt()).includes(id),'состав '+id)
   check(await f.locator('tr').filter({hasText:'1042'}).locator('button').isDisabled(),'запрет 1042')
  }
  if(file===sloy){
    r.talks=await f.locator('[aria-pressed]:visible').count()
    r.lastDisplay=await f.locator('article').last().evaluate(n=>getComputedStyle(n).display)
    check(r.talks===4,'число докладов')
    if(r.talks===4){await f.locator('article button').last().click();check((await txt()).includes('1из4'),'четвёртый доклад')}
  }
  if(file===clay){
   await hit('s0');await hit('n2');check(await f.locator('#s1').isDisabled(),'остаток мест');await hit('review')
   check((await f.locator('.total').innerText()).replace(/\s/g,'').includes('4800₽'),'4800')
   await hit('confirm');check(await f.locator('#move').isEnabled(),'перенос')
   if(await f.locator('#move').isEnabled()){
    await hit('move');await hit('s3');await hit('review');await hit('cancel')
    check((await txt()).includes('12марта,10:00')&&!(await txt()).includes('14марта,18:00'),'отмена')
   }
  }
  if(file===trip){
   const action=f.locator(parts.action.selector).first()
   await action.waitFor({timeout:7500})
   r.height=(await action.boundingBox()).height
   check(r.height>=48,'зона касания')
   r.fill=await f.locator(parts.lead.selector).first().evaluate(n=>getComputedStyle(n).backgroundColor)
   check(r.fill==='oklch(0.96 0.022 265)','эталон заливки')
  }
 }catch(e){r.issues.push(e.message.split('\n')[0])}
 finally{await page.close()}
 return r
}
try{
for(const [id,file,label,from,to,override] of cases){
 const project=book.projects.find(p=>p.rounds.some(g=>g.variants.some(v=>v.file===file)))
 const v=project.rounds.flatMap(g=>g.variants).find(v=>v.file===file)
 const src=file===trip?screen:read(file===clay?fixture+'mobile-A.html':'examples/board/'+file,'utf8')
 assert.equal(src.split(from).length,2,id+' expected a unique change')
 const code=src.replace(from,to),filename=file.split('/')[0]+'/challenge-'+id+'.html'
 const row={id,file,label,results:[]}
 const variant={name:id,idea:'Проверка',file:filename,parent:file,...(file===films?{kit:'calendar'}:v.editable?{editable:v.editable}:{}),...override}
 const data={active:project.id,projects:[{...project,start:'Контроль',picks:[],rounds:[{name:'Контроль',variants:[v,variant]}]}]}
 validate(data)
 for(const [broken,html] of [[false,src],[true,code]]){
  const res1={broken,native:true}
  try{
   validateHTML(html,filename)
   await verifyScreens(data,new Map([[file,src],[filename,html]]),new Set([filename]))
  }catch(e){res1.native=false;res1.gate=e.message.slice(0,260)}
  res1.states=[]
  for(const w of [project.narrow,project.width].filter(Boolean))res1.states.push(await independent(html,w,project.height,file,v.editable?.parts))
  res1.independent=!res1.states.some(r=>r.issues.length)
  row.results.push(res1)
 }
 res.push(row);console.log(id,row.results.map(r=>[r.native,r.independent,r.states[0].issues]))
 write(out+'challenges.json',JSON.stringify(res,null,2))
}
}finally{await browser.close()}
for(const row of res){
  assert(row.results[0].native&&row.results[0].independent,row.id+' · исправный контроль')
  assert.equal(row.results[1].native,row.id==='S0',row.id+' · проверка')
  assert.equal(row.results[1].independent,row.id==='S0',row.id+' · независимый проход')
}
