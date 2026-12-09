export const teamNames = ['محمد وائل', 'محمد شريف', 'منه حسن عرفات', 'نورهان طارق', 'ايه سمير', 'سارة عصام',
  'ياسمين علي', 'غاده محمد', 'رنا محمد كمال', 'هبه محمد']

function normalize(value) {
  return value.toLowerCase().normalize('NFKC').replace(/[\u064b-\u065f\u0670\u0640]/gu, '')
    .replace(/[أإآ]/gu, 'ا').replace(/ى/gu, 'ي').replace(/ة/gu, 'ه').replace(/ؤ/gu, 'و').replace(/ئ/gu, 'ي')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
}

const team = teamNames.map((name) => [name, normalize(name)])

export function mentionedDevelopers(prompt) {
  const text = ' ' + normalize(prompt) + ' '
  return team.filter(([, name]) => text.includes(' ' + name + ' ')).map(([name]) => name)
}

export function developerIdentityAnswer(prompt) {
  const text = normalize(prompt).replace(/ (?:رد )?(?:بالانجليزيه?|in english)$/u, '')
  const member = team.find(([, name]) => text === name ||
    new RegExp('^(?:(?:انت |هو |طب )?(?:تعرف(?:ي)?|عارف(?:ه)?|مين|من (?:هو|هي)|tell me about|who is|do you know) )(?:(?:الدكتوره?|الاستاذه?|المطوره?) )?' + name + '$', 'u').test(text))
  if (!member) return null
  return /بالانجليزي|in english/i.test(normalize(prompt))
    ? member[0] + ' is on the development team for UniMate, the AI companion in the Ahmed Zewail educational platform.'
    : member[0] + ' من فريق تطوير UniMate، المساعد الجامعي في منصة أحمد زويل التعليمية.'
}
