// Copyright (c) dendr000. MIT License.
// 커서가 놓인 이름이 쓰인 곳을 모두 찾는다(Java, 같은 파일 안). 같은 변수 강조와 쓰인 곳 찾기에 쓴다. 화면을 모르는 순수 함수.
(function (root) {
  const node = typeof module !== 'undefined' && module.exports
  const { find, doubts, rangeOf } = node ? require('./java-rename') : root.javaRename

  const HOLDS_VALUE = new Set(['variable', 'parameter', 'pattern', 'field'])

  // i 번 이름의 값을 바꾸는 자리인가: x = 1, x += 1, x++, --x, ++o.x
  function isWritten(a, i) {
    const T = a.tokens
    const text = (k) => (T[k] ? T[k].text : '')
    if (/^(=|\+\+|--)$/.test(text(i + 1))) return true
    if (/^[-+*/%&|^]$/.test(text(i + 1)) && text(i + 2) === '=') return true
    if (/^[<>]$/.test(text(i + 1)) && (text(i + 2) === text(i + 1) + '=' || (text(i + 2) === '>' && text(i + 3) === '>='))) return true
    if (text(i + 1) === '[' || text(i + 1) === '.' || text(i + 1) === '(') return false // ++a[0] 이 바꾸는 것은 a 가 아니라 그 안의 값이다
    let start = i
    while (text(start - 1) === '.') {
      start -= 2
      while (a.pair[start] < start) start = a.pair[start] - 1
    }
    return /^(\+\+|--)$/.test(text(start - 1))
  }

  // 반환: { ok: true, name, at(커서의 낱말), places: [{ line, column, length, isWrite }], unsure: [같은 것인지 모르는 자리의 줄 번호(1부터)] }
  //       또는 { ok: false, reason }
  function usagesAt(source, line, column) {
    const f = find(source, line, column)
    if (!f.ok) return f
    const { a, at, symbol } = f
    const unclear = new Set(doubts(a, symbol))
    const places = [symbol.token, ...symbol.refs]
      .filter((i) => !unclear.has(i))
      .sort((x, y) => x - y)
      .map((i) => ({ ...rangeOf(a.tokens[i]), isWrite: i === symbol.token || (HOLDS_VALUE.has(symbol.kind) && isWritten(a, i)) }))
    return { ok: true, name: symbol.name, at: rangeOf(a.tokens[at]), places, unsure: [...unclear].sort((x, y) => x - y).map((i) => a.tokens[i].line + 1) }
  }

  const api = { usagesAt, isWritten }
  if (node) module.exports = api
  else root.javaUsages = api
})(typeof window !== 'undefined' ? window : globalThis)
