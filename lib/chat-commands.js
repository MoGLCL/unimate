const presets = [
  ['news', /^(?:Search and summarize today[’']s latest verified news with clickable source cards about:|هات لي أحدث الأخبار الموثوقة انهاردة مع لينكات المصادر عن:)\s*/iu],
  ['todo', /^(?:Build an interactive ToDo checklist with priorities and time estimates for:|رتّب لي خطة وقائمة مهام تفاعلية \(ToDo\) بالأولويات والوقت عن:)\s*/iu],
]

export function chatCommand(prompt) {
  const text = typeof prompt === 'string' ? prompt.trim() : ''
  const slash = /^\/[ \t]*(news|todo)(?=$|\s)([\s\S]*)$/iu.exec(text)
  if (slash) return { kind: slash[1].toLowerCase(), topic: slash[2].trim() }
  for (const [kind, pattern] of presets) {
    if (pattern.test(text)) return { kind, topic: text.replace(pattern, '').trim() }
  }
  return null
}

export function cardReply(kind, data) {
  return '```' + kind + '\n' + JSON.stringify(data) + '\n```'
}

export function todoReply(topic, locale) {
  const ar = locale === 'ar' || /\p{Script=Arabic}/u.test(topic)
  const title = ar ? 'قائمة المهام' : 'To-do list'
  const taskPattern = /^(?:[-*+]\s+(?:\[[ xX]\]\s+)?|\d+[.)]\s+)/u
  const lines = topic.split(/\r?\n|[;؛]/u).map((line) => line.trim()).filter(Boolean)
  if (lines.length > 1 || taskPattern.test(lines[0] ?? '')) {
    const items = lines.slice(0, 24).map((line) => ({ text: line.replace(taskPattern, '').slice(0, 180), done: /^[-*+]\s+\[[xX]\]\s+/u.test(line) }))
      .filter(({ text }) => text)
    if (items.length) return cardReply('todo', { title, items })
  }

  const steps = ar ? [
    ['حدّد المطلوب والنتيجة اللي عايز توصل لها', 'عالية', '5 دقايق'],
    ['قسّم الشغل وحدّد أول خطوة تقدر تبدأها', 'عالية', '10 دقايق'],
    ['خلّص أول خطوة وسجّل أي حاجة محتاجة مراجعة', 'عالية', '25 دقيقة'],
    ['راجع اللي خلصته وحدّد الخطوة الجاية', 'متوسطة', '10 دقايق'],
  ] : [
    ['Define what you want to finish', 'High', '5 min'],
    ['Break the work down and pick a first step', 'High', '10 min'],
    ['Finish the first step and note open questions', 'High', '25 min'],
    ['Review what you finished and pick the next step', 'Medium', '10 min'],
  ]
  return cardReply('todo', { title, subtitle: topic.slice(0, 160), items: steps.map(([text, priority, tag]) => ({ text, priority, tag })) })
}
