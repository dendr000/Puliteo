// Copyright (c) dendr000. MIT License.
// Java 이름 바꾸기와 정의 찾기, 메서드 목록(같은 파일 안). 화면(DOM)을 모르는 순수 함수. 분석은 java-symbols.js 가 한다.
// 확실하지 않으면 바꾸지 않고 이유를 돌려준다.
(function (root) {
  const node = typeof module !== 'undefined' && module.exports
  const { analyze, textOf, INTERFACES } = node ? require('./java-symbols') : root.javaSymbols
  const { KEYWORDS } = node ? require('./java-scope') : root.javaScope
  const { KNOWN } = node ? require('./java-diagnostics') : root.javaDiagnostics

  // 실행·채점이 이 이름을 찾는다.
  const FIXED = new Set(['main', 'solution', 'Main', 'Solution'])
  // 모든 클래스가 물려받는 메서드
  const OBJECT = new Set('toString equals hashCode clone finalize getClass notify notifyAll wait'.split(' '))
  const RESERVED = new Set(['var', 'yield', 'record', '_'])
  const NAME = /^[\p{L}_$][\p{L}\p{N}_$]*$/u

  const refuse = (reason) => ({ ok: false, reason })
  const rangeOf = (t) => ({ line: t.line, column: t.column, length: t.text.length })
  const doubtful = (a, i) => `${a.tokens[i].line + 1}번째 줄의 '${a.tokens[i].text}' 이(가) 같은 것인지 확실하지 않아 바꾸지 않았습니다`

  // 줄·칸(0부터)에 있는 낱말의 번호. 없으면 -1.
  function tokenAt(a, line, column) {
    return a.tokens.findIndex((t) => t.type === 'word' && t.line === line && t.column <= column && column <= t.column + t.text.length)
  }

  // 이 클래스와 상속으로 이어진 모든 클래스(위아래)
  function family(a, cls) {
    const found = new Set([cls])
    for (let size = 0; size !== found.size; ) {
      size = found.size
      for (const c of a.classes) {
        const ups = c.supers.map((s) => s.cls)
        if (found.has(c)) for (const up of ups) found.add(up)
        else if (ups.some((up) => found.has(up))) found.add(c)
      }
    }
    return found
  }

  // 이 이름의 메서드를 이 파일에 없는 곳에서 물려받을 수 있는가
  const isInherited = (relatives, name) => [...relatives].some((c) => c.inherits.some((from) => !from || INTERFACES[from].has(name)))

  // 바꿀 수 없는 이유. 바꿀 수 있으면 ''.
  function blocked(a, s) {
    if (FIXED.has(s.name)) return `'${s.name}' 은(는) 실행과 채점에 쓰는 이름이라 바꿀 수 없습니다`
    if (s.kind === 'pattern' || s.kind === 'component') return '이 종류의 이름(instanceof 변수, record 항목)은 아직 바꿀 수 없습니다'
    if (s.kind === 'method') {
      if (OBJECT.has(s.name) || s.set.has('@Override')) return `'${s.name}' 은(는) 물려받은 메서드라 바꿀 수 없습니다`
      const relatives = family(a, s.owner)
      const same = [...relatives].flatMap((c) => c.methods.get(s.name) || [])
      // 같은 클래스 안에서 인수 개수가 모두 다르면 어느 것을 부르는지 개수로 안다.
      const isCountable = same.every((m) => m.owner === s.owner && !m.varargs) && new Set(same.map((m) => m.count)).size === same.length
      if (same.length > 1 && !isCountable) return `이름이 '${s.name}' 인 메서드가 여러 개라 바꿀 수 없습니다`
      if (!s.set.has('static') && !s.set.has('private') && isInherited(relatives, s.name)) return `'${s.name}' 이(가) 물려받은 메서드일 수 있어 바꿀 수 없습니다`
    }
    // 무엇을 가리키는지 모르는 같은 이름이 있으면, 바꾼 뒤 그곳만 남을 수 있다.
    const [doubt] = doubts(a, s)
    return doubt === undefined ? '' : doubtful(a, doubt)
  }

  // 이 선언을 가리키는지 확실하지 않은 자리들(낱말 번호)
  function doubts(a, s) {
    const same = s.kind === 'method' ? [...family(a, s.owner)].flatMap((c) => c.methods.get(s.name) || []) : []
    const unclear = same.length > 1 ? same.flatMap((m) => m.unclear) : []
    const isMember = Boolean(s.owner) && s.kind !== 'type'
    const unknown = a.unknown.filter((u) => a.tokens[u.token].text === s.name && (!u.member || isMember)).map((u) => u.token)
    return [...new Set([...unclear, ...unknown])]
  }

  // 커서를 옮길 때마다 부르므로 마지막 코드의 분석을 다시 쓴다(결과를 고치지 않는다).
  let last = { source: null, analysis: null }
  function analyzeOnce(source) {
    if (last.source !== source) last = { source, analysis: analyze(source) }
    return last.analysis
  }

  // 줄·칸(0부터)에 있는 이름의 선언. 반환: { ok: true, a(분석), at(낱말 번호), symbol } 또는 { ok: false, reason }
  function find(source, line, column) {
    const a = analyzeOnce(source)
    if (!a.tokens) return refuse(`${a.errorLine + 1}번째 줄의 괄호나 따옴표 짝이 안 맞아 찾을 수 없습니다`)
    const at = tokenAt(a, line, column)
    const symbol = at < 0 ? null : a.bound[at]
    if (!symbol) return refuse('이 파일에서 선언한 이름이 아닙니다')
    return { ok: true, a, at, symbol }
  }

  // 정의가 있는 자리. 반환: { ok: true, from(누른 낱말), to(선언) } 또는 { ok: false, reason }
  function definitionAt(source, line, column) {
    const f = find(source, line, column)
    return f.ok ? { ok: true, from: rangeOf(f.a.tokens[f.at]), to: rangeOf(f.a.tokens[f.symbol.token]) } : f
  }

  // 이름을 바꿀 수 있는 자리인가. 반환: { ok: true, range, name } 또는 { ok: false, reason }
  function renameTarget(source, line, column) {
    const f = find(source, line, column)
    if (!f.ok) return f
    const reason = blocked(f.a, f.symbol)
    return reason ? refuse(reason) : { ok: true, range: rangeOf(f.a.tokens[f.at]), name: f.symbol.name }
  }

  // 반환: { ok: true, edits: [{ line, column, length }] } 또는 { ok: false, reason }
  function renameAt(source, line, column, newName) {
    const f = find(source, line, column)
    if (!f.ok) return f
    const { a, symbol } = f
    const reason = blocked(a, symbol)
    if (reason) return refuse(reason)
    if (!NAME.test(newName)) return refuse('이름은 글자나 _ 로 시작하고 글자, 숫자, _ 만 쓸 수 있습니다')
    if (KEYWORDS.has(newName) || RESERVED.has(newName)) return refuse(`'${newName}' 은(는) 자바가 쓰는 말이라 이름으로 쓸 수 없습니다`)
    if (newName === symbol.name) return { ok: true, edits: [] }
    const taken = refuse(`'${newName}' 은(는) 이미 쓰는 이름이라 바꾸지 않았습니다`)
    if (FIXED.has(newName) || (symbol.kind === 'method' && OBJECT.has(newName)) || (symbol.kind === 'type' && KNOWN.has(newName))) return taken
    if (symbol.kind === 'method') {
      const relatives = family(a, symbol.owner)
      if ([...relatives].some((c) => c.methods.has(newName)) || [...relatives].some((c) => c.inherits.some((from) => from && INTERFACES[from].has(newName)))) return taken
    }
    const places = [symbol.token, ...symbol.refs]
    const edits = places.map((i) => rangeOf(a.tokens[i])).sort((x, y) => x.line - y.line || x.column - y.column)
    // 안전장치: 바꾼 코드를 다시 분석해 모든 낱말이 전과 같은 선언을 가리킬 때만 허락한다.
    const b = analyze(applyEdits(source, edits, newName))
    if (!b.tokens || !sameLinks(a, b)) return taken
    return { ok: true, edits }
  }

  function applyEdits(source, edits, text) {
    const lines = source.split('\n')
    for (const e of [...edits].reverse()) lines[e.line] = lines[e.line].slice(0, e.column) + text + lines[e.line].slice(e.column + e.length)
    return lines.join('\n')
  }

  function sameLinks(a, b) {
    if (a.tokens.length !== b.tokens.length || a.duplicates !== b.duplicates || a.unknown.length !== b.unknown.length) return false
    const declaredAt = (s) => (s ? s.token : -1)
    return a.bound.every((s, i) => declaredAt(s) === declaredAt(b.bound[i])) && a.unknown.every((u, i) => u.token === b.unknown[i].token)
  }

  // 메서드 목록. 반환: [{ name, detail, kind: 'type' | 'method' | 'constructor' | 'field', range, end: { line, column }, children }]
  function outline(source) {
    const a = analyze(source)
    if (!a.tokens) return []
    const endOf = (i) => ({ line: a.tokens[i].endLine, column: a.tokens[i].column + a.tokens[i].text.length })
    const text = (from, to) => textOf(a.tokens, from, to)
    const item = (cls) => ({
      name: cls.name,
      detail: '',
      kind: 'type',
      range: rangeOf(a.tokens[cls.symbol.token]),
      end: endOf(cls.close),
      children: cls.members.flatMap((m) => {
        if (m.kind === 'type') return [item(m.cls)]
        if (m.kind === 'field') return m.names.map((d) => ({ name: a.tokens[d.at].text, detail: text(m.read.path[0], m.read.next), kind: 'field', range: rangeOf(a.tokens[d.at]), end: endOf(d.at), children: [] }))
        if (m.kind !== 'method' && m.kind !== 'constructor') return []
        const signature = m.paren >= 0 ? text(m.paren, a.pair[m.paren] + 1) : ''
        return [{ name: a.tokens[m.at].text + signature, detail: m.read ? text(m.read.path[0], m.read.next) : '', kind: m.kind, range: rangeOf(a.tokens[m.at]), end: endOf(Math.min(m.end, a.tokens.length - 1)), children: [] }]
      }),
    })
    return a.classes.filter((c) => c.symbol && !c.outer).map(item)
  }

  const api = { definitionAt, renameTarget, renameAt, outline, find, doubts, rangeOf }
  if (node) module.exports = api
  else root.javaRename = api
})(typeof window !== 'undefined' ? window : globalThis)
