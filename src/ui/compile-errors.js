// Copyright (c) dendr000. MIT License.
// 컴파일러·실행기가 내놓은 오류 글자에서 "내 풀이의 몇 번째 줄"인지 읽는다. 화면(DOM)과 Monaco 를 모르는 순수 함수라 Node 시험에서도 쓴다.
//   findLocations: 글자 속 위치 표시(Main.java:3 등)를 모두 찾는다(출력에서 눌러 이동할 때 쓴다)
//   parseCompileErrors: 컴파일 단계의 오류·경고 목록(편집기 밑줄에 쓴다)
//   shiftErrors: 코드를 고쳤을 때 남은 밑줄의 줄 번호를 옮긴다
(function (root) {
  const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

  // 위치 표시 하나를 찾는 식. 줄 번호는 1번 묶음, (있으면) 칸은 2번 묶음.
  function locationPattern(language, fileName) {
    const name = escapeRe(fileName)
    if (language === 'python') return new RegExp(`File "(?:[^"\\n]*[\\\\/])?${name}", line (\\d+)|(?<=\\()${name}, line \\d+(?=\\))`, 'g')
    if (language === 'sql') return /\d+번째 문, (\d+)(?:~\d+)?번째 줄/g
    return new RegExp(`(?<![\\w.$가-힣-])${name}:(\\d+)(?::(\\d+))?`, 'g')
  }

  // gcc 는 칸을 "화면 폭"으로 센다: 한글 같은 넓은 글자는 2칸, 탭은 다음 8의 배수까지.
  function indexFromDisplayColumn(line, column) {
    let width = 0
    for (let i = 0; i < line.length; i++) {
      if (width >= column - 1) return i
      if (line[i] === '\t') width += 8 - (width % 8)
      else width += /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6]/.test(line[i]) ? 2 : 1
    }
    return line.length
  }

  // 오류 줄 아래에 "코드 줄 + ^ 표시"가 있으면 실제 코드에서 그 글자의 위치(0부터)를 돌려준다. 없거나 맞춰 볼 수 없으면 -1.
  function indexFromCaret(following, codeLine) {
    const at = following.findIndex((l) => /^\s*~*\^[~^\s]*$/.test(l))
    if (at < 1) return -1
    const shown = following[at - 1]
    const base = codeLine.indexOf(shown.trim())
    if (base < 0 || shown.trim() === '') return -1
    const index = base + following[at].search(/[~^]/) - shown.search(/\S/)
    return index < 0 || index > codeLine.length ? -1 : index
  }

  // 밑줄 범위: 그 자리의 낱말 하나(점을 가리키면 뒤의 이름까지). 위치를 모르면 줄 전체(앞뒤 공백 제외). 칸은 1부터.
  function rangeAt(codeLine, index) {
    // 빠진 세미콜론처럼 줄 끝 바로 뒤를 가리키면 마지막 글자에 긋는다.
    if (index >= codeLine.length) index = codeLine.length - 1
    if (index < 0) {
      const start = codeLine.search(/\S/)
      return start < 0 ? { column: 1, endColumn: 1 } : { column: start + 1, endColumn: codeLine.trimEnd().length + 1 }
    }
    const word = /^\.?[\w$가-힣]+/.exec(codeLine.slice(index))
    return { column: index + 1, endColumn: index + 1 + (word ? word[0].length : 1) }
  }

  // context: { language, fileName: 오류에 나오는 파일 이름, code: 풀이 전체 }
  // 반환: [{ start, end(글자 위치), line, endLine, column, endColumn }]. 풀이에 없는 줄(앱이 덧붙인 코드)은 뺀다.
  function findLocations(text, context) {
    const codeLines = String(context.code).split(/\r\n|\r|\n/)
    const found = []
    const matches = [...String(text).matchAll(locationPattern(context.language, context.fileName))]
    matches.forEach((m, i) => {
      const nums = /line (\d+)$/.exec(m[0])
      const line = Number(nums ? nums[1] : m[1])
      if (!(line >= 1 && line <= codeLines.length)) return
      const start = m.index
      const end = start + m[0].length
      if (context.language === 'sql') {
        const last = Number((/~(\d+)/.exec(m[0]) || [0, line])[1])
        const endLine = Math.min(Math.max(line, last), codeLines.length)
        found.push({ start, end, line, endLine, column: rangeAt(codeLines[line - 1], -1).column, endColumn: rangeAt(codeLines[endLine - 1], -1).endColumn })
        return
      }
      const codeLine = codeLines[line - 1]
      let index = -1
      if (m[2]) index = context.language === 'c' || context.language === 'cpp' ? indexFromDisplayColumn(codeLine, Number(m[2])) : Number(m[2]) - 1
      else {
        const next = matches[i + 1]
        const following = text.slice(end, next ? next.index : undefined).split(/\r?\n/).slice(1, 12)
        index = indexFromCaret(following, codeLine)
      }
      found.push({ start, end, line, endLine: line, ...rangeAt(codeLine, index) })
    })
    return found
  }

  // 초보자가 자주 만나는 오류의 한국어 설명. 원문은 항상 함께 보여 준다.
  const HINTS = {
    java: [
      [/^';' expected/, '세미콜론(;)이 빠졌습니다'],
      [/^'\)' (or ',' )?expected/, '닫는 괄호 ) 가 빠졌습니다'],
      [/^cannot find symbol/, '선언하지 않았거나 이름이 틀렸습니다'],
      [/^missing return statement/, '값을 돌려주는 return 이 빠진 경우가 있습니다'],
      [/might not have been initialized/, '값을 넣기 전에 변수를 사용했습니다'],
      [/^incompatible types/, '값의 타입이 맞지 않습니다'],
      [/^reached end of file/, '닫는 중괄호 } 가 모자랍니다'],
      [/^unclosed string literal/, '문자열을 닫는 따옴표가 빠졌습니다'],
      [/is already defined/, '같은 이름을 두 번 선언했습니다'],
      [/^unreachable statement/, '실행될 수 없는 코드입니다'],
      [/^unreported exception/, '예외 처리(try 또는 throws)가 필요합니다'],
    ],
    python: [
      [/expected ':'/, '콜론(:)이 빠졌습니다'],
      [/was never closed/, '괄호를 닫지 않았습니다'],
      [/unterminated .*string literal/, '문자열을 닫는 따옴표가 빠졌습니다'],
      [/expected an indented block/, '이 줄은 들여써야 합니다'],
      [/unexpected indent|unindent does not match|inconsistent use of tabs/, '들여쓰기가 맞지 않습니다'],
      [/invalid syntax/, '문법이 틀렸습니다. 이 줄이나 바로 윗줄을 확인하세요'],
    ],
    javascript: [
      [/has already been declared/, '같은 이름을 두 번 선언했습니다'],
      [/Unexpected end of input/, '닫는 괄호나 중괄호가 모자랍니다'],
      [/missing \) after argument list/, '닫는 괄호 ) 가 빠졌습니다'],
      [/Invalid or unexpected token/, '잘못된 글자이거나 따옴표를 닫지 않았습니다'],
      [/Unexpected (token|identifier|string|number|strict)/, '이 자리에 올 수 없는 글자입니다'],
    ],
    c: [
      [/expected .*';'/, '세미콜론(;)이 빠졌습니다'],
      [/undeclared|was not declared/, '선언하지 않았거나 이름이 틀렸습니다'],
      [/^unused variable/, '선언만 하고 쓰지 않은 변수입니다'],
      [/control reaches end of non-void function/, '값을 돌려주는 return 이 빠진 경우가 있습니다'],
      [/is used uninitialized/, '값을 넣기 전에 변수를 사용했습니다'],
    ],
    sql: [
      [/syntax error|incomplete input/, 'SQL 문법이 틀렸습니다'],
      [/no such table/, '없는 표 이름입니다'],
      [/no such column/, '없는 열 이름입니다'],
    ],
  }
  HINTS.cpp = HINTS.c

  function explain(language, message) {
    const hit = (HINTS[language] || []).find(([re]) => re.test(message))
    return hit ? hit[1] + '\n' + message : message
  }

  // 위치 표시 하나(from)부터 다음 표시 전까지의 글(block)에서 심각도와 메시지를 읽는다. 오류가 아니면 null.
  function readMessage(language, before, block) {
    if (language === 'python') {
      const m = /^(?:\w+Error|\w+Exception|SyntaxWarning): .*$/m.exec(block)
      if (m) return { severity: 'error', message: m[0].trim() }
      const sorry = /Sorry: (.*?)\s*\($/.exec(before)
      return sorry ? { severity: 'error', message: sorry[1] } : null
    }
    if (language === 'javascript') {
      const m = /^\w*Error: .*$/m.exec(block)
      return m ? { severity: 'error', message: m[0].trim() } : null
    }
    if (language === 'sql') {
      const m = /^\): (.*)/.exec(block)
      return m ? { severity: 'error', message: m[1].trim() } : null
    }
    const first = /^: (?:(note|warning|경고|(?:fatal )?error): )?(.*)/.exec(block)
    if (!first || first[1] === 'note') return null
    // 자세한 설명 줄(symbol, location, required, found)은 메시지에 붙인다.
    const details = block.split(/\r?\n/).filter((l) => /^ {2}(symbol|location|required|found|reason): /.test(l)).map((l) => '\n' + l.trim().replace(/\s+/g, ' '))
    return { severity: first[1] === 'warning' || first[1] === '경고' ? 'warning' : 'error', message: first[2].trim() + details.join('') }
  }

  // 반환: [{ line, endLine, column, endColumn, severity: 'error' | 'warning', message }]. 같은 자리의 같은 메시지는 한 번만.
  function parseCompileErrors(text, context) {
    const source = String(text || '')
    const locations = findLocations(source, context)
    const seen = new Set()
    const errors = []
    locations.forEach((loc, i) => {
      const next = locations[i + 1]
      const lineStart = source.lastIndexOf('\n', loc.start - 1) + 1
      const read = readMessage(context.language, source.slice(lineStart, loc.start), source.slice(loc.end, next ? next.start : undefined))
      if (!read) return
      const { start, end, ...place } = loc
      const item = { ...place, severity: read.severity, message: explain(context.language, read.message) }
      const key = JSON.stringify(item)
      if (!seen.has(key)) errors.push(item)
      seen.add(key)
    })
    return errors
  }

  // 실행 결과(run-service 의 result) 하나에서 밑줄로 보여 줄 오류를 고른다.
  // Python·JavaScript·SQL 은 컴파일 단계 없이 바로 실행되므로, 실행 오류 글자 중 문법 오류(SQL 은 모든 오류)만 고른다.
  function errorsOfResult(result, context) {
    const fromCompile = parseCompileErrors(result.compileOutput, context)
    if (fromCompile.length > 0 || !['python', 'javascript', 'sql'].includes(context.language)) return fromCompile
    const failed = (result.caseResults || []).find((c) => c.stderr)
    const errors = parseCompileErrors(result.phase === 'cases' ? failed && failed.stderr : result.stderr, context)
    return context.language === 'sql' ? errors : errors.filter((e) => /^(SyntaxError|IndentationError|TabError): /m.test(e.message))
  }

  // changes: Monaco 의 변경 목록 [{ range: { startLineNumber, endLineNumber }, text }]. 고친 줄의 밑줄은 지우고 아래쪽은 줄 수만큼 옮긴다.
  function shiftErrors(errors, changes) {
    let list = errors
    // 아래쪽 변경부터 적용해야 앞 변경이 뒤 변경의 줄 번호를 바꾸지 않는다.
    for (const c of [...changes].sort((a, b) => b.range.startLineNumber - a.range.startLineNumber)) {
      const { startLineNumber: from, endLineNumber: to } = c.range
      const delta = c.text.split(/\r\n|\r|\n/).length - 1 - (to - from)
      list = list.filter((e) => e.endLine < from || e.line > to).map((e) => (e.line > to ? { ...e, line: e.line + delta, endLine: e.endLine + delta } : e))
    }
    return list
  }

  const api = { findLocations, parseCompileErrors, errorsOfResult, shiftErrors }
  if (typeof module !== 'undefined' && module.exports) module.exports = api
  else root.compileErrors = api
})(typeof window !== 'undefined' ? window : globalThis)
