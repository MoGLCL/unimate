import { useEffect, useMemo, useRef, useState } from 'react'
import { common, createLowlight } from 'lowlight'
import { attachmentExtension } from '../lib/attachment-formats.js'
import { Icon } from './interface.jsx'

const highlighter = createLowlight(common)
let grammarLibrary
const languageNames = {
  js: 'JavaScript', javascript: 'JavaScript', jsx: 'JSX', ts: 'TypeScript', typescript: 'TypeScript', tsx: 'TSX',
  py: 'Python', python: 'Python', css: 'CSS', scss: 'SCSS', less: 'Less', html: 'HTML', xml: 'XML', json: 'JSON',
  sql: 'SQL', sh: 'Shell', shell: 'Shell', bash: 'Bash', ps1: 'PowerShell', powershell: 'PowerShell', c: 'C', cpp: 'C++',
  cs: 'C#', csharp: 'C#', fsharp: 'F#', php: 'PHP', yml: 'YAML', yaml: 'YAML', md: 'Markdown', markdown: 'Markdown', java: 'Java', kotlin: 'Kotlin',
  go: 'Go', rust: 'Rust', ruby: 'Ruby', swift: 'Swift', dart: 'Dart', lua: 'Lua', perl: 'Perl', elixir: 'Elixir',
  haskell: 'Haskell', scala: 'Scala', clojure: 'Clojure', dockerfile: 'Dockerfile', makefile: 'Makefile',
  cmake: 'CMake', ini: 'INI', toml: 'TOML', protobuf: 'Protocol Buffers', vbnet: 'Visual Basic',
}
const sourceNames = {
  dockerfile: 'dockerfile', containerfile: 'dockerfile', makefile: 'makefile', gnumakefile: 'makefile',
  'cmakelists.txt': 'cmake', gemfile: 'ruby', rakefile: 'ruby', podfile: 'ruby',
  '.bashrc': 'bash', '.zshrc': 'bash', '.gitignore': 'ini', '.editorconfig': 'ini',
}
const sourceAliases = {
  js: 'javascript', cjs: 'javascript', mjs: 'javascript', mts: 'typescript', cts: 'typescript', ts: 'typescript',
  py: 'python', pyw: 'python', pyi: 'python', cs: 'csharp', csx: 'csharp', fs: 'fsharp', fsx: 'fsharp',
  php3: 'php', php4: 'php', php5: 'php', phtml: 'php', h: 'c', cc: 'cpp', cxx: 'cpp', hpp: 'cpp', hxx: 'cpp',
  kt: 'kotlin', kts: 'kotlin', rs: 'rust', rb: 'ruby', ps1: 'powershell', psm1: 'powershell',
  zsh: 'bash', sh: 'bash', yml: 'yaml', htm: 'html', svg: 'xml', xsl: 'xml', xsd: 'xml',
  vue: 'html', svelte: 'html', jsonc: 'json', json5: 'javascript', ex: 'elixir', exs: 'elixir',
  hs: 'haskell', clj: 'clojure', cljs: 'clojure', pl: 'perl', pm: 'perl', proto: 'protobuf', vb: 'vbnet',
}
const proseExtensions = new Set(['', 'txt', 'text', 'log', 'csv', 'tsv', 'pdf', 'doc', 'docx', 'pptx', 'xlsx'])

export function codeHeaderLanguage(label) {
  const name = label.trim().toLowerCase()
  const language = Object.hasOwn(sourceAliases, name) ? sourceAliases[name] : name
  if (highlighter.registered(language) || Object.hasOwn(languageNames, language)) return language
}

export function sourceLanguage(name) {
  const normalized = name.toLowerCase()
  if (Object.hasOwn(sourceNames, normalized)) return sourceNames[normalized]
  if (/^\.env(?:\.|$)/u.test(normalized)) return 'ini'
  const extension = attachmentExtension(normalized)
  if (proseExtensions.has(extension) || !/^[a-z0-9#+-]{1,24}$/u.test(extension)) return undefined
  return Object.hasOwn(sourceAliases, extension) ? sourceAliases[extension] : extension
}

function renderHighlights(nodes) {
  return nodes.map((node, index) => node.type === 'text' ? node.value
    : <span key={index} className={node.properties?.className?.join(' ')}>{renderHighlights(node.children)}</span>)
}

export function CodeBlock({ text, language, copy: t }) {
  const code = useRef(null)
  const timer = useRef(null)
  const [feedback, setFeedback] = useState(null)
  const [extended, setExtended] = useState(null)
  const eligible = Boolean(language) && text.length <= 16_000

  useEffect(() => () => clearTimeout(timer.current), [])
  useEffect(() => {
    if (!eligible || highlighter.registered(language) || extended) return
    let active = true
    grammarLibrary ??= import('lowlight').then(({ all }) => createLowlight(all))
    void grammarLibrary.then((library) => { if (active) setExtended(library) }).catch(() => {})
    return () => { active = false }
  }, [eligible, extended, language])

  const highlighted = useMemo(() => {
    if (!eligible) return text
    const library = highlighter.registered(language) ? highlighter : extended
    if (!library?.registered(language)) return text
    try {
      return renderHighlights(library.highlight(language, text).children)
    } catch {
      return text
    }
  }, [eligible, extended, language, text])

  async function copyBlock() {
    try {
      await navigator.clipboard.writeText(text)
      if (!code.current) return
      setFeedback('codeCopied')
    } catch {
      if (!code.current) return
      const selection = window.getSelection()
      if (!selection) return
      const previous = Array.from({ length: selection.rangeCount }, (_, index) => selection.getRangeAt(index).cloneRange())
      const range = document.createRange()
      range.selectNodeContents(code.current)
      selection.removeAllRanges()
      selection.addRange(range)
      let copied = false
      try {
        copied = document.execCommand('copy')
      } catch {}
      if (copied) {
        selection.removeAllRanges()
        previous.forEach((selected) => selection.addRange(selected))
      }
      setFeedback(copied ? 'codeCopied' : 'codeCopySelection')
    }
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setFeedback(null), 2_000)
  }

  const label = language ? (Object.hasOwn(languageNames, language) ? languageNames[language] : language) : t.codeBlock
  return <div className="code-block">
    <div className="code-block-header">
      <bdi>{label}</bdi>
      <button type="button" className="code-copy-button" onClick={copyBlock} title={t.copyCode}
        aria-label={t.copyCode + ' · ' + label}>
        <Icon name={feedback === 'codeCopied' ? 'check' : 'copy'} /><span>{feedback === 'codeCopied' ? t.codeCopied : t.copyCode}</span>
      </button>
      <span role="status" className="sr-only">{feedback && t[feedback]}</span>
    </div>
    <pre tabIndex={0} dir="ltr" aria-label={label}><code ref={code}>{highlighted}</code></pre>
    {feedback === 'codeCopySelection' && <p className="code-copy-selection">{t.codeCopySelection}</p>}
  </div>
}
