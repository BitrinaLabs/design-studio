export const card=(p,file)=>p.locator(file?'article[data-file="'+file+'"]':'article.chosen')
export const ctx=p=>p.locator('#view').evaluate(el=>JSON.parse(el.dataset.context))
export async function play(p,file,full=false){
  const row=card(p,file)
  if(await row.evaluate(el=>el.classList.contains('live')))return
  await row.locator('.play').click()
  await p.locator('#launch button').nth(full?1:0).click()
}
export async function action(p,name,file){
  const row=card(p,file)
  if(!await row.locator('.options').isVisible())await p.keyboard.press('Shift+2')
  await row.locator('.options').click()
  await p.locator('#options').getByRole('button',{name,exact:true}).click()
}
export async function open(p,url,file){
  await p.goto(url+'#'+file.split('/')[0]+':'+file)
  await p.waitForFunction(f=>{
    const v=JSON.parse(document.querySelector('#view').dataset.context||'{}')
    return v.active===f&&v.visible[0]?.hash&&v.mode!=='workspace'
  },file)
}
export async function pair(p,url,files){
  await p.goto(url+'#'+files[0].split('/')[0]+':desk/compare+'+files.join('+'))
  await p.waitForFunction(ids=>JSON.parse(document.querySelector('#view').dataset.context||'{}').workspace?.items.map(r=>r.file).join()===ids.join(),files)
}
export const pane=(p,i=0)=>p.locator('.deskPane').nth(i).locator('iframe').contentFrame()
export async function replaceCandidate(p,name){
  await p.locator('#desk .deskBar [data-icon=more]').click()
  await p.locator('#options').getByRole('button',{name:/Заменить ·/}).click()
  await p.locator('#options').getByRole('button',{name}).click()
}
