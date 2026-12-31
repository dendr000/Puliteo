// Copyright (c) dendr000. MIT License.
// 들여쓰기 정리(Shift+Alt+F): 줄 앞 공백만 다시 계산한다. 줄을 나누거나 글자를 바꾸지 않는다. 화면(DOM)을 모르는 순수 함수.
//   - 중괄호 안은 한 단계 안으로, 중괄호 없는 if·for·while·else 의 본문도 한 단계 안으로
//   - 이어지는 줄(괄호 안, 문장 중간)은 첫 줄과의 간격을 유지하되 적어도 한 단계 안으로
//   - 여러 줄 문자열·주석의 안쪽과 C 의 # 줄은 건드리지 않는다
// Python 은 들여쓰기가 코드의 뜻이라 다루지 않는다.
(function (root) {
  const node = typeof module !== 'undefined' && module.exports
  const { tokenize } = node ? require('./code-tokens') : root.codeTokens

  const LANGUAGES = new Set(['java', 'javascript', 'c', 'cpp'])
  const PAIRS = new Map([['(', ')'], ['[', ']'], ['{', '}']])
  const CLOSERS = new Set([')', ']', '}'])
  const words = (text) => new Set(text.split(' '))
  const HEADERS = words('if for while switch catch synchronized with') // 뒤에 ( ) 와 본문이 오는 낱말
  const EXPRESSION_WORDS = words('return new throw yield')
  const ACCESS = words('public private protected')
  const TYPE_WORDS = words('class struct union namespace interface record extern')
  const BLOCK_WORDS = words('else do try finally const override noexcept final mutable static')
  // JavaScript 는 세미콜론을 생략할 수 있어, 앞줄 끝이나 이 줄 처음이 이런 것일 때만 이어지는 줄로 본다.
  const JS_OPEN_END = words('+ - * / % = == != <= >= < > && || ?? ? : & | ^ . ?. , => ! ~ const let var new typeof instanceof in of extends function class import export from else async')
  const JS_OPEN_START = words('. ?. ? : + - * / % = == != <= >= < > && || ?? & | ^ , => instanceof in')

  const widthOf = (space, tabSize) => {
    let width = 0
    for (const c of space) width += c === '\t' ? tabSize - (width % tabSize) : 1
    return width
  }

  // 반환: { ok: true, edits: [{ line(0부터), length: 바꿀 앞 공백의 글자 수, text }] }
  //   또는 { ok: false, reason: 'LANGUAGE' | 'UNCLOSED' | 'BRACKET' | 'UNSAFE', line(0부터, 있을 때만) }
  function reindent(source, language, unit) {
    if (!LANGUAGES.has(language)) return { ok: false, reason: 'LANGUAGE' }
    const lines = source.replace(/\r\n/g, '\n').split('\n')
    const { tokens, errorLine } = tokenize(lines.join('\n'), language)
    if (!tokens) return { ok: false, reason: 'UNCLOSED', line: errorLine }
    const spaces = lines.map((l) => /^[^\S\n]*/.exec(l)[0])
    const layout = computeIndents(tokens, spaces.map((s) => widthOf(s, unit)), language, unit)
    if (layout.errorLine !== undefined) return { ok: false, reason: 'BRACKET', line: layout.errorLine }
    const edits = []
    const result = lines.map((l, i) => {
      if (layout.frozen.has(i) || layout.indents[i] === undefined) return l // 빈 줄도 그대로 둔다(시작 코드에서 커서를 둘 자리)
      const text = ' '.repeat(layout.indents[i])
      if (text !== spaces[i]) edits.push({ line: i, length: spaces[i].length, text })
      return text + l.slice(spaces[i].length)
    })
    // 안전장치: 앞 공백을 뺀 글자가 하나라도 달라지면 적용하지 않는다.
    if (result.length !== lines.length || result.some((l, i) => l.trimStart() !== lines[i].trimStart())) return { ok: false, reason: 'UNSAFE' }
    return { ok: true, edits }
  }

  // 줄마다 새 앞 공백 칸 수를 계산한다. old: 줄마다 지금 칸 수.
  function computeIndents(tokens, old, language, unit) {
    const isC = language === 'c' || language === 'cpp'
    const indents = []
    const frozen = new Set() // 여러 줄 문자열·주석의 안쪽 줄과 # 줄
    for (const t of tokens) {
      for (let l = t.line + 1; l <= t.endLine; l++) frozen.add(l)
      if (t.type === 'directive') frozen.add(t.line)
    }
    const lineIndent = (l) => (indents[l] === undefined ? old[l] : indents[l])

    // 괄호 하나마다 틀(frame)을 쌓는다. kind: block(문장들) | list(쉼표로 나눈 항목들) | paren
    //   base: 닫는 괄호 줄의 칸 수, inner: 안쪽 줄의 칸 수
    //   statement: 지금 읽는 문장(없으면 null), controls: 본문을 기다리는 if·for 등, closed: 방금 끝난 문장의 controls(else 짝 찾기)
    const newFrame = (props) => ({ kind: 'block', base: 0, inner: 0, statement: null, controls: [], closed: [], labeled: false, ...props })
    const stack = [newFrame({ base: -unit })]
    const top = () => stack[stack.length - 1]

    function finish(frame) {
      frame.statement = null
      frame.closed = frame.controls
      frame.controls = []
    }

    // 이 조각 앞에서 문장이 끝났는가(세미콜론 없이 끝나는 경우)
    function endsBefore(frame, token) {
      const s = frame.statement
      if (!s || frame.kind !== 'block') return false
      if (s.annotation && token.text !== '(') return 'annotation'
      if (language === 'cpp' && s.first === 'template' && s.last === '>') return 'annotation'
      if (language !== 'javascript' || token.text === '{') return false
      return !s.header && !JS_OPEN_END.has(s.last) && !JS_OPEN_START.has(token.text)
    }

    const isLabel = (frame, token) => frame.isSwitch && (token.text === 'case' || token.text === 'default')

    // 문장의 첫 조각이 줄 처음에 있을 때의 칸 수
    function statementIndent(frame, token) {
      if (token.text === 'else') {
        const at = frame.closed.findLastIndex((c) => c.word === 'if')
        if (at >= 0) return frame.closed[at].indent
      }
      if (token.text === 'while') {
        const at = frame.closed.findLastIndex((c) => c.word === 'do')
        if (at >= 0) return frame.closed[at].indent
      }
      const control = frame.controls[frame.controls.length - 1]
      if (control) return control.indent + (token.text === '{' ? 0 : unit)
      if (isLabel(frame, token)) return frame.inner
      if (language === 'cpp' && ACCESS.has(token.text) && token.next === ':') return Math.max(0, frame.base)
      return frame.inner + (frame.labeled ? unit : 0)
    }

    // 줄의 첫 조각을 보고 그 줄의 칸 수를 정한다. own: 이 줄 자신의 지금 칸 수
    function indentFor(token, own) {
      const frame = top()
      if (frame.kind === 'paren') return lineIndent(frame.line) + Math.max(unit, own - old[frame.line])
      const s = frame.statement
      if (!s) return statementIndent(frame, token)
      const outermost = stack.length === 1 && isC
      return s.indent + Math.max(token.text === '{' || outermost ? 0 : unit, own - old[s.line])
    }

    function beforeToken(token) {
      const frame = top()
      const ended = token.firstInLine && !CLOSERS.has(token.text) && endsBefore(frame, token)
      if (ended === 'annotation') frame.statement = null
      else if (ended) finish(frame)
    }

    function startStatement(frame, token) {
      const control = frame.controls[frame.controls.length - 1]
      let indent = token.firstInLine ? lineIndent(token.line) : control && control.line === token.line ? control.indent : lineIndent(token.line)
      let header = HEADERS.has(token.text) && frame.kind === 'block'
      if (token.text === 'else' || token.text === 'while') {
        const at = frame.closed.findLastIndex((c) => c.word === (token.text === 'else' ? 'if' : 'do'))
        if (at >= 0) {
          indent = frame.closed[at].indent
          frame.controls = frame.closed.slice(0, at)
          if (token.text === 'while') header = false // do ... while (조건);
        }
      }
      frame.closed = []
      frame.statement = { indent, line: token.line, first: token.text, last: '', count: 0, header, expression: false, annotation: false, seen: new Set(), questions: 0 }
    }

    function addControl(frame, token) {
      frame.controls.push({ word: frame.statement.first, indent: frame.statement.indent, line: token.line })
      frame.statement = null
    }

    function openBrace(frame, token) {
      const s = frame.statement
      const props = { kind: 'block', line: token.line, close: '}' }
      if (!s && frame.kind === 'block') {
        // 문장 자리의 { : if·for 의 본문이거나 그냥 블록
        const control = frame.controls[frame.controls.length - 1]
        props.base = control ? control.indent : lineIndent(token.line)
        props.isSwitch = Boolean(control && control.word === 'switch')
        props.endsStatement = true
        return props
      }
      const last = s ? s.last : ''
      const has = (set) => s && [...set].some((w) => s.seen.has(w))
      const isCase = s && (s.first === 'case' || s.first === 'default') && frame.isSwitch
      const arrow = last === '->' || last === '=>'
      const expression = !isCase && (frame.kind !== 'block' || s.expression || arrow)
      props.isSwitch = Boolean(s && s.seen.has('switch'))
      props.isEnum = Boolean(s && s.seen.has('enum') && !s.seen.has('('))
      if (props.isEnum || /^([=([,:?]|return|\])$/.test(last) || (frame.kind !== 'block' && !last)) props.kind = 'list'
      else if (last === 'default' && s.first === 'export') props.kind = 'list'
      else if (language === 'cpp' && /^[\w>]+$/.test(last) && !s.seen.has('(') && !has(TYPE_WORDS) && !BLOCK_WORDS.has(last)) props.kind = 'list'
      if (isCase && arrow) props.kind = 'block'
      props.endsStatement = !expression && props.kind !== 'list' ? true : props.isEnum && frame.kind === 'block' && !s.expression
      props.base = props.endsStatement ? s.indent : lineIndent(token.line)
      return props
    }

    function addToken(token) {
      const text = token.type === 'text' ? '"' : token.text
      if (token.type === 'op' && CLOSERS.has(text)) return closeBracket(token)
      const frame = top()
      if (token.type === 'op' && text === ';' && frame.kind !== 'paren') {
        if (frame.isEnum) frame.kind = 'block' // enum 의 상수 목록이 끝나고 메서드가 시작된다
        if (!frame.statement) startStatement(frame, token)
        finish(frame)
        return true
      }
      if (token.type === 'op' && text === '{') {
        const props = openBrace(frame, token)
        if (frame.statement) note(frame.statement, text)
        else if (frame.kind === 'list') startStatement(frame, token)
        stack.push(newFrame({ ...props, inner: props.base + unit }))
        return true
      }
      if (frame.kind === 'paren') {
        if (PAIRS.has(text)) stack.push(newFrame({ kind: 'paren', line: token.line, close: PAIRS.get(text), base: lineIndent(token.line) }))
        else frame.statement = { ...(frame.statement || { seen: new Set() }), last: text }
        if (frame.statement) frame.statement.seen.add(text)
        return true
      }
      if (text === ',' && frame.kind === 'list') {
        frame.statement = null
        return true
      }
      if (!frame.statement) startStatement(frame, token)
      const s = frame.statement
      note(s, text)
      if (token.type === 'op' && PAIRS.has(text)) {
        stack.push(newFrame({ kind: 'paren', line: token.line, close: PAIRS.get(text), base: lineIndent(token.line) }))
        return true
      }
      if (frame.kind !== 'block') return true
      if (s.count === 1 && (text === 'else' || text === 'do')) addControl(frame, token)
      else if (text === ':' && s.questions === 0) {
        const isCase = isLabel(frame, { text: s.first })
        if (isCase) frame.labeled = true
        if (isCase || s.count === 2) frame.statement = null // case 1: / public: / 이름표:
      } else if (text === ':') s.questions--
      return true
    }

    // 문장을 읽어 가며 나중에 필요한 것만 적어 둔다.
    function note(s, text) {
      s.count++
      if (text === '?') s.questions++
      if ((text === '=' && s.last !== 'operator') || EXPRESSION_WORDS.has(text)) s.expression = true
      if (language === 'java') s.annotation = text === '@' || (s.annotation && text !== 'interface' && /^[@.]$/.test(s.last)) || (s.annotation && (text === '.' || text === '('))
      s.last = text
      s.seen.add(text)
    }

    function closeBracket(token) {
      const frame = top()
      if (stack.length === 1 || frame.close !== token.text) return false
      stack.pop()
      const parent = top()
      const s = parent.statement
      if (token.text === '}') {
        if (frame.endsStatement && parent.kind === 'block') finish(parent)
        else if (s) s.last = '}'
      } else if (s) {
        s.last = token.text
        if (s.header && token.text === ')') addControl(parent, token)
      }
      return true
    }

    const code = tokens.filter((t) => t.type !== 'comment' && t.type !== 'directive')
    let lastLine = -1
    code.forEach((t, i) => {
      t.firstInLine = t.line !== lastLine && !frozen.has(t.line)
      t.next = code[i + 1] ? code[i + 1].text : ''
      lastLine = t.endLine
    })

    let index = 0 // code 안에서 지금 조각의 번호
    for (const token of tokens) {
      const first = indents[token.line] === undefined && !frozen.has(token.line)
      if (token.type === 'directive') continue
      if (token.type === 'comment') {
        if (!first) continue
        // 주석은 바로 다음에 오는 코드와 같은 자리에 둔다. 다음이 닫는 괄호면 안쪽 자리에 둔다.
        const next = code[index]
        const frame = top()
        const closing = !next || CLOSERS.has(next.text)
        if (!closing) beforeToken({ ...next, firstInLine: true })
        else if (frame.kind === 'block' && language === 'javascript' && frame.statement && !frame.statement.header) finish(frame)
        indents[token.line] = Math.max(0, indentFor(closing ? { text: '' } : next, old[token.line]))
        continue
      }
      index++
      beforeToken(token)
      if (first) {
        const frame = top()
        indents[token.line] = Math.max(0, CLOSERS.has(token.text) && stack.length > 1 ? frame.base : indentFor(token, old[token.line]))
      }
      // 닫지 않은 ( 나 [ 때문에 } 가 어긋났으면 여는 쪽 줄을 알린다.
      if (!addToken(token)) return { errorLine: token.text === '}' && stack.length > 1 ? top().line : token.line }
    }
    if (stack.length > 1) return { errorLine: top().line }
    return { indents, frozen }
  }

  const api = { reindent, LANGUAGES }
  if (node) module.exports = api
  else root.reindentLib = api
})(typeof window !== 'undefined' ? window : globalThis)
