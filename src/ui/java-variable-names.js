// Copyright (c) dendr000. MIT License.
// 새 변수의 종류를 글로 쓰고 이름을 고른다(Java). 뒤에 붙이는 단축 입력과 변수로 빼기가 함께 쓴다. 화면을 모르는 순수 함수.
(function (root) {
  const node = typeof module !== 'undefined' && module.exports
  const { KEYWORDS, PRIMS } = node ? require('./java-scope') : root.javaScope
  const { KNOWN } = node ? require('./java-diagnostics') : root.javaDiagnostics
  const { primitive } = node ? require('./java-expression-type') : root.javaExpressionType

  // ---- 종류를 글로 ----
  // 지금 자리(at 번 조각)에서 쓸 수 있는 타입 이름. 쓸 수 없거나 모르면 ''.
  function typeText(type, a, at) {
    if (!type || type.name === '?' || type.name === '' || type.name === 'void' || type.name === 'var') return ''
    let name = type.name
    if (type.cls) {
      const isInside = (c) => !c || (c.open < at && at < c.close)
      for (let c = type.cls.outer; !isInside(c); c = c.outer) {
        if (!c.name) return ''
        name = c.name + '.' + name
      }
    } else {
      if (!PRIMS.has(name) && !KNOWN.has(name)) return ''
      if (a.symbols.some((s) => (s.kind === 'type' || s.kind === 'typeParam') && s.name === name)) return '' // 이름이 같은 내 클래스가 있다
      if (name === 'Entry') name = 'Map.Entry'
    }
    const args = type.args.map((t) => typeText(t, a, at))
    if (args.includes('')) return ''
    return name + (args.length > 0 ? '<' + args.join(', ') + '>' : '') + '[]'.repeat(type.dims)
  }

  // ---- 새 이름 ----
  const SHORT = { int: 'n', long: 'n', short: 'n', byte: 'n', double: 'd', float: 'f', char: 'c', boolean: 'ok' }
  function baseName(type) {
    if (type.dims > 0) return 'arr'
    if (primitive(type)) return SHORT[primitive(type)]
    if (!type.cls && type.name === 'String') return 's'
    if (!type.cls) for (const [end, name] of [['List', 'list'], ['Map', 'map'], ['Set', 'set'], ['Builder', 'sb'], ['Stream', 'stream']]) if (type.name.endsWith(end)) return name
    const name = type.name[0].toLowerCase() + type.name.slice(1)
    return KEYWORDS.has(name) ? 'value' : name
  }
  const free = (names, taken) => names.find((n) => !taken.has(n)) || freeNumber(names[0], taken)
  function freeNumber(name, taken) {
    let n = 2
    while (taken.has(name + n)) n++
    return name + n
  }

  const api = { typeText, baseName, free }
  if (node) module.exports = api
  else root.javaVariableNames = api
})(typeof window !== 'undefined' ? window : globalThis)
