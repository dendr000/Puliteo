// Copyright (c) dendr000. MIT License.
// 식 뒤에 붙이는 단축 입력(Java): x.sout -> System.out.println(x); 처럼 앞의 식 전체를 감싼다. 화면을 모르는 순수 함수.
// 종류를 모르거나 넣으면 컴파일되지 않을 자리에는 내지 않는다.
(function (root) {
  const node = typeof module !== 'undefined' && module.exports
  const { tokenize } = node ? require('./code-tokens') : root.codeTokens
  const { KEYWORDS, PRIMS } = node ? require('./java-scope') : root.javaScope
  const { KNOWN } = node ? require('./java-diagnostics') : root.javaDiagnostics
  const { plan, primitive } = node ? require('./java-expression-type') : root.javaExpressionType
  const { closeOpen, analyzeFirst, skipAngles } = node ? require('./java-cursor') : root.javaCursor

  const LIMIT = 200000
  const PROBE = 'postfix$'
  const words = (text) => new Set(text.split(' '))
  const VALUES = words('this true false null new super instanceof ' + [...PRIMS].join(' '))
  const INDEXED = words('List ArrayList LinkedList Vector Stack')
  const ITERABLE = new Set([...INDEXED, ...words('Collection Set HashSet LinkedHashSet TreeSet Queue PriorityQueue Deque ArrayDeque')])
  // 돌려주는 값이 없는 표준 메서드. 이 이름으로 끝나고 종류를 모르면 값으로 쓰지 않는다.
  const NO_VALUE = words('print println clear forEach sort close addFirst addLast fill shuffle swap setCharAt setLength run accept flush write newLine reverse push')

  // ---- 식의 범위 ----
  function pairsOf(T) {
    const pair = []
    const open = []
    T.forEach((t, i) => {
      if (t.type !== 'op') return
      if (/^[([{]$/.test(t.text)) open.push(i)
      else if (/^[)\]}]$/.test(t.text) && open.length > 0) {
        const k = open.pop()
        pair[k] = i
        pair[i] = k
      }
    })
    return { pair, open }
  }

  // { 가 배열의 값 목록을 여는 것인가
  function isArrayValues(T, i) {
    const before = T[i - 1] && T[i - 1].text
    return before === '=' || before === ']' || before === ',' || (before === '{' && isArrayValues(T, i - 1))
  }

  // T 의 끝에 있는 식의 시작을 뒤에서부터 찾는다.
  // 반환: { from: 식 전체의 시작, near: && || ? : 로 나뉜 마지막 부분의 시작, slot: 식이 문장 하나일 때의 자리 종류('' 이면 문장이 아님) } 또는 null
  //   slot: block(중괄호 안) | single(if (..) 뒤처럼 문장 하나만 올 수 있는 곳) | arrow(case .. -> 뒤)
  function expressionStart(T, pair, open) {
    let near = -1
    const found = (from, slot) => ({ from, near: near < 0 ? from : near, slot: open.length > 0 && T[open[open.length - 1]].text === '{' ? slot : '' })
    const isValue = (t) => t.type !== 'op' || t.text === '(' || t.text === '['
    // 같은 단계에서 앞쪽으로 가며 texts 중 처음 만나는 것
    const findBack = (i, texts) => {
      for (; i >= 0; i--) {
        if (pair[i] < i) i = pair[i]
        else if (texts.includes(T[i].text)) return T[i].text
        else if (/^[;{}([]$/.test(T[i].text)) return ''
      }
      return ''
    }
    for (let i = T.length - 1; i >= 0; i--) {
      const t = T[i]
      const next = T[i + 1] || null
      const touches = next !== null && next.type !== 'op' && next.text !== 'instanceof' // 바로 뒤에 다른 값이 붙어 있다
      if (t.type === 'text') {
        if (touches) return null
      } else if (t.type === 'word') {
        if (t.text === 'else' || t.text === 'do') return next && found(i + 1, 'single')
        if (/^(return|throw|yield|assert|case)$/.test(t.text) && next && (t.text !== 'yield' || touches)) return found(i + 1, '')
        if (KEYWORDS.has(t.text) && !VALUES.has(t.text)) return null
        if (touches && t.text !== 'new' && t.text !== 'instanceof') return null
        if (!next && (t.text === 'super' || t.text === 'new' || t.text === 'instanceof')) return null
        if (i > 0 && T[i - 1].text === '::') return null
      } else if (t.text === ')' || t.text === ']') {
        const start = pair[i]
        if (start === undefined) return null
        const before = T[start - 1]
        if (t.text === ')' && before && /^(if|while|for)$/.test(before.text)) return next && found(i + 1, 'single')
        if (touches || (t.text === ')' && next && next.text === '(')) {
          const isCast = t.text === ')' && !(before && isValue(before) && !/^(return|throw|case|else|instanceof)$/.test(before.text)) && !(before && /^[)\]]$/.test(before.text))
          if (!isCast || i === start + 1) return null
        }
        i = start
      } else if (t.text === '}') {
        const start = pair[i]
        if (start === undefined) return null
        if (!(T[start - 1] && T[start - 1].text === ']')) return next && found(i + 1, 'block')
        if (touches) return null
        i = start
      } else if (t.text === '>') {
        const start = skipAngles(T, i)
        if (start !== i && next && (next.text === '(' || next.type === 'word')) {
          if (touches && T[start - 1].text !== '.') return null
          i = start
        } else if (!next) return null
      } else if (t.text === ';' || t.text === '{') {
        if (!next || (t.text === '{' && isArrayValues(T, i))) return next && found(i + 1, '')
        return found(i + 1, 'block')
      } else if (/^[(\[,=]$/.test(t.text)) return next && found(i + 1, '')
      else if (t.text === '->') return next && found(i + 1, findBack(i - 1, ['case', 'default']) ? 'arrow' : '')
      else if (t.text === ':') {
        if (!next) return null
        const kind = findBack(i - 1, ['?', 'case', 'default'])
        if (kind !== '?') return found(i + 1, kind ? 'block' : '')
        if (near < 0) near = i + 1
      } else if (t.text === '?' || t.text === '&&' || t.text === '||') {
        if (!next) return null
        if (near < 0) near = i + 1
      } else if (t.text === '@' || (!next && t.text !== '++' && t.text !== '--')) return null
    }
    return null // 문장이 코드 맨 앞에서 시작하는 일은 없다
  }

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

  // at 번 조각에서 보이는 지역 변수·매개변수의 이름. 헷갈리는 것은 보이는 쪽으로 친다.
  function visibleNames(a, at) {
    const T = a.tokens
    const names = new Set()
    const holder = (i) => {
      for (i--; i >= 0; i--) {
        if (a.pair[i] < i) i = a.pair[i]
        else if (/^[({]$/.test(T[i].text)) return i
      }
      return -1
    }
    for (const s of a.symbols) {
      if (!/^(variable|parameter|pattern)$/.test(s.kind) || s.token > at) continue
      let open = holder(s.token)
      if (open >= 0 && T[open].text === '(') {
        const body = a.pair[open] + 1
        open = at > open && T[body] && T[body].text === '{' && at > body ? body : holder(open)
      }
      if (open < 0 || a.pair[open] > at) names.add(s.name)
    }
    return names
  }

  // 감싸는 메서드가 값을 돌려주는가
  function returnsValue(a, at) {
    let inner = null
    for (const cls of a.classes) {
      for (const m of cls.members) if (m.body < at && at < m.end && (!inner || m.body > inner.body)) inner = m
    }
    return Boolean(inner && inner.kind === 'method' && inner.read && !(a.tokens[inner.read.path[0]].text === 'void'))
  }

  // ---- 항목 ----
  const escapeBody = (text) => text.replace(/[\\$}]/g, '\\$&')
  const quote = (text) => '"' + text.replace(/\s+/g, ' ').replace(/[\\"]/g, '\\$&') + '"'

  // source 의 wordStart~offset 이 점 뒤에 치고 있는 낱말이다.
  // 반환: [{ label, detail, body(단축 입력 글), from, to }] — source 의 from~to 를 body 로 바꾼다. to 는 커서이거나, 바로 뒤의 ; 까지다.
  function postfixAt(source, wordStart, offset) {
    if (source.length > LIMIT || source[wordStart - 1] !== '.' || /^[\p{L}\p{N}_$]/u.test(source.slice(offset))) return []
    const read = tokenize(source.slice(0, wordStart - 1).replace(/\r\n/g, '\n'), 'java')
    if (!read.tokens || read.tokens.length === 0 || read.tokens[read.tokens.length - 1].type === 'comment') return []
    const T = read.tokens.filter((t) => t.type !== 'comment')
    const { pair, open } = pairsOf(T)
    const start = expressionStart(T, pair, open)
    if (!start) return []

    const lineStarts = [0]
    for (let i = source.indexOf('\n'); i >= 0; i = source.indexOf('\n', i + 1)) lineStarts.push(i + 1)
    const startOf = (i) => lineStarts[T[i].line] + T[i].column
    const endOf = (i) => (i + 1 < T.length ? Math.min(startOf(i + 1), startOf(i) + T[i].text.length) : source.slice(0, wordStart - 1).trimEnd().length)

    // 뒤에 다른 것이 이어지면 식이 아직 끝나지 않은 것이다.
    const after = /^((?:[^\S\n]|\/\*.*?\*\/|\/\/[^\n]*)*)(\n(?:\s|\/\/[^\n]*|\/\*[\s\S]*?\*\/)*)?([\s\S]?)/.exec(source.slice(offset))
    const [, gap, lineBreak, nextChar] = after
    const isStatement = start.slot !== '' && (nextChar === '' || /[;}]/.test(nextChar) || (lineBreak !== undefined && /[\p{L}\p{N}_$@"'({/]/u.test(nextChar)))
    const isOperand = start.slot === '' && (nextChar === '' || lineBreak !== undefined || /[);,&|?:\]}]/.test(nextChar)) && !/^[.([]/.test(nextChar)
    if (!isStatement && !isOperand) return []

    const from = isStatement ? start.from : start.near
    const last = T.length
    const shape = plan(T, pair, from, last, skipAngles)
    const text = (a, b) => source.slice(startOf(a), endOf(b - 1))

    // 식을 (덩어리).postfix$ 들로 바꿔 분석하면 덩어리마다 타입을 알 수 있다.
    const asked = shape.leaves.length > 0 ? shape.leaves.map(([a, b]) => text(a, b)) : ['0']
    const prefix = source.slice(0, startOf(from)) + asked.map((one) => `(${one}).${PROBE}`).join(' + ') + (isStatement ? '; ' : ' ')
    const a = analyzeFirst([() => prefix + source.slice(offset), () => closeOpen(prefix)])
    if (!a) return []
    const probes = a.tokens.map((t, i) => (t.text === PROBE ? i : -1)).filter((i) => i >= 0)
    if (probes.length !== asked.length || !probes.every((i) => a.receivers.has(i))) return [] // 코드가 올 수 없는 자리(클래스 바로 안 등)
    const types = probes.map((i) => a.receivers.get(i))
    if (types.some((t) => t && (t.isStatic || (t.name === 'PrintStream' && !t.cls)))) return [] // Math. System.out. 처럼 값이 아닌 것
    const at = probes[0]
    const type = shape.leaves.length > 0 || shape.type([]) ? shape.type(types) : null

    const lead = /^[ \t]*/.exec(source.slice(lineStarts[T[from].line]))[0]
    const raw = text(from, last)
    const expr = raw.split('\n').map((l, n) => (n > 0 && l.startsWith(lead) ? l.slice(lead.length) : l)).join('\n') // 넣을 때 편집기가 들여쓰기를 다시 붙인다
    const isSimple = shape.operators.length === 0 && !/^[-+!~]/.test(expr)
    const wrapIf = (needed) => (needed ? `(${expr})` : expr)
    const to = isStatement && nextChar === ';' && lineBreak === undefined ? offset + gap.length + 1 : offset
    const items = []
    const add = (label, detail, body) => items.push({ label, detail, body, from: startOf(from), to })

    const name = primitive(type)
    if (!isStatement) {
      if (name === 'boolean') add('not', '반대로: !식', '!' + escapeBody(wrapIf(!isSimple || shape.isCast)))
      return items
    }

    const lastCall = T[last - 1].text === ')' && T[pair[last - 1] - 1]
    const hasValue = type ? type.name !== 'void' : !types.some((t) => t && t.name === 'void') && !(lastCall && NO_VALUE.has(lastCall.text))
    if (!hasValue || raw === 'null' || (/<\s*>/.test(raw) && raw.includes('->'))) return [] // new PriorityQueue<>((a, b) -> ...) 는 들어갈 변수가 없으면 a, b 의 종류가 정해지지 않는다
    add('sout', '출력: System.out.println(식);', `System.out.println(${escapeBody(expr)});$0`)
    if (shape.leaves.length > 0) add('soutv', '이름과 함께 출력: "식 = " + 식', `System.out.println(${escapeBody(quote(raw + ' = '))} + ${escapeBody(wrapIf(!isSimple))});$0`)
    if (start.slot === 'arrow') return items

    const BLOCK = ' {\n\t$0\n}'
    if (name === 'boolean') add('if', '조건문: if (식) { }', `if (${escapeBody(expr)})${BLOCK}`)
    if (returnsValue(a, at)) add('return', '돌려주기: return 식;', `return ${escapeBody(expr)};$0`)
    if (!type) return items

    const visible = visibleNames(a, at)
    const inner = type.dims > 0 ? { ...type, dims: type.dims - 1 } : !type.cls && ITERABLE.has(type.name) ? type.args[0] : null
    const innerText = typeText(inner, a, at)
    if (innerText) {
      const base = inner.dims > 0 ? ['row'] : /^(int|long|double)$/.test(primitive(inner)) ? ['x', 'y'] : [baseName(inner)]
      add('for', '하나씩 꺼내는 반복문', `for (${innerText} \${1:${free(base, visible)}} : ${escapeBody(expr)})${BLOCK}`)
    }
    const isIndexed = type.dims > 0 || (!type.cls && INDEXED.has(type.name))
    if (isIndexed || name === 'int') {
      const isSum = shape.operators.every((o) => /^[-+*/%]$/.test(o))
      const count = isIndexed ? wrapIf(!isSimple || shape.isCast) + (type.dims > 0 ? '.length' : '.size()') : wrapIf(!isSum)
      const i = free(['i', 'j', 'k'], visible)
      add('fori', '0부터 세는 반복문', `for (int \${1:${i}} = 0; \${1:${i}} < ${escapeBody(count)}; \${1:${i}}++)${BLOCK}`)
      add('forr', '거꾸로 세는 반복문', `for (int \${1:${i}} = ${escapeBody(count)} - 1; \${1:${i}} >= 0; \${1:${i}}--)${BLOCK}`)
    }
    const own = typeText(type, a, at)
    if (start.slot === 'block' && own && !(type.args.length === 0 && /<\s*>/.test(raw))) {
      const getter = lastCall && /^get([A-Z]\w*)$/.exec(lastCall.text)
      const base = getter && !KEYWORDS.has(getter[1].toLowerCase()) ? getter[1][0].toLowerCase() + getter[1].slice(1) : baseName(type)
      const used = new Set(a.tokens.filter((t) => t.type === 'word').map((t) => t.text))
      add('var', '변수에 담기: ' + own + ' 이름 = 식;', `${own} \${1:${free([base], used)}} = ${escapeBody(expr)};$0`)
    }
    return items
  }

  const api = { postfixAt }
  if (node) module.exports = api
  else root.javaPostfix = api
})(typeof window !== 'undefined' ? window : globalThis)
