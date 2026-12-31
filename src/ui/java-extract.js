// Copyright (c) dendr000. MIT License.
// 변수로 빼기(Java): 고른 식을 바로 앞 줄의 새 변수로 옮긴다. f(a + b); -> int n = a + b; f(n); 화면을 모르는 순수 함수.
// 뜻이 달라질 수 있거나 종류를 모르면 하지 않고 이유를 돌려준다.
(function (root) {
  const node = typeof module !== 'undefined' && module.exports
  const { analyze } = node ? require('./java-symbols') : root.javaSymbols
  const { KEYWORDS, PRIMS } = node ? require('./java-scope') : root.javaScope
  const { plan, primitive } = node ? require('./java-expression-type') : root.javaExpressionType
  const { skipAngles } = node ? require('./java-cursor') : root.javaCursor
  const { typeText, baseName, free } = node ? require('./java-variable-names') : root.javaVariableNames
  const { createImporter, classNamesIn } = node ? require('./java-imports') : root.javaImports
  const { statementAt, pathTo } = node ? require('./java-extract-place') : root.javaExtractPlace
  const { createEffects } = node ? require('./java-effects') : root.javaEffects

  const LIMIT = 200000
  const PROBE = 'extract$'
  const NOT_WHOLE = '온전한 식 하나를 고르세요'
  const PART = '더 큰 식의 일부라서 뺄 수 없습니다. ' + NOT_WHOLE
  const UNKNOWN = '식의 종류(타입)를 알 수 없어 변수로 빼지 못했습니다'
  const ORDER = '같은 문장의 앞쪽 계산과 순서가 바뀌어 결과가 달라질 수 있습니다. 앞쪽 것부터 변수로 빼세요'
  const NARROWED = 'byte, short, char 에 넣는 계산의 일부는 뺄 수 없습니다. 계산 전체를 고르세요'
  const SAME_STATEMENT = '같은 문장에서 만든 변수를 써서 앞으로 옮길 수 없습니다'

  const VALUE_WORDS = new Set(['this', 'super', 'true', 'false', 'null', 'new', 'instanceof', 'switch'])
  const BEFORE_VALUE = new Set(['return', 'throw', 'yield', 'else', 'do', 'case', 'assert'])
  const NARROW = new Set(['byte', 'short', 'char'])
  // 꺾쇠 없이 쓰면 안에 든 것의 종류를 잃는 표준 클래스
  const GENERIC = /(List|Map|Set|Queue|Deque|Stack|Vector|Collection|Iterator|Iterable|Optional|Entry|Comparator|Comparable|Function|Supplier|Consumer|Predicate|Operator)$|^Stream$/
  const refuse = (reason) => ({ ok: false, reason })

  // 연산자의 순위. 클수록 먼저 계산한다. 값을 잇는 연산자가 아니면 0.
  const RANKS = [['?', ':'], ['||'], ['&&'], ['|'], ['^'], ['&'], ['==', '!='], ['<', '>', '<=', '>=', 'instanceof'], ['<<'], ['+', '-'], ['*', '/', '%']]
  const UNARY = RANKS.length + 1
  const PRIMARY = UNARY + 1

  // source 를 한 번 읽고, 여러 자리를 뺄 수 있는 함수를 돌려준다.
  // 반환: { count(조각 수), startOf, endOf, extract(from, to) } 또는 { reason }
  function createExtractor(source) {
    const a = analyze(source)
    if (!a.tokens) return { reason: `${a.errorLine + 1}번째 줄의 괄호나 따옴표 짝이 안 맞아 뺄 수 없습니다` }
    const { tokens: T, pair, bound } = a
    const eol = source.includes('\r\n') ? '\r\n' : '\n'
    const lineStarts = [0]
    for (let i = source.indexOf('\n'); i >= 0; i = source.indexOf('\n', i + 1)) lineStarts.push(i + 1)
    const startOf = (i) => lineStarts[T[i].line] + T[i].column
    const endOf = (i) => startOf(i) + T[i].text.length + (eol === '\n' ? 0 : T[i].text.split('\n').length - 1)
    const text = (i) => (T[i] && T[i].type !== 'text' ? T[i].text : '')
    const effects = createEffects(a)
    const starts = new Map(T.map((_t, i) => [startOf(i), i]))
    const ends = new Map(T.map((_t, i) => [endOf(i), i + 1]))

    const isWord = (i) => Boolean(T[i]) && T[i].type === 'word'
    const isJoined = (i) => text(i) !== '' && T[i + 1] && T[i].line === T[i + 1].line && T[i].column + 1 === T[i + 1].column // 붙여 쓴 두 기호(<<)
    const isValueEnd = (i) => Boolean(T[i]) && (T[i].type === 'text' || (T[i].type === 'word' && (!KEYWORDS.has(T[i].text) || VALUE_WORDS.has(T[i].text))) || /^([)\]}]|\+\+|--)$/.test(text(i)))

    function rank(i) {
      const isShift = /^[<>]$/.test(text(i)) && ((text(i + 1) === text(i) && isJoined(i)) || (text(i - 1) === text(i) && isJoined(i - 1)))
      return RANKS.findIndex((r) => r.includes(isShift ? '<<' : text(i))) + 1
    }
    // i 번부터 += 처럼 값을 바꾸는 기호인가
    function isAssign(i) {
      if (/^(=|\+\+|--)$/.test(text(i))) return true
      if (/^[-+*/%&|^]$/.test(text(i))) return text(i + 1) === '=' && isJoined(i)
      return /^[<>]$/.test(text(i)) && isJoined(i) && (text(i + 1) === text(i) + '=' || (text(i + 1) === '>' && text(i + 2) === '>='))
    }

    // from~to 가 온전한 식이 아닌 이유. 온전하면 ''.
    function broken(from, to, shape) {
      for (let i = from; i < to; i++) {
        if (T[i].type === 'op') {
          if (pair[i] !== undefined && (pair[i] < from || pair[i] >= to)) return NOT_WHOLE
          if (pair[i] > i) i = pair[i]
          else if (text(i) === ';' || text(i) === '->' || text(i) === '@' || text(i) === '::' || isAssign(i) && text(i) !== '++' && text(i) !== '--') return NOT_WHOLE
        } else if (T[i].type === 'word') {
          const isType = PRIMS.has(T[i].text) && (text(i - 1) === 'new' && i > from)
          if (KEYWORDS.has(T[i].text) && !VALUE_WORDS.has(T[i].text) && !isType) return NOT_WHOLE
          if (bound[i] && bound[i].token === i) return NOT_WHOLE // 이름을 만드는 자리
        }
      }
      if (T[from].type === 'op' && !/^([(!~+-]|\+\+|--)$/.test(T[from].text)) return NOT_WHOLE
      if (!isValueEnd(to - 1) || (to - from === 1 && /^(super|new|instanceof|switch)$/.test(text(from)))) return NOT_WHOLE
      if (/^(new|instanceof)$/.test(text(to - 1)) || shape.operators.some((o) => !/^([-+*/%&|^<>?:]|&&|\|\||[=!<>]=|instanceof)$/.test(o))) return NOT_WHOLE
      if (shape.operators.filter((o) => o === '?').length !== shape.operators.filter((o) => o === ':').length) return NOT_WHOLE

      const isUnary = /^([-+!~]|\+\+|--)$/.test(text(from)) || /^(\+\+|--)$/.test(text(to - 1)) || shape.isCast
      const lowest = shape.operatorsAt.length > 0 ? Math.min(...shape.operatorsAt.map(rank)) : isUnary ? UNARY : PRIMARY
      const left = from - 1
      if (T[left].type === 'text' || (text(left) === '>' && text(from) === '(' && skipAngles(T, left) !== left)) return PART
      if (T[left].type === 'word') {
        if (!BEFORE_VALUE.has(text(left))) return NOT_WHOLE
        if (text(left) === 'throw' && to - from === 1) return PART // 받은 예외를 그대로 던질 때는 변수에 옮기면 throws 가 더 필요할 수 있다
      } else if (/^(\.|::|\+\+|--|@|\])$/.test(text(left))) return PART
      else if (text(left) === ')') {
        if (/^(if|for|while|switch|synchronized|catch)$/.test(text(pair[left] - 1))) { /* 문장의 시작 */ }
        else if (/^[-+]$/.test(text(from)) || isValueEnd(pair[left] - 1) || lowest < UNARY) return PART
      } else if (/^[!~]$/.test(text(left)) || (/^[-+]$/.test(text(left)) && !isValueEnd(left - 1))) {
        if (lowest < UNARY) return PART
      } else if (rank(left) > 1 && rank(left) >= lowest) return PART

      if (T[to].type !== 'op') return text(to) === 'instanceof' && lowest > rank(to) ? '' : NOT_WHOLE
      if (isAssign(to) || /^(\(|\{|->|@|::)$/.test(text(to))) return NOT_WHOLE
      if (text(to) === '.' && to - from === 1 && text(from) === 'this') return PART // this.x = x; 의 x 가 final 이면 다른 이름으로는 넣을 수 없다
      if (/^[.[]$/.test(text(to))) return lowest < PRIMARY || (text(from) === 'new' && text(to) === '[') ? PART : ''
      if (rank(to) > 1 && rank(to) > lowest) return PART
      return rank(to) === 1 && text(to) === '?' && lowest === 1 ? PART : ''
    }

    // equal 번 = 의 왼쪽에 있는 변수나 배열 칸의 종류. 모르면 null.
    function targetType(equal) {
      let i = equal - 1
      let dims = 0
      for (; text(i) === ']'; i = pair[i] - 1) dims++
      const symbol = isWord(i) ? bound[i] : null
      if (!symbol || !symbol.type) return null
      const isMade = symbol.token === i // int a[] = ... 의 [] 는 칸이 아니라 종류다
      return { ...symbol.type, dims: symbol.type.dims - (isMade ? 0 : dims) }
    }

    // 식의 종류를 글로. 반환: { type, own } 또는 { reason }
    function typeOf(from, to, shape, place, pending) {
      const code = source.slice(startOf(from), endOf(to - 1))
      const asked = shape.leaves.length > 0 ? shape.leaves.map(([x, y]) => source.slice(startOf(x), endOf(y - 1))) : ['0']
      const b = analyze(source.slice(0, startOf(from)) + asked.map((one) => `(${one}).${PROBE}`).join(' + ') + source.slice(endOf(to - 1)))
      if (!b.tokens) return { reason: UNKNOWN }
      const probes = b.tokens.map((t, i) => (t.text === PROBE ? i : -1)).filter((i) => i >= 0)
      const types = probes.map((i) => b.receivers.get(i))
      if (types.some((t) => t && t.isStatic)) return { reason: NOT_WHOLE } // 클래스 이름은 값이 아니다
      let type = shape.type(types)
      if (type && type.name === 'void') return { reason: '값을 돌려주지 않는 메서드라 변수로 뺄 수 없습니다' }

      const isRaw = (t) => t.args.length === 0 && t.dims === 0 && (t.cls ? (t.cls.typeParameters || []).length > 0 : GENERIC.test(t.name))
      const isAll = /^[;,]$/.test(text(to))
      const target = text(from - 1) === '=' && isAll ? targetType(from - 1) : null
      if (target && (!type || isRaw(type) || type.args.length > 0 || /<\s*>/.test(code))) type = target
      else if (type && /^(int|char|short|byte)$/.test(primitive(type))) {
        // byte b = 1; 의 1 은 int 변수로 빼면 다시 넣을 수 없다.
        const returned = text(place.start) === 'return' && !place.inLambda && place.member.read ? { name: text(place.member.read.path[0]), args: [], dims: place.member.read.dims, cls: null } : null
        const isNarrow = (t) => NARROW.has(primitive(t))
        const narrow = isNarrow(target) ? target : isNarrow(returned) && text(from - 1) === 'return' && isAll ? returned : null
        // char c = 'a' + 1; 은 상수라서 되는 것이라 일부만 빼면 컴파일되지 않는다. 메서드의 인수나 (char) 뒤라면 상관없다.
        const covers = [...pending].filter((i) => text(i) === '[' || (text(i) === '(' && (isWord(i - 1) || text(i - 1) === ')' || text(i - 1) === '>')))
        const equal = [...pending].find((i) => text(i) === '=')
        if (!narrow && covers.length === 0 && (isNarrow(returned) || (equal !== undefined && isNarrow(targetType(equal))))) return { reason: NARROWED }
        const isInArray = [...pending].some((i) => text(i) === '{') && T.slice(place.start, from).some((t) => /^(byte|short|char|Byte|Short|Character)$/.test(t.text))
        if (narrow) type = narrow
        else if (isInArray) return { reason: UNKNOWN }
      } else if (type && /<\s*>/.test(code) && isRaw(type)) return { reason: UNKNOWN }
      if (!type || isRaw(type)) return { reason: UNKNOWN }
      const own = typeText(type, b, probes[0])
      return own ? { type, own } : { reason: UNKNOWN }
    }

    // 고른 글자(from~to 자리)를 변수로 뺀다.
    // 반환: { ok: true, name, edits: [{ from, to, text }], cursor(고친 뒤 코드에서 새 이름의 자리), statement } 또는 { ok: false, reason }
    function extract(fromOffset, toOffset) {
      let picked = source.slice(fromOffset, toOffset)
      picked = picked.replace(/[\s;]+$/, '')
      const lead = /^\s*/.exec(picked)[0].length
      if (picked.length === lead) return refuse('변수로 뺄 식을 먼저 끌어서 고르세요')
      const from = starts.get(fromOffset + lead)
      const to = ends.get(fromOffset + picked.length)
      if (from === undefined || to === undefined || from === 0 || to >= T.length || from >= to) return refuse(NOT_WHOLE)
      for (let i = from; i < to; i++) if (pair[i] !== undefined && (pair[i] < from || pair[i] >= to)) return refuse(NOT_WHOLE)
      const shape = plan(T, pair, from, to, skipAngles)
      const reason = broken(from, to, shape)
      if (reason) return refuse(reason)

      const place = statementAt(a, from)
      if (place.reason) return refuse(place.reason)
      const path = pathTo(a, place.start, from)
      if (path.reason) return refuse(path.reason)
      if (text(from - 1) === '(' && text(from - 2) === 'for' && /^[;,]$/.test(text(to))) return refuse(NOT_WHOLE)
      for (let i = from; i < to; i++) if (bound[i] && bound[i].token >= place.start && bound[i].token < from) return refuse(SAME_STATEMENT)
      if (effects.isOrdered(effects.of(place.start, from, path.pending), effects.of(from, to))) return refuse(ORDER)

      const found = typeOf(from, to, shape, place, path.pending)
      if (found.reason) return refuse(found.reason)
      const lastName = text(to - 1) === ')' ? text(pair[to - 1] - 1) : ''
      const getter = /^get([A-Z]\w*)$/.exec(lastName)
      const wanted = getter && !KEYWORDS.has(getter[1].toLowerCase()) ? getter[1][0].toLowerCase() + getter[1].slice(1) : baseName(found.type)
      const name = free([wanted], new Set(T.filter((t) => t.type === 'word').map((t) => t.text)))

      const at = startOf(place.start)
      const head = `${found.own} ${name} = `
      const edits = []
      if (from === place.start && text(to) === ';') edits.push({ from: at, to: at, text: head })
      else {
        const line = source.slice(lineStarts[T[place.start].line], at)
        const code = source.slice(startOf(from), endOf(to - 1))
        const made = head + code + ';' + (/^\s*$/.test(line) ? eol + line : ' ')
        if (from === place.start) edits.push({ from: at, to: endOf(to - 1), text: made + name })
        else edits.push({ from: at, to: at, text: made }, { from: startOf(from), to: endOf(to - 1), text: name })
      }
      const mine = new Set(a.classes.map((c) => c.name))
      const added = createImporter(source, eol)(classNamesIn(found.own).filter((n) => !mine.has(n)))
      if (added) edits.unshift({ from: added.offset, to: added.offset, text: added.text })
      return { ok: true, name, edits, cursor: at + (added ? added.text.length : 0) + found.own.length + 1, statement: place.start }
    }

    return { count: T.length, startOf, endOf, extract }
  }

  function extractAt(source, from, to) {
    if (from === to) return refuse('변수로 뺄 식을 먼저 끌어서 고르세요')
    if (source.length > LIMIT) return refuse('파일이 너무 커서 뺄 수 없습니다')
    const x = createExtractor(source)
    return x.reason ? refuse(x.reason) : x.extract(from, to)
  }

  const api = { extractAt, createExtractor }
  if (node) module.exports = api
  else root.javaExtract = api
})(typeof window !== 'undefined' ? window : globalThis)
