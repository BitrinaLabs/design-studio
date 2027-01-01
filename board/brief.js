import {reproduce,groups} from './design.js'
import {planning} from './directions.js'
import {stateLabel} from './handoff.js'
export const guide='.design-studio/WORKFLOW.md в проекте'+(globalThis.location?' для '+location.origin+' (сверь рабочую папку)':'')
export const roles={base:'Основа',detail:'Взять отсюда',reference:'Референс'}
export const tasks={
  build:['Реализация','Состояния, ограничения и причина выбора','Реализуй только утверждённые версии в указанном порядке. Сверь исходники, правила проекта и состояния, проверь адаптивность, действия и возврат. При конфликте остановись для уточнения.'],
  new:['Бриф проекта','Какой экран нужен и для чего?','Создай проект по брифу. Сохрани задачу, содержание и функции во всех вариантах.'],
  screen:['Экран в этом проекте','Какой шаг следует за выбранным экраном?','Добавь следующий экран в этот проект. Сохрани визуальный язык, укажи previousScreen и проверь переход.'],
  more:['Ещё четыре варианта','Что попробовать иначе?','Добавь четыре новых варианта рядом.'],
  edit:['Доработка','Что изменить в новой версии?','Создай версию рядом, сохрани исходник. Проверь возврат.'],
  merge:['Объединить','Что сохранить и что перенести?','Создай одну версию рядом с основой. Запиши parent и sources. Сохрани исходники, проверь действие и возврат.']
}
export const initialQuestions=[
  {question:'Кто будет пользоваться экраном?',multiSelect:true,options:[
    {label:'Новые посетители'},{label:'Клиенты'},{label:'Команда'}]},
  {question:'Какое действие главное?',options:[
    {label:'Найти информацию'},{label:'Сравнить'},{label:'Купить'},{label:'Оставить заявку'}]},
  {question:'Что хочется сравнить в макетах?',multiSelect:true,options:[
    {label:'Компоновку',description:'Порядок блоков'},
    {label:'Оформление',description:'Шрифты, цвет и графику',focus:'style'},
    {label:'Навигацию',description:'Меню и переходы'}]}
]

// Accept plain questions, never markup, answer defaults or commands from a caller.
export function checkQuestions(questions){
  const text=s=>typeof s==='string'&&s.trim()
  if(!Array.isArray(questions)||!questions.length||questions.length>4||
    !questions.every(q=>text(q?.question)&&(q.multiSelect===undefined||typeof q.multiSelect==='boolean')&&
      Array.isArray(q.options)&&q.options.length>=2&&q.options.length<=4&&
      q.options.every(o=>text(o?.label)&&(o.description===undefined||text(o.description)))&&
      new Set(q.options.map(o=>o.label.trim())).size===q.options.length))
    throw Error('Укажите от одного до четырёх вопросов с 2–4 разными вариантами ответа.')
}

export function briefText(prompt,brief){
  const lines=[prompt.trim()]
  for(const [i,q] of brief.questions.entries()){
    const answer=brief.answers[i]
    const values=answer.selected.map(label=>{
      const detail=q.options.find(o=>o.label===label)?.description
      return detail?label+' ('+detail+')':label
    })
    if(answer.text.trim())values.push(answer.text.trim())
    if(values.length)lines.push(q.question+'\n'+values.join(' · '))
  }
  if(brief.count)lines.push('Количество макетов · '+brief.count)
  return lines.join('\n\n')
}
export function channel(text){
  return text.length<=240?'element':text.length<=20000?'range':'copy'
}
export function noteText(note,width) {
  const box=[note.x,note.y,note.w,note.h].map(v=>+(100*v).toFixed(1)+'%').join(', ')
  return '№'+note.id+' '+note.kind+' · '+reproduce(note.state)+' · область (x, y, ширина, высота) '+box+' · '+note.width+' px'+(width!==note.width?' · прежняя ширина':'')+
    ' · вид на момент пометки, прокрутка могла измениться. '+note.text
}
export function compose(action,project,sources,prompt,destination='',intent={}) {
  const lines=['Сверь '+guide+' с workflow.engine из design-studio context.']
  if(action!=='new'){
    lines.push('Проект '+project.id+'.',project.brief)
    if(action==='build'){
      lines.push('Назначение · '+(destination.trim()||'не указано'),
        'Сверь папку проекта и ссылки на компоненты в репозитории. При отсутствии назначения остановись.')
      if(intent.handoff?.status==='conflict')lines.push('Есть расхождения в переходах. Уточни их до изменения продукта.')
      if(intent.handoff?.status==='separate'&&sources.length>1)lines.push('Есть отдельные экраны. Не добавляй переходы без явного указания.')
    }
    for(const [i,s] of sources.entries()) {
      const role=action==='screen'?'Предыдущий шаг':action==='build'?'Экран '+(i+1):roles[s.role]
      lines.push(role+' · '+s.name+' · .design-studio/board/'+s.file+' · '+s.width+' px.')
      if(s.hash)lines.push('SHA-256 · '+s.hash)
      if(s.recipe)lines.push('Локальная версия. Воспроизведи через design-studio materialize · '+JSON.stringify(s.recipe))
      if(s.lineage)lines.push('Происхождение и условия · '+JSON.stringify(s.lineage))
      if(s.ancestors?.length)lines.push('Локальные предшественники в порядке восстановления · '+JSON.stringify(s.ancestors))
      if(action==='build'){
        lines.push('При отметке · '+stateLabel(s.atApproval)+(s.atApproval?.width?' · '+s.atApproval.width+' px':''))
        if(s.atApproval?.state&&s.atApproval.state!==s.state&&s.atApproval.state!==stateLabel(s.atApproval))
          lines.push('Полное состояние при отметке · '+s.atApproval.state)
        if(s.current&&stateLabel(s.current)!==stateLabel(s.atApproval))lines.push('Сейчас · '+stateLabel(s.current))
        if(s.transition?.expected)lines.push('Переход от '+s.transition.expected+' · '+s.transition.message)
        if(s.transition?.status==='unlinked')lines.push('Переход от предыдущего экрана не описан.')
      }
      if('state' in s)lines.push((action==='build'?'Проверить состояние':'Состояние')+' · '+reproduce(s.state))
      if(action==='merge'&&s.role==='detail'&&s.groups)lines.push('Перенести только · '+s.groups.map(k=>groups[k]).join(', ')+' · '+(s.parts?.[s.part]?.name||s.part||'область по описанию')+' → '+(intent.baseParts?.[s.target]?.name||s.target||'по описанию'))
      for(const note of s.notes||[])if(s.included.includes(note.id)&&!note.done&&!note.deleted)lines.push(noteText(note,s.width))
      if(s.context)lines.push(...s.context)
    }
    if(intent.locks?.length)lines.push('Сохранить целиком · '+intent.locks.map(k=>intent.baseParts[k].name).join(', ')+'. Сверить границы с основой, допуск 1 CSS px.')
    if(intent.freedom)lines.push('Только этот эксперимент · '+intent.freedom)
    if(action==='more')lines.push('Уже исследовано · '+project.rounds.flatMap(r=>r.variants.map(v=>v.name+' — '+v.idea)).join(' / '),
      ...planning(action,'branch',4))
  }
  if(action==='new'){
    const {brief}=intent
    const style=brief?.questions.some((q,i)=>{
      const {selected}=brief.answers[i]
      return selected.length===1&&q.options.some(o=>o.focus==='style'&&o.label===selected[0])
    })
    lines.push(...planning(action,style?'style':'open',brief?.count??null))
    if(brief)prompt=briefText(prompt,brief)
  }
  lines.push(tasks[action][2],prompt.trim())
  return lines.filter(Boolean).join('\n')
}
