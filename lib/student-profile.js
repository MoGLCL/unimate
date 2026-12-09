import { personalities, selectedPersonality } from './personality.js'

export const profileFields = { fullName: 100, preferredName: 60, preferences: 400 }
export const studentUniversity = { en: 'Mansoura University', ar: 'جامعة المنصورة' }
export const studentFaculty = { en: 'Faculty of Specific Education', ar: 'كلية التربية النوعية' }

export const studentDepartments = [
  { en: 'Computer Teacher Preparation', ar: 'إعداد معلم الحاسب الآلي', programs: [
    { en: 'Computer Teacher Preparation', ar: 'إعداد معلم الحاسب الآلي' },
    { en: 'Computer Teacher Preparation in English', ar: 'إعداد معلم الحاسب الآلي باللغة الإنجليزية' },
  ] },
  { en: 'Educational Technology', ar: 'تكنولوجيا التعليم', programs: [
    { en: 'Educational Technology', ar: 'تكنولوجيا التعليم' },
    { en: 'Educational Technology for Special Needs', ar: 'تكنولوجيا التعليم لذوي الاحتياجات الخاصة' },
  ] },
  { en: 'Art Education', ar: 'التربية الفنية' },
  { en: 'Music Education', ar: 'التربية الموسيقية' },
  { en: 'Home Economics', ar: 'الاقتصاد المنزلي' },
  { en: 'Educational Media', ar: 'الإعلام التربوي' },
  { en: 'Educational Theatre', ar: 'المسرح التربوي' },
  { en: 'Educational and Psychological Sciences', ar: 'العلوم التربوية والنفسية' },
]
export const studentYears = [
  ...[1, 2, 3, 4].map((year) => ({ value: String(year), en: 'Year ' + year, ar: 'الفرقة ' + '١٢٣٤'[year - 1] })),
  { value: 'postgraduate', en: 'Postgraduate studies', ar: 'دراسات عليا' },
]
export const studentCampuses = [
  { en: 'Mansoura', ar: 'المنصورة' }, { en: 'Mit Ghamr', ar: 'ميت غمر' }, { en: 'Menyet El-Nasr', ar: 'منية النصر' },
]

export function studentPrograms(department, year) {
  if (!year || year === 'postgraduate') return []
  return studentDepartments.find((option) => option.ar === department)?.programs ?? []
}

function optionText(value = '') {
  return (value ?? '').toLowerCase().normalize('NFKC').trim().replace(/[أإآ]/gu, 'ا').replace(/ى/gu, 'ي')
    .replace(/[\u064b-\u065f\u0640]/gu, '').replace(/[٠-٩]/gu, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
}

function selectedOption(value, options) {
  const matching = options.find((option) => [option.value, option.en, option.ar].some((label) => label && optionText(label) === optionText(value)))
  return matching?.value ?? matching?.ar ?? ''
}

export function profileDraft(profile = {}) {
  const previousDepartment = optionText(profile.department).replace(/^قسم /u, '')
  const department = selectedOption(previousDepartment, studentDepartments) ||
    (/^(?:الحاسب الالي|الحاسب|كمبيوتر|معلم الحاسب|computer science|computer)$/u.test(previousDepartment) ? studentDepartments[0].ar : '')
  const previousYear = optionText(profile.year)
  const ordinal = ['الاولي', 'الثانيه', 'الثالثه', 'الرابعه'].indexOf(previousYear.replace(/^(?:الفرقة|الفرقه|فرقة) /u, '').replace(/ة/gu, 'ه'))
  const year = selectedOption(previousYear, studentYears) ||
    /^(?:ال)?فرق[ةه] ([1-4])$/u.exec(previousYear)?.[1] || (ordinal >= 0 ? String(ordinal + 1) : '')
  const programs = studentPrograms(department, year)
  return {
    fullName: profile.fullName ?? '', preferredName: profile.preferredName ?? '', preferences: profile.preferences ?? '',
    gender: ['male', 'female'].includes(profile.gender) ? profile.gender : '',
    department, year, campus: selectedOption(profile.campus, studentCampuses),
    program: selectedOption(profile.program, programs) || programs[0]?.ar || '',
    personality: selectedPersonality(profile),
  }
}

export function normalizeProfile(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  for (const [key, limit] of Object.entries({ ...profileFields, gender: 10, university: 120, faculty: 120,
    department: 120, year: 50, campus: 100, program: 120, personality: 24 })) {
    const raw = value[key] ?? ''
    if (typeof raw !== 'string' || raw.length > limit || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(raw)) return null
  }
  const draft = profileDraft(value)
  if ((value.department?.trim() && !draft.department) || (value.year?.trim() && !draft.year) ||
      (value.gender?.trim() && !draft.gender) || (value.campus?.trim() && !draft.campus) ||
      (value.university?.trim() && !selectedOption(value.university, [studentUniversity])) ||
      (value.faculty?.trim() && !selectedOption(value.faculty, [studentFaculty])) ||
      (value.program?.trim() && !selectedOption(value.program, studentPrograms(draft.department, draft.year))) ||
      (value.personality?.trim() && !Object.hasOwn(personalities, value.personality)) ||
      (draft.personality === 'custom' && !draft.preferences.trim())) return null
  return Object.fromEntries(Object.entries({
    ...draft, fullName: draft.fullName.replace(/\s+/gu, ' ').trim(),
    preferredName: draft.preferredName.replace(/\s+/gu, ' ').trim(),
    preferences: draft.preferences.trim(),
    university: studentUniversity.ar, faculty: studentFaculty.ar,
  }).filter(([, text]) => text))
}

export function profileComplete(profile) {
  return ['fullName', 'gender', 'university', 'faculty', 'department', 'year'].every((key) => Boolean(profile?.[key]))
}
