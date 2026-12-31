// Copyright (c) dendr000. MIT License.
// 커서 자리에서 쓸 것을 찾는다: 점 앞 식의 타입에 맞는 제안 목록, 지금 채우는 메서드의 인수, 메서드 설명. 화면을 모르는 순수 함수.
// 타입은 java-symbols.js 의 분석을 쓴다. 모르면 추측하지 않고 빈 결과를 돌려준다.
(function (root) {
  const node = typeof module !== 'undefined' && module.exports
  const { analyze, textOf } = node ? require('./java-symbols') : root.javaSymbols
  const { tokenize } = node ? require('./code-tokens') : root.codeTokens
  const { KEYWORDS } = node ? require('./java-scope') : root.javaScope
  const { returnType } = node ? require('./java-chain-types') : root.javaChainTypes
  const md = node ? require('./member-data') : root.memberData
  const { parseJavaClasses } = node ? require('./java-classes') : root.javaClasses

  const LIMIT = 200000
  const PROBE = 'probe$'
  // 앞이 무엇인지 몰라도 결과가 뻔한 메서드
  const SURE = { trim: 'String', substring: 'String', toLowerCase: 'String', toUpperCase: 'String', toString: 'String', nextLine: 'String', strip: 'String', toCharArray: 'array', split: 'array' }

  const place = (source, offset) => ({ line: source.slice(0, offset).split('\n').length - 1, column: offset - source.lastIndexOf('\n', offset - 1) - 1 })
  const isBefore = (t, p) => t.line < p.line || (t.line === p.line && t.column < p.column)

  // 쓰다 만 코드라 괄호 짝이 안 맞을 때: 커서 앞까지만 남기고 열린 괄호를 모두 닫는다. 못 읽으면 ''.
  function closeOpen(prefix) {
    const read = tokenize(prefix.replace(/\r\n/g, '\n'), 'java')
    if (!read.tokens) return ''
    const closers = []
    for (const t of read.tokens) {
      if (t.type !== 'op') continue
      if (t.text === '(') closers.push(')')
      else if (t.text === '[') closers.push(']')
      else if (t.text === '{') closers.push(';}')
      else if (/^[)\]}]$/.test(t.text)) closers.pop()
    }
    return prefix + closers.reverse().join('')
  }
  function analyzeFirst(texts) {
    for (const text of texts) {
      const a = text() && analyze(text())
      if (a && a.tokens) return a
    }
    return null
  }

  // 점 뒤에 올 수 있는 것. 치던 낱말은 wordStart~offset, receiver 는 점 앞의 글자(member-data.js 의 receiverOf 결과).
  function membersAt(source, wordStart, offset, receiver) {
    const before = () => md.membersFor('java', source, receiver, offset)
    if (source.length > LIMIT) return before()
    const prefix = source.slice(0, wordStart) + PROBE + ' ' // 아직 안 쓴 이름 자리에 가짜 이름을 넣고 분석한다
    const a = analyzeFirst([() => prefix + source.slice(offset), () => closeOpen(prefix)])
    if (!a) return before()
    const p = place(source, wordStart)
    const at = a.tokens.findIndex((t) => t.line === p.line && t.column === p.column && t.text === PROBE)
    if (at < 2) return before() // 주석이나 문자열 안
    const type = a.receivers.get(at)
    const list = type && md.membersOfType(type, parseJavaClasses(source))
    if (list) return list
    const last = at - 2
    if (a.tokens[last].type === 'word') {
      const symbol = a.bound[last]
      return symbol && symbol.lambda ? [] : before()
    }
    if (a.tokens[last].text !== ')') return []
    const name = a.tokens[a.pair[last] - 1]
    const sure = name && Object.hasOwn(SURE, name.text) ? SURE[name.text] : null
    return sure ? md.membersOfType({ name: sure === 'array' ? '?' : sure, args: [], dims: sure === 'array' ? 1 : 0, cls: null }, []) : []
  }

  // ---- 메서드 모양 ----
  // 자동 완성에서 괄호 안에 넣는 자리표시를 읽기 좋은 이름으로 바꾼다.
  const NAMES = { '" "': '구분할 글자', '"%d"': '서식', '"%d%n"': '서식', null: '비교 방법', 'x -> ': 'x -> 할 일', '(k, v) -> ': '(k, v) -> 할 일', 'Integer::sum': '합치는 방법' }
  const parameterNames = (params) => params.replace(/\$\{\d+(?::([^}]*))?\}/g, (_all, name) => (name === undefined ? '값' : Object.hasOwn(NAMES, name) ? NAMES[name] : name))

  const typeText = (type) => (!type || type.name === '?' ? '' : type.name + (type.args.length > 0 && type.args.every(typeText) ? '<' + type.args.map(typeText).join(', ') + '>' : '') + '[]'.repeat(type.dims))

  // 'int add(int a, int b)' -> { label, doc, parameters: [[시작, 끝], ...] }
  function signature(label, doc) {
    const open = label.indexOf('(')
    const parameters = []
    let depth = 0
    let start = open + 1
    for (let i = open; i < label.length; i++) {
      const c = label[i]
      if ('([{<'.includes(c)) depth++
      else if (')]}'.includes(c) || (c === '>' && label[i - 1] !== '-')) depth--
      if ((c === ',' && depth === 1) || (depth === 0 && c === ')')) {
        if (label.slice(start, i).trim()) parameters.push([start + (label[start] === ' ' ? 1 : 0), i])
        start = i + 1
        if (depth === 0) break
      }
    }
    return { label, doc, parameters }
  }

  // i 번 낱말이 부르는 메서드(또는 new 뒤의 생성자)의 모양들. 모르면 빈 목록.
  function signaturesOf(a, i) {
    const T = a.tokens
    const symbol = a.bound[i]
    if (symbol && symbol.token === i) return [] // 선언 자리
    if (symbol && symbol.kind === 'method') {
      return symbol.owner.methods.get(symbol.name).map((m) => signature(textOf(T, m.read.path[0], m.read.next) + ' ' + m.name + textOf(T, m.token + 1, a.pair[m.token + 1] + 1), ''))
    }
    if (symbol && symbol.kind === 'type') {
      let start = i
      while (start > 1 && T[start - 1].text === '.') start -= 2
      if (!symbol.cls || start === 0 || T[start - 1].text !== 'new') return []
      const heads = symbol.cls.members.filter((m) => m.kind === 'constructor' && m.paren >= 0).map((m) => m.paren)
      if (heads.length === 0 && symbol.cls.paren !== undefined) heads.push(symbol.cls.paren) // record
      return heads.map((paren) => signature(symbol.name + textOf(T, paren, a.pair[paren] + 1), ''))
    }
    const type = a.receivers.get(i)
    if (!type || type.cls) return []
    const item = (md.membersOfType(type, []) || []).find((m) => m.name === T[i].text && m.params !== null)
    if (!item) return []
    const returns = typeText(returnType(type, item.name))
    return [signature((returns ? returns + ' ' : '') + item.name + '(' + parameterNames(item.params) + ')', item.detail)]
  }

  // 닫는 꺾쇠에서 짝이 되는 여는 꺾쇠로. 제네릭이 아니면(비교 연산) 그대로.
  function skipAngles(T, i) {
    let depth = 0
    for (let k = i; k > 0; k--) {
      if (T[k].text === '>') depth++
      else if (T[k].text === '<' && --depth === 0) return T[k - 1].type === 'word' ? k : i
      else if (T[k].type !== 'word' && !/^[,.?[\]&<]$/.test(T[k].text)) return i
    }
    return i
  }

  // 커서가 들어 있는 괄호의 메서드와 몇 번째 인수인지. 반환: { signatures, active(모양 번호), parameter(인수 번호) } 또는 null
  function callAt(source, offset) {
    if (source.length > LIMIT) return null
    const a = analyzeFirst([() => source, () => closeOpen(source.slice(0, offset))])
    if (!a) return null
    const T = a.tokens
    const p = place(source, offset)
    let commas = 0
    let i = T.length - 1
    while (i >= 0 && !isBefore(T[i], p)) i--
    for (; i >= 0; i--) {
      if (T[i].type !== 'op') continue
      const c = T[i].text
      if (c === ')' || c === ']' || c === '}') i = a.pair[i]
      else if (c === '>') i = skipAngles(T, i)
      else if (c === ',') commas++
      else if (c === '[') commas = 0
      else if (c === '{' || c === ';') return null
      else if (c === '(') {
        let name = i - 1
        if (name >= 0 && T[name].text === '>') name = skipAngles(T, name) - 1
        if (name >= 0 && T[name].type === 'word' && T[name].text !== 'return') {
          if (KEYWORDS.has(T[name].text)) return null
          const signatures = signaturesOf(a, name)
          if (signatures.length === 0) return null
          const active = Math.max(0, signatures.findIndex((s) => s.parameters.length > commas))
          return { signatures, active, parameter: Math.max(0, Math.min(commas, signatures[active].parameters.length - 1)) }
        }
        commas = 0 // 계산을 묶은 괄호는 지나간다
      }
    }
    return null
  }

  // 메서드 이름 위의 설명. 반환: { labels, doc, line, column, length } 또는 null
  function methodInfoAt(source, offset) {
    if (source.length > LIMIT) return null
    const a = analyze(source)
    if (!a.tokens) return null
    const p = place(source, offset)
    const i = a.tokens.findIndex((t) => t.type === 'word' && t.line === p.line && t.column <= p.column && p.column <= t.column + t.text.length)
    if (i < 0 || !a.tokens[i + 1] || !/^[(<]$/.test(a.tokens[i + 1].text)) return null
    const signatures = signaturesOf(a, i)
    if (signatures.length === 0) return null
    return { labels: signatures.map((s) => s.label), doc: signatures[0].doc, line: a.tokens[i].line, column: a.tokens[i].column, length: a.tokens[i].text.length }
  }

  const api = { membersAt, callAt, methodInfoAt, closeOpen, analyzeFirst, skipAngles }
  if (node) module.exports = api
  else root.javaCursor = api
})(typeof window !== 'undefined' ? window : globalThis)
