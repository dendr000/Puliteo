// Copyright (c) dendr000. MIT License.
// Java·JavaScript·C·C++ 코드를 낱말·기호·문자열·주석으로 나눈다(들여쓰기 정리와 Java 이름 찾기용). 화면(DOM)을 모르는 순수 함수.
// 문자열·주석·정규식 속 괄호를 코드로 읽지 않는 것이 목적이다.
(function (root) {
  // 이 낱말 뒤의 / 는 나누기가 아니라 정규식의 시작이다(JavaScript).
  const BEFORE_REGEX = new Set('return typeof instanceof in of new delete void throw case do else yield await'.split(' '))

  const COMMENT = /\/\*[\s\S]*?\*\/|\/\/[^\n]*/y
  const C_COMMENT = /\/\*[\s\S]*?\*\/|\/\/(?:\\\n|[^\n])*/y
  const DIRECTIVE = /#(?:\\\n|\/\*[\s\S]*?\*\/|\/\/[^\n]*|[^\n])*/y
  const TEXT_BLOCK = /"""(?:\\[\s\S]|(?!""")[\s\S])*"""/y
  const RAW_STRING = /(?:u8|[uUL])?R"([^()\\\s]{0,16})\([\s\S]*?\)\1"/y
  const STRING = /"(?:\\[\s\S]|[^"\\\n])*"|'(?:\\[\s\S]|[^'\\\n])*'/y
  const REGEX = /\/(?:\\[^\n]|\[(?:\\[^\n]|[^\]\\\n])*\]|[^/\\[\n])+\/\w*/y
  const NUMBER = /\d(?:'?[\w.])*/y
  const WORD = /[\p{L}_$#][\p{L}\p{N}_$]*/uy
  const OPERATOR = /->|=>|::|\+\+|--|&&|\|\||\?\?|\?\.(?!\d)|[=!<>]=|[\s\S]/y

  function matchAt(re, text, at) {
    re.lastIndex = at
    const m = re.exec(text)
    return m ? m[0] : ''
  }

  // 백틱 문자열의 끝 위치. ${ } 안에 또 문자열·백틱이 올 수 있어 따라가며 센다. 닫히지 않았으면 -1.
  function templateEnd(text, start) {
    let i = start + 1
    while (i < text.length) {
      if (text[i] === '\\') i += 2
      else if (text[i] === '`') return i + 1
      else if (text.startsWith('${', i)) {
        i += 2
        for (let depth = 1; depth > 0; ) {
          if (i >= text.length) return -1
          const skip = matchAt(COMMENT, text, i) || matchAt(STRING, text, i)
          if (skip) i += skip.length
          else if (text[i] === '`') {
            i = templateEnd(text, i)
            if (i < 0) return -1
          } else {
            if (text[i] === '{') depth++
            if (text[i] === '}') depth--
            i++
          }
        }
      } else i++
    }
    return -1
  }

  // text 의 줄바꿈은 \n 이어야 한다.
  // 반환: { tokens: [{ type: 'word' | 'op' | 'text' | 'comment' | 'directive', text, line, endLine, column }] } (줄과 칸은 0부터)
  // 닫히지 않은 문자열·주석이 있으면 { errorLine }
  function tokenize(text, language) {
    const isC = language === 'c' || language === 'cpp'
    const tokens = []
    let line = 0
    let at = 0
    let lineStart = 0
    let lineHasToken = false
    let previous = null // 주석을 뺀 바로 앞 조각

    function push(type, value) {
      const breaks = value.split('\n').length - 1
      const token = { type, text: value, line, endLine: line + breaks, column: at - lineStart }
      tokens.push(token)
      if (type !== 'comment') previous = token
      line += breaks
      if (breaks > 0) lineStart = at + value.lastIndexOf('\n') + 1
      at += value.length
      lineHasToken = true
    }
    const regexAllowed = () => !previous || (previous.type === 'op' ? !/^(\)|\]|\}|\+\+|--)$/.test(previous.text) : BEFORE_REGEX.has(previous.text))

    while (at < text.length) {
      const c = text[at]
      if (c === '\n') {
        line++
        at++
        lineStart = at
        lineHasToken = false
        continue
      }
      if (/\s/.test(c) || c === '\uFEFF') {
        at++
        continue
      }
      let value
      if (c === '/' && (text[at + 1] === '/' || text[at + 1] === '*')) {
        value = matchAt(isC ? C_COMMENT : COMMENT, text, at)
        if (!value) return { errorLine: line }
        push('comment', value)
      } else if (isC && c === '#' && !lineHasToken) push('directive', matchAt(DIRECTIVE, text, at))
      else if (language === 'cpp' && (value = matchAt(RAW_STRING, text, at))) push('text', value)
      else if (language === 'java' && text.startsWith('"""', at)) {
        value = matchAt(TEXT_BLOCK, text, at)
        if (!value) return { errorLine: line }
        push('text', value)
      } else if (c === '"' || c === "'") {
        value = matchAt(STRING, text, at)
        if (!value) return { errorLine: line }
        push('text', value)
      } else if (language === 'javascript' && c === '`') {
        const end = templateEnd(text, at)
        if (end < 0) return { errorLine: line }
        push('text', text.slice(at, end))
      } else if (language === 'javascript' && c === '/' && regexAllowed() && (value = matchAt(REGEX, text, at))) push('text', value)
      else if ((value = matchAt(NUMBER, text, at))) push('text', value)
      else if ((value = matchAt(WORD, text, at))) push('word', value)
      else push('op', matchAt(OPERATOR, text, at))
    }
    return { tokens }
  }

  const api = { tokenize }
  if (typeof module !== 'undefined' && module.exports) module.exports = api
  else root.codeTokens = api
})(typeof window !== 'undefined' ? window : globalThis)
