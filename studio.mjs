#!/usr/bin/env node
import {join} from 'node:path'
import {context,initialize,openWorkspace,projectRoot} from './workspace.mjs'
import {serve} from './server.mjs'

const commands=['check','create-project','capture','materialize','directions-test']
const args=process.argv.slice(2)
const help=args.includes('--help')
const pos=args.indexOf('--project')
const path=pos>=0?args.splice(pos,2)[1]:undefined
const command=args[0]?.startsWith('-')?'start':args.shift()||'start'
try{
  if(help||command==='help'){
    console.log('design-studio [init|start] [папка] [--demo]\ndesign-studio context --project ./apps/web\ndesign-studio '+commands.join(' | ')+' [аргументы]\n--project <папка> можно указать до или после команды. Пути к данным отсчитываются от .design-studio/.')
  }else{
    if(pos>=0&&!path)throw Error('Укажите папку после --project')
    if(command==='init'||command==='start'){
      const demo=args.includes('--demo')
      const rest=args.filter(a=>a!=='--demo')
      if(rest.length>(path?0:1)||rest[0]?.startsWith('-'))throw Error('Проверьте параметры · design-studio --help')
      const workspace=initialize(projectRoot(path||rest[0]),demo)
      console.log('Рабочая папка · '+workspace.dir)
      if(command==='start')await serve(workspace)
    }else{
      const workspace=openWorkspace(join(projectRoot(path),'.design-studio'))
      if(command==='context')console.log(JSON.stringify(context(workspace),null,2))
      else if(commands.includes(command)){
        process.chdir(workspace.dir)
        process.argv.splice(2,Infinity,...args)
        await import('./'+command+'.mjs')
      }else throw Error('Неизвестная команда · design-studio --help')
    }
  }
}catch(error){
  console.error(error.message)
  process.exitCode=1
}
