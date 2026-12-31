// Copyright (c) dendr000. MIT License.
// 계산식(a + b, x > 3 && ok 등)의 타입을 구한다. 이름·메서드의 타입은 java-symbols.js 의 분석에 물어보고, 여기서는 연산 결과만 정한다. 순수 함수.
// 모르면 null 이고 추측하지 않는다.
(function (root) {
  const WIDTH = { byte: 0, short: 0, char: 0, int: 0, long: 1, float: 2, double: 3 }
  const RESULT = ['int', 'long', 'float', 'double']
  const UNBOXED = { Integer: 'int', Long: 'long', Double: 'double', Float: 'float', Short: 'short', Byte: 'byte', Character: 'char', Boolean: 'boolean' }
  const plain = (name) => ({ name, args: [], dims: 0, cls: null })

  // 계산에 쓰이는 기본 타입 이름. 기본 타입이 아니면 ''. Integer 는 int 로 본다.
  function primitive(type) {
    if (!type || type.dims > 0 || type.cls) return ''
    return Object.hasOwn(UNBOXED, type.name) ? UNBOXED[type.name] : type.name === 'boolean' || Object.hasOwn(WIDTH, type.name) ? type.name : ''
  }
  const isString = (type) => Boolean(type && !type.cls && type.dims === 0 && type.name === 'String')
  const same = (a, b) => Boolean(a && b && a.name === b.name && a.dims === b.dims && a.cls === b.cls && a.args.length === b.args.length && a.args.every((x, n) => same(x, b.args[n])))

  function numeric(types) {
    const names = types.map(primitive)
    if (!names.every((n) => Object.hasOwn(WIDTH, n))) return null
    return plain(RESULT[Math.max(...names.map((n) => WIDTH[n]))])
  }

  function literal(t) {
    if (t.text === 'true' || t.text === 'false') return plain('boolean')
    if (t.type !== 'text') return undefined
    if (t.text[0] === '"') return plain('String')
    if (t.text[0] === "'") return plain('char')
    if (/l$/i.test(t.text)) return plain('long')
    if (/^0[xb]/i.test(t.text)) return plain('int')
    return plain(/f$/i.test(t.text) ? 'float' : /[.ed]/i.test(t.text) ? 'double' : 'int')
  }

  // T: 조각들, pair[번호]: 짝이 되는 괄호의 번호, from~to: 식의 범위, skipAngles: 닫는 꺾쇠에서 여는 꺾쇠를 찾는 함수
  // 반환: { leaves: [[from, to], ...] 타입을 물어볼 덩어리들, type(타입들): 전체 타입, operators: 맨 바깥의 연산자들(operatorsAt: 그 자리), isCast }
  function plan(T, pair, from, to, skipAngles) {
    const leaves = []
    const isPrimitiveCast = (i) => T[i].text === '(' && T[i + 1] && /^(int|long|double|float|short|byte|char|boolean)$/.test(T[i + 1].text) && (pair[i] === i + 2 || T[i + 2].text === '[') && pair[i] + 1 < to

    // 맨 바깥에서 두 값 사이에 있는 연산자의 자리들
    function operatorsIn(a, b) {
      const angles = new Set()
      for (let i = b - 1; i > a; i--) {
        if (T[i].text !== '>') continue
        const open = skipAngles(T, i)
        if (open === i || (T[i + 1] && i + 1 < b && T[i + 1].type !== 'op')) continue
        if (i + 1 < b && T[i + 1].text !== '(' && T[i + 1].text !== '[') continue
        for (let k = open; k <= i; k++) angles.add(k)
      }
      const found = []
      let isValue = false // 바로 앞이 값인가(아니면 - 는 부호다)
      for (let i = a; i < b; i++) {
        const t = T[i]
        if (angles.has(i)) continue
        if (t.text === '(' || t.text === '[' || t.text === '{') {
          const isCast = !isValue && isPrimitiveCast(i)
          i = pair[i]
          isValue = !isCast
        } else if (t.text === 'instanceof') {
          found.push(i)
          isValue = false
        } else if (t.type !== 'op') isValue = true
        else if (t.text === '.' || t.text === '::' || t.text === '++' || t.text === '--') continue
        else if (isValue) {
          found.push(i)
          isValue = false
        }
      }
      return found
    }

    // 반환: (타입들) => 타입
    function read(a, b) {
      if (a >= b) return () => null
      const ops = operatorsIn(a, b)
      const has = (...texts) => ops.some((i) => texts.includes(T[i].text))
      if (has('?')) {
        const question = ops.find((i) => T[i].text === '?')
        let depth = 0
        const colon = ops.find((i) => i > question && (T[i].text === '?' ? (depth++, false) : T[i].text === ':' && depth-- === 0))
        if (colon === undefined) return () => null
        const parts = [read(question + 1, colon), read(colon + 1, b)]
        return (types) => {
          const [x, y] = parts.map((p) => p(types))
          return same(x, y) ? x : null
        }
      }
      if (ops.length > 0) {
        const parts = []
        let start = a
        for (const i of [...ops, b]) {
          if (i > start && !(start > a && T[start - 1].text === 'instanceof')) parts.push(read(start, i)) // instanceof 뒤는 값이 아니라 타입이다
          start = i + 1
        }
        if (has('&&', '||', '==', '!=', '<=', '>=', 'instanceof')) return () => plain('boolean')
        const isShift = (n) => /^[<>]$/.test(T[ops[n]].text) && ((ops[n + 1] === ops[n] + 1 && T[ops[n + 1]].text === T[ops[n]].text) || (T[ops[n] + 1] && T[ops[n] + 1].text === T[ops[n]].text) || T[ops[n] - 1].text === T[ops[n]].text)
        if (ops.some((i, n) => /^[<>]$/.test(T[i].text) && !isShift(n))) return () => plain('boolean')
        const allowed = ops.every((i) => /^[-+*/%&|^<>]$/.test(T[i].text))
        if (!allowed) return () => null
        const isBit = has('&', '|', '^')
        const shifts = has('<', '>')
        return (types) => {
          const list = parts.map((p) => p(types))
          if (has('+') && !isBit && !shifts && list.some(isString)) return list.some((t) => t && t.name === 'void') ? null : plain('String')
          if (isBit && list.every((t) => primitive(t) === 'boolean')) return plain('boolean')
          // a << b 의 결과는 왼쪽만 따른다. 다른 계산과 섞이면 모두 int 일 때만 안다.
          if (shifts && !list.every((t) => primitive(t) && numeric([t]) && numeric([t]).name === 'int')) return ops.length <= 2 && !has('+', '-', '*', '/', '%') && !isBit ? numeric([list[0]]) : null
          return numeric(list)
        }
      }
      if (T[a].text === '!') return () => plain('boolean')
      if (/^[-+~]$/.test(T[a].text)) {
        const value = read(a + 1, b)
        return (types) => numeric([value(types)])
      }
      if (/^(\+\+|--)$/.test(T[a].text)) return read(a + 1, b)
      if (/^(\+\+|--)$/.test(T[b - 1].text)) return read(a, b - 1)
      if (isPrimitiveCast(a)) return () => ({ ...plain(T[a + 1].text), dims: (pair[a] - a - 2) / 2 })
      if (T[a].text === '(' && pair[a] === b - 1) return read(a + 1, b - 1)
      if (b - a === 1 && literal(T[a]) !== undefined) return () => literal(T[a])
      if (T[a].text === 'Math' && b - a > 5 && /^(max|min|abs)$/.test(T[a + 2].text) && T[a + 3].text === '(' && pair[a + 3] === b - 1) {
        // 받은 값들 가운데 가장 넓은 종류를 돌려준다.
        const values = []
        let start = a + 4
        for (let i = start; i < b; i++) {
          if (pair[i] > i) i = pair[i]
          else if (T[i].text === ',' || i === b - 1) {
            values.push(read(start, i))
            start = i + 1
          }
        }
        return (types) => numeric(values.map((p) => p(types)))
      }
      const n = leaves.push([a, b]) - 1
      return (types) => types[n] || null
    }

    const type = read(from, to)
    const isCast = T[from].text === '(' && pair[from] < to - 1 && T[pair[from] + 1].type !== 'op'
    const operatorsAt = operatorsIn(from, to)
    return { leaves, type, operatorsAt, operators: operatorsAt.map((i) => T[i].text), isCast: isCast || isPrimitiveCast(from) }
  }

  const api = { plan, primitive }
  if (typeof module !== 'undefined' && module.exports) module.exports = api
  else root.javaExpressionType = api
})(typeof window !== 'undefined' ? window : globalThis)
