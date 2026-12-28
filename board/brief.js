import {reproduce,groups} from './design.js'
import {planning} from './directions.js'
export const guide='.design-studio/WORKFLOW.md в проекте'+(globalThis.location?' для '+location.origin+' (сверь рабочую папку)':'')
export const roles={base:'Основа',detail:'Взять отсюда',reference:'Референс'}
export const tasks={
  build:['Реализация','Состояния, ограничения и причина выбора','Реализуй только утверждённые версии в указанном порядке. Сверь исходники, правила проекта и состояния, проверь адаптивность, действия и возврат. При конфликте остановись для уточнения.'],
  new:['Новый проект','Что спроектировать и для кого?','Создай проект. Покажи разные сценарии на общих данных. Укажи допущения по стилю.'],
  screen:['Экран в этом проекте','Какой шаг следует за выбранным экраном?','Добавь следующий экран в этот проект. Сохрани визуальный язык, укажи previousScreen и проверь переход.'],
  more:['Ещё три варианта','Что попробовать иначе?','Добавь три новых варианта рядом.'],
  edit:['Доработка','Что изменить в новой версии?','Создай версию рядом, сохрани исходник. Проверь возврат.'],
  merge:['Объединить','Что сохранить и что перенести?','Создай одну версию рядом с основой. Запиши parent и sources. Сохрани исходники, проверь действие и возврат.']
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
  const lines=['Прочитай '+guide+'.']
  if(action!=='new'){
    lines.push('Проект '+project.id+'.',project.brief)
    if(action==='build')lines.push('Назначение · '+destination.trim())
    for(const [i,s] of sources.entries()) {
      const role=action==='screen'?'Предыдущий шаг':action==='build'?'Шаг '+(i+1):roles[s.role]
      lines.push(role+' · '+s.name+' · .design-studio/board/'+s.file+' · '+s.width+' px.')
      if(s.hash)lines.push('SHA-256 · '+s.hash)
      if(s.recipe)lines.push('Локальная версия. Воспроизведи через design-studio materialize · '+JSON.stringify(s.recipe))
      if(s.lineage)lines.push('Происхождение и условия · '+JSON.stringify(s.lineage))
      if(s.ancestors?.length)lines.push('Локальные предшественники в порядке восстановления · '+JSON.stringify(s.ancestors))
      if('state' in s)lines.push('Состояние · '+reproduce(s.state))
      if(action==='merge'&&s.role==='detail'&&s.groups)lines.push('Перенести только · '+s.groups.map(k=>groups[k]).join(', ')+' · '+(s.parts?.[s.part]?.name||s.part||'область по описанию')+' → '+(intent.baseParts?.[s.target]?.name||s.target||'по описанию'))
      for(const note of s.notes||[])if(s.included.includes(note.id)&&!note.done&&!note.deleted)lines.push(noteText(note,s.width))
      if(s.context)lines.push(...s.context)
    }
    if(intent.locks?.length)lines.push('Сохранить целиком · '+intent.locks.map(k=>intent.baseParts[k].name).join(', ')+'. Сверить границы с основой, допуск 1 CSS px.')
    if(intent.freedom)lines.push('Только этот эксперимент · '+intent.freedom)
    if(action==='more')lines.push('Уже исследовано · '+project.rounds.flatMap(r=>r.variants.map(v=>v.name+' — '+v.idea)).join(' / '),
      ...planning(action,'branch',3))
  }
  if(action==='new')lines.push(...planning(action))
  lines.push(tasks[action][2],prompt.trim())
  return lines.filter(Boolean).join('\n')
}
