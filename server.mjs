import {createServer} from 'node:http'
import {join,resolve} from 'node:path'
import {readFileSync,realpathSync,writeFileSync,renameSync} from 'node:fs'
import {once} from 'node:events'
import {engine} from './workspace.mjs'

export async function identity(port){
  const r=await fetch('http://127.0.0.1:'+port+'/workspace-id',{redirect:'error',signal:AbortSignal.timeout(2000)})
  if(!r.ok)throw Error('Не удалось проверить запущенную студию')
  return r.text()
}

export async function serve({dir,id,config}){
  const port=Number(process.env.STUDIO_PORT??config.port??0)
  if(!Number.isInteger(port)||port<0||port>65535)throw Error('Проверьте STUDIO_PORT')
  const client=join(engine,'board'),data=realpathSync(join(dir,'board'))
  const server=createServer((req,res)=>{
    const bad=()=>{res.writeHead(404);res.end()}
    const host=req.headers.host
    if(!['localhost','127.0.0.1'].some(name=>host===name+':'+server.address().port)||req.method!=='GET')return bad()
    const file=req.url.split('?')[0].slice(1)||'index.html'
    const send=(type,body)=>{
      res.writeHead(200,{'Content-Type':type+'; charset=utf-8','Cache-Control':'no-store',
        'X-Content-Type-Options':'nosniff','X-Studio-Id':id})
      res.end(body)
    }
    try{
      if(file==='workspace-id')return send('text/plain',id)
      // A receipt can confirm a known task, never list drafts or expose their text.
      const receipt=/^accepted\/([\da-f-]{36})$/.exec(file)
      if(receipt){
        const path=join(dir,'.studio',receipt[1]+'.json')
        if(realpathSync(path)!==path)return bad()
        const {action,root,view,target,hash,count}=JSON.parse(readFileSync(path,'utf8'))
        if(root!==data||view?.studio!==id||!['edit','more','merge','screen','explore'].includes(action))return bad()
        return send('application/json',JSON.stringify({project:view.project,action,target,hash,count:count??1}))
      }
      if(file==='index.html')return send('text/html',readFileSync(join(client,file),'utf8').replace('data-studio=""','data-studio="'+id+'"'))
      if(/^[\w-]+\.(js|css)$/.test(file))
        return send(file.endsWith('.js')?'text/javascript':'text/css',readFileSync(join(client,file)))
      if(file!=='board.json'&&!/^[\w-]+\/[\w-]+\.html$/.test(file))return bad()
      const path=resolve(data,file)
      if(realpathSync(path)!==path)return bad()
      // Only the sandboxed srcdoc frame should ever execute a prototype.
      send(file==='board.json'?'application/json':'text/plain',readFileSync(path))
    }catch(error){
      if(error.code==='ENOENT'||error.code==='ENOTDIR')return bad()
      console.error(error.message)
      res.writeHead(500);res.end()
    }
  })
  try{
    server.listen(port,'127.0.0.1')
    await once(server,'listening')
  }catch(e){
    if(e.code!=='EADDRINUSE')throw e
    if(await identity(port).catch(()=>null)!==id)throw Error('Порт занят другой копией или программой. Выберите STUDIO_PORT.')
    console.log('Студия уже работает · http://localhost:'+port+'/')
    return
  }
  const actual=server.address().port
  try{
    if(config.port!==actual){
      const tmp=join(dir,'port-'+crypto.randomUUID()+'.json')
      writeFileSync(tmp,JSON.stringify({...config,port:actual},null,2)+'\n',{flag:'wx'})
      renameSync(tmp,join(dir,'workspace.json'))
    }
    console.log('http://localhost:'+actual+'/')
    return server
  }catch(e){server.close();throw e}
}
