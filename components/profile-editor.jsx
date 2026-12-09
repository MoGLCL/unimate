import { useId, useRef, useState } from 'react'
import { profileDraft, profileFields, studentCampuses, studentDepartments, studentFaculty, studentPrograms, studentUniversity,
  studentYears } from '../lib/student-profile.js'
import { personalities } from '../lib/personality.js'
import { Icon } from './interface.jsx'
import { fitPopover, useAnchoredPopover } from './anchored-popover.js'

const labels = {
  en: {
    fullName: 'Full name', preferredName: 'Nickname', gender: 'Gender', university: 'University', faculty: 'Faculty',
    department: 'Department', year: 'Academic year', campus: 'Campus or branch', program: 'Program',
    personality: 'UniMate personality', preferences: 'Custom style', male: 'Male', female: 'Female', choose: 'Select',
    stylePlaceholder: 'For example, explain with short diagrams and a step-by-step example.',
    description: 'Add the details you want UniMate to use in your chats.',
    save: 'Save profile', later: 'Later', error: 'Could not save your profile. Check the fields and try again.',
  },
  ar: {
    fullName: 'الاسم الكامل', preferredName: 'الاسم اللي تحب نناديك بيه', gender: 'النوع', university: 'الجامعة', faculty: 'الكلية',
    department: 'القسم', year: 'الفرقة الدراسية', campus: 'الفرع أو الحرم الجامعي', program: 'البرنامج الدراسي',
    personality: 'شخصية UniMate', preferences: 'طريقتك المخصصة', male: 'ذكر', female: 'أنثى', choose: 'اختار',
    stylePlaceholder: 'مثلاً اشرح بهدوء، خطوة خطوة، ومع كل فكرة مثال صغير.',
    description: 'ضيف البيانات اللي تحب UniMate يستخدمها في محادثاتك.',
    save: 'حفظ البيانات', later: 'بعدين', error: 'البيانات متحفظتش. راجع الخانات وجرّب تاني.',
  },
}

function ProfilePicker({ id, name, value, choices, placeholder, onChange }) {
  const trigger = useRef(null)
  const panel = useRef(null)
  const [open, setOpen] = useState(false)
  useAnchoredPopover(open, panel, trigger)

  return <>
    <input type="hidden" name={name} value={value} />
    <button ref={trigger} id={id} type="button" className="profile-select glass-control" popoverTarget={id + '-choices'}
      aria-expanded={open} aria-haspopup="listbox" aria-labelledby={id + '-label ' + id + '-value'}>
      <span id={id + '-value'}>{choices.find(([option]) => option === value)?.[1] ?? placeholder}</span><Icon name="chevron" />
    </button>
    <div ref={panel} id={id + '-choices'} className="profile-options anchored-menu liquid-menu" popover="auto"
      role="listbox" aria-labelledby={id + '-label'} onToggle={(event) => {
        const visible = event.newState === 'open'
        setOpen(visible)
        if (visible) {
          fitPopover(panel.current, trigger.current)
          const selected = panel.current.querySelector('[aria-selected="true"]') ?? panel.current.querySelector('button')
          selected?.focus()
        }
      }} onKeyDown={(event) => {
        const buttons = Array.from(event.currentTarget.querySelectorAll('button'))
        const index = buttons.indexOf(document.activeElement)
        const next = { ArrowDown: (index + 1) % buttons.length,
          ArrowUp: (index + buttons.length - 1) % buttons.length, Home: 0, End: buttons.length - 1 }[event.key]
        if (next === undefined) return
        event.preventDefault()
        buttons[next].focus()
      }}>
      {choices.map(([option, label]) => <button type="button" key={option} role="option" aria-selected={option === value}
        onClick={() => {
          panel.current.hidePopover()
          trigger.current.focus()
          onChange(option)
        }}>{label}{option === value && <Icon name="check" />}</button>)}
    </div>
  </>
}

export function ProfileEditor({ locale, profile, onSave, onClose }) {
  const t = labels[locale]
  const prefix = useId()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [values, setValues] = useState(() => profileDraft(profile))
  const programs = studentPrograms(values.department, values.year)
  const localized = (options) => options.map((option) => [option.value ?? option.ar, option[locale]])

  function select(name, value) {
    setError('')
    setValues((current) => {
      const next = { ...current, [name]: value }
      if (name === 'department' || name === 'year') {
        const choices = studentPrograms(next.department, next.year)
        if (!choices.some((option) => option.ar === next.program)) next.program = choices[0]?.ar ?? ''
      }
      return next
    })
  }

  function picker(name, choices) {
    return <div className="profile-field">
      <label htmlFor={prefix + name} id={prefix + name + '-label'}>{t[name]}</label>
      <ProfilePicker id={prefix + name} name={name} value={values[name]} choices={choices}
        placeholder={t.choose} onChange={(value) => select(name, value)} />
    </div>
  }

  async function save(event) {
    event.preventDefault()
    if (busy) return
    const fields = Object.fromEntries(new FormData(event.currentTarget))
    setBusy(true)
    setError('')
    try {
      const result = await fetch('/api/profile', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(fields),
      })
      if (!result.ok) throw new Error('Save failed')
      onSave((await result.json()).profile)
    } catch {
      setError(t.error)
    } finally {
      setBusy(false)
    }
  }

  return <form className="profile-editor" method="dialog" onSubmit={save}>
    <p>{t.description}</p>
    <div className="profile-fields">
      {['fullName', 'preferredName'].map((name) => <div className="profile-field" key={name}>
        <label htmlFor={prefix + name} id={prefix + name + '-label'}>{t[name]}</label>
        <input id={prefix + name} name={name} maxLength={profileFields[name]} defaultValue={values[name]}
          autoComplete={name === 'fullName' ? 'name' : 'nickname'} dir="auto" />
      </div>)}
      {picker('gender', [['male', t.male], ['female', t.female]])}
      {picker('campus', [['', t.choose], ...localized(studentCampuses)])}
      {[['university', studentUniversity], ['faculty', studentFaculty]].map(([name, option]) => <div className="profile-field" key={name}>
        <label htmlFor={prefix + name}>{t[name]}</label>
        <input id={prefix + name} readOnly value={option[locale]} />
        <input type="hidden" name={name} value={option.ar} />
      </div>)}
      {picker('department', localized(studentDepartments))}
      {picker('year', localized(studentYears))}
      {programs.length > 1 && picker('program', localized(programs))}
      {picker('personality', Object.entries(personalities).map(([name, option]) => [name, option[locale]]))}
      {values.personality === 'custom' && <div className="profile-field profile-wide">
        <label htmlFor={prefix + 'preferences'}>{t.preferences}</label>
        <textarea id={prefix + 'preferences'} name="preferences" maxLength={profileFields.preferences} rows={3} dir="auto"
          required placeholder={t.stylePlaceholder} value={values.preferences}
          onChange={(event) => select('preferences', event.target.value)} />
      </div>}
      {values.personality !== 'custom' && values.preferences && <input name="preferences" type="hidden" value={values.preferences} />}
    </div>
    {error && <p className="settings-error" role="alert">{error}</p>}
    <div className="delete-actions">
      <button className="glass-control retry-button" type="button" disabled={busy} onClick={onClose}>{t.later}</button>
      <button className="glass-control retry-button" type="submit" disabled={busy}>{t.save}</button>
    </div>
  </form>
}
