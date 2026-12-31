// Copyright (c) dendr000. MIT License.
// Java 파일 하나를 읽어 선언(클래스·메서드·필드·변수)과 그것을 쓰는 자리를 연결한다. 화면(DOM)을 모르는 순수 함수.
// 글자가 같은지가 아니라 같은 선언을 가리키는지를 본다. 무엇을 가리키는지 알 수 없는 자리는 추측하지 않고 "모름"으로 남긴다.
(function (root) {
  const node = typeof module !== 'undefined' && module.exports
  const { tokenize } = node ? require('./code-tokens') : root.codeTokens
  const { KEYWORDS, PRIMS } = node ? require('./java-scope') : root.javaScope
  const lambdas = node ? require('./java-lambda-types') : root.javaLambdaTypes
  const { returnType, fieldType } = node ? require('./java-chain-types') : root.javaChainTypes

  const words = (text) => new Set(text.split(' '))
  const MODIFIERS = words('public private protected static final abstract synchronized default native transient volatile strictfp sealed')
  const OPENERS = { '(': ')', '[': ']', '{': '}' }
  // 원소 하나를 돌려주는 메서드(List<X>.get -> X)와, 원소 타입이 그대로인 메서드
  const ELEMENT = words('get poll peek remove pop next first last element take push pollFirst pollLast peekFirst peekLast getFirst getLast removeFirst removeLast orElse orElseThrow min max findFirst findAny previous floor ceiling lower higher')
  const SAME = words('filter sorted distinct limit skip peek stream iterator listIterator toList subList descendingIterator reversed headSet tailSet parallelStream')
  const OPTIONAL = words('min max findFirst findAny')
  const MAP_VALUE = words('get getOrDefault remove put putIfAbsent')
  const SAME_ARGUMENT = words('Comparator BinaryOperator UnaryOperator Predicate Consumer Supplier')

  // 물려받는 이름이 뻔한 인터페이스와 그 메서드. 이 밖의 이름은 물려받은 것이 아니라고 볼 수 있다.
  const INTERFACES = {
    Runnable: words('run'), Callable: words('call'), Comparable: words('compareTo'),
    Comparator: words('compare reversed thenComparing thenComparingInt thenComparingLong thenComparingDouble'),
    Iterable: words('iterator forEach spliterator'), Iterator: words('hasNext next remove forEachRemaining'),
    Cloneable: new Set(), Serializable: words('writeObject readObject readObjectNoData writeReplace readResolve'),
  }
  const isPlain = (type) => Boolean(type && !type.cls && Object.hasOwn(INTERFACES, type.name))

  const external = (name, args, dims) => ({ name, args: args || [], dims: dims || 0, cls: null })
  const ofClass = (cls) => ({ name: cls.name, args: [], dims: 0, cls })
  const asClassName = (type) => type && { ...type, isStatic: true } // 값이 아니라 클래스 이름 자체(Math., Person.)
  const element = (type) => (!type || type.name === '?' ? null : type.dims > 0 ? { ...type, dims: type.dims - 1 } : !type.cls && type.args.length === 1 ? type.args[0] : null)

  // 타입 매개변수(T)가 든 타입에 실제 타입을 넣는다. actual: T 의 선언 -> 타입. 모르는 자리는 null
  function fill(type, actual) {
    if (!type) return null
    if (type.parameter) {
      const real = actual.get(type.parameter)
      return real ? { ...real, dims: real.dims + type.dims } : null
    }
    return { ...type, args: type.args.map((a) => fill(a, actual)) }
  }
  const NOTHING = new Map()
  // Pair<String, Point> -> { A: String, B: Point }
  const actualOf = (type) => (type && type.cls && type.cls.typeParameters ? new Map(type.cls.typeParameters.map((p, n) => [p, type.args[n]])) : NOTHING)

  // from~to 번 토큰을 읽기 좋은 글로: 'Map<String, Integer> m'
  function textOf(tokens, from, to) {
    let out = ''
    for (let i = from; i < to; i++) {
      const [previous, t] = [i > from ? tokens[i - 1] : null, tokens[i]]
      out += (previous && (previous.text === ',' || (previous.type === 'word' && t.type === 'word') || (/^[>\].]$/.test(previous.text) && t.type === 'word' && previous.column + 1 !== t.column) || (previous.line === t.line && previous.column + previous.text.length < t.column)) ? ' ' : '') + t.text
    }
    return out
  }

  // 반환: { tokens, symbols, bound, unknown, duplicates, classes } 또는 { errorLine }(괄호 짝·따옴표가 안 맞음)
  //   tokens: [{ type, text, line, column }] (주석 제외, 줄·칸은 0부터)
  //   symbols: [{ kind, name, token(선언 자리 번호), refs(쓰인 자리 번호들), owner, ... }]
  //   pair[번호]: 짝이 되는 괄호의 번호, receivers: 점 뒤 이름의 번호 -> 점 앞 식의 타입(모르면 null)
  //   bound[번호]: 그 자리가 가리키는 선언, unknown: [{ token, member }] 무엇인지 모르는 자리
  function analyze(source) {
    const read = tokenize(source.replace(/\r\n/g, '\n'), 'java')
    if (!read.tokens) return { errorLine: read.errorLine }
    const T = read.tokens.filter((t) => t.type !== 'comment')
    const pair = new Array(T.length)
    const open = []
    for (let i = 0; i < T.length; i++) {
      if (T[i].type !== 'op') continue
      const c = T[i].text
      if (Object.hasOwn(OPENERS, c)) open.push(i)
      else if (c === ')' || c === ']' || c === '}') {
        const o = open.pop()
        if (o === undefined) return { errorLine: T[i].line }
        if (OPENERS[T[o].text] !== c) return { errorLine: T[c === '}' ? o : i].line }
        pair[o] = i
        pair[i] = o
      }
    }
    if (open.length > 0) return { errorLine: T[open.pop()].line }

    const symbols = []
    const bound = new Array(T.length).fill(null)
    const unknown = []
    const receivers = new Map()
    const bodies = new Map() // 람다가 시작하는 자리 -> 돌려주는 타입(식 하나로 된 람다만)
    const classes = []
    let duplicates = 0

    const is = (i, text) => i < T.length && T[i].type !== 'text' && T[i].text === text
    const isIdent = (i) => i < T.length && T[i].type === 'word' && !KEYWORDS.has(T[i].text)

    function addSymbol(kind, i, props) {
      const symbol = { kind, name: T[i].text, token: i, refs: [], type: null, owner: null, ...props }
      symbols.push(symbol)
      bound[i] = symbol
      return symbol
    }
    function bind(i, symbol) {
      if (bound[i] !== symbol) symbol.refs.push(i)
      bound[i] = symbol
    }
    const unsure = (i, member) => unknown.push({ token: i, member })

    // ---- 이름이 보이는 범위 ----
    // scope: { parent, names: Map, types: Map, cls(클래스 본문이면 그 클래스) }
    const newScope = (parent, cls) => ({ parent, names: new Map(), types: new Map(), cls: cls || null })

    function declare(scope, i, kind, type, props) {
      const name = T[i].text
      for (let s = scope; s && !s.cls; s = s.parent) if (s.names.has(name)) duplicates++ // 자바는 지역 변수끼리 가리지 못한다
      const symbol = addSymbol(kind, i, { type, ...props })
      scope.names.set(name, symbol)
      return symbol
    }
    // 클래스와 그 위 클래스들에서 찾는다. seen 은 서로 상속하는 잘못된 코드에서 끝없이 돌지 않게 한다.
    function inClass(cls, pick, seen = new Set()) {
      if (!cls || seen.has(cls)) return null
      seen.add(cls)
      const found = pick(cls)
      if (found) return found
      for (const parent of cls.supers) {
        const up = inClass(parent.cls, pick, seen)
        if (up) return up
      }
      return null
    }
    const fieldOf = (cls, name) => inClass(cls, (c) => c.fields.get(name))
    const methodsOf = (cls, name) => inClass(cls, (c) => c.methods.get(name))
    const typeOf = (cls, name) => inClass(cls, (c) => c.types.get(name))

    // 이 클래스가 이 파일에 없는 클래스를 상속하면, 안에서 부른 이름이 물려받은 것일 수 있어 바깥에서 찾지 않는다.
    const opaque = (cls) => Boolean(inClass(cls, (c) => c.opaque))

    function findVariable(scope, name) {
      for (let s = scope; s; s = s.parent) {
        const found = s.names.get(name) || (s.cls && fieldOf(s.cls, name))
        if (found) return found
        if (s.cls && opaque(s.cls)) return null
      }
      return null
    }
    function findType(scope, name) {
      for (let s = scope; s; s = s.parent) {
        const found = s.types.get(name) || (s.cls && typeOf(s.cls, name))
        if (found) return found
      }
      return null
    }
    function findMethods(scope, name) {
      for (let s = scope; s; s = s.parent) {
        const found = s.cls && methodsOf(s.cls, name)
        if (found) return found
        if (s.cls && opaque(s.cls)) return null
      }
      return null
    }
    const currentClass = (scope) => {
      for (let s = scope; s; s = s.parent) if (s.cls) return s.cls
      return null
    }

    // ---- 타입 읽기 ----
    // i 에서 타입을 읽는다. 타입이 아니면 null. 연결은 하지 않는다(시험 삼아 읽어 보는 데도 쓴다).
    function readType(i) {
      i = skipAnnotations(i)
      let type
      if (i < T.length && PRIMS.has(T[i].text)) type = { path: [i], args: [], dims: 0, next: i + 1 }
      else if (is(i, '?')) {
        const bounded = is(i + 1, 'extends') || is(i + 1, 'super') ? readType(i + 2) : null
        return bounded || { path: [], args: [], dims: 0, next: i + 1 }
      } else if (isIdent(i)) {
        type = { path: [i], args: [], dims: 0, next: i + 1 }
        for (;;) {
          if (is(type.next, '<')) {
            let k = type.next + 1
            const args = []
            while (!is(k, '>')) {
              const arg = readType(k)
              if (!arg) return null
              args.push(arg)
              k = arg.next
              while (is(k, '&')) {
                const more = readType(k + 1)
                if (!more) return null
                args[args.length - 1].also = (args[args.length - 1].also || []).concat(more)
                k = more.next
              }
              if (is(k, ',')) k++
              else if (!is(k, '>')) return null
            }
            type.args = type.args.concat(args)
            type.next = k + 1
          }
          if (is(type.next, '.') && isIdent(type.next + 1)) {
            type.path.push(type.next + 1)
            type.next += 2
          } else break
        }
      } else return null
      while (is(type.next, '[') && is(type.next + 1, ']')) {
        type.dims++
        type.next += 2
      }
      if (is(type.next, '.') && is(type.next + 1, '.') && is(type.next + 2, '.')) {
        type.dims++
        type.next += 3
      }
      return type
    }

    // 읽은 타입의 이름들을 선언에 연결하고, 타입 값으로 바꾼다. 타입 매개변수(T)의 실제 타입은 모르므로 null.
    const useType = (read, scope) => fill(linkType(read, scope), NOTHING)

    // useType 과 같지만 타입 매개변수를 { parameter } 로 남긴다. 멤버의 타입에 나중에 실제 타입을 넣는 데 쓴다.
    function linkType(read, scope) {
      const args = read.args.map((a) => linkType(a, scope))
      for (const more of read.also || []) useType(more, scope)
      if (read.path.length === 0) return null
      if (PRIMS.has(T[read.path[0]].text)) return external(T[read.path[0]].text, [], read.dims)
      let symbol = null
      read.path.forEach((at, n) => {
        symbol = n === 0 ? findType(scope, T[at].text) : symbol && symbol.cls ? typeOf(symbol.cls, T[at].text) : null
        if (symbol) bind(at, symbol)
        else if (n === 0) unsure(at, false)
      })
      if (symbol && !symbol.cls) return { parameter: symbol, dims: read.dims }
      return symbol ? { name: symbol.name, args, dims: read.dims, cls: symbol.cls } : external(T[read.path[read.path.length - 1]].text, args, read.dims)
    }

    function skipAnnotations(i) {
      while (is(i, '@') && !is(i + 1, 'interface')) {
        i += 2
        while (is(i, '.')) i += 2
        if (is(i, '(')) i = pair[i] + 1
      }
      return i
    }
    // 앞에 붙은 애너테이션과 수식어를 건너뛴다. 반환: { next, set }
    function modifiers(i) {
      const set = new Set()
      for (;;) {
        if (is(i, '@') && !is(i + 1, 'interface')) {
          set.add('@' + (T[i + 1] || {}).text)
          i = skipAnnotations(i)
        } else if (is(i, 'non') && is(i + 1, '-') && is(i + 2, 'sealed')) i += 3
        else if (i < T.length && MODIFIERS.has(T[i].text) && !(T[i].text === 'default' && (is(i + 1, ':') || is(i + 1, '->'))) && !(T[i].text === 'sealed' && is(i + 1, '='))) set.add(T[i++].text)
        else return { next: i, set }
      }
    }
    const typeWord = (i) => is(i, 'class') || is(i, 'interface') || is(i, 'enum') || (is(i, '@') && is(i + 1, 'interface')) || (is(i, 'record') && isIdent(i + 1) && (is(i + 2, '(') || is(i + 2, '<')))

    // <T extends A, U> 의 이름들을 선언하고 list 에 순서대로 담는다. 반환: 다음 자리
    function typeParameters(i, scope, list = []) {
      if (!is(i, '<')) return i
      const start = i
      let depth = 0
      let end = i
      for (; end < T.length; end++) {
        if (is(end, '<')) depth++
        else if (is(end, '>') && --depth === 0) break
      }
      const bounds = []
      depth = 0
      for (i = start; i < end; i++) {
        if (is(i, '<')) depth++
        else if (is(i, '>')) depth--
        if (depth === 1 && (is(i, '<') || is(i, ',')) && isIdent(i + 1)) {
          list.push(addSymbol('typeParam', i + 1, { cls: null }))
          scope.types.set(T[i + 1].text, list[list.length - 1])
          if (is(i + 2, 'extends')) bounds.push(i + 3)
        }
      }
      for (let at of bounds) {
        for (let read = readType(at); read; read = is(read.next, '&') ? readType(read.next + 1) : null) useType(read, scope)
      }
      return end + 1
    }

    // ---- 1단계: 클래스와 멤버의 이름 모으기 ----
    // i: class 같은 낱말의 자리. 반환: 클래스(본문은 아직 읽지 않음). 모양이 이상하면 null
    function collectType(i, set, outer) {
      const kind = is(i, '@') ? 'annotation' : T[i].text
      const nameAt = i + (kind === 'annotation' ? 2 : 1)
      if (!isIdent(nameAt)) return null
      const cls = { name: T[nameAt].text, kind, set, outer, supers: [], fields: new Map(), methods: new Map(), types: new Map(), members: [], inherits: [], typeParameters: [], headAt: nameAt + 1 }
      let k = nameAt + 1
      while (k < T.length && !is(k, '{')) k = is(k, '(') ? pair[k] + 1 : k + 1
      if (k >= T.length) return null
      cls.open = k
      cls.close = pair[k]
      cls.symbol = addSymbol('type', nameAt, { cls, owner: outer, set, end: cls.close })
      classes.push(cls)
      collectMembers(cls)
      return cls
    }

    function addMethod(cls, i, props) {
      const list = cls.methods.get(T[i].text) || []
      if (list.some((m) => m.count === props.count)) duplicates++
      list.push(addSymbol('method', i, { owner: cls, unclear: [], ...props }))
      cls.methods.set(T[i].text, list)
    }
    function addField(cls, i, kind, props) {
      if (cls.fields.has(T[i].text)) duplicates++
      cls.fields.set(T[i].text, addSymbol(kind, i, { owner: cls, ...props }))
    }
    // 쉼표나 닫는 괄호까지 건너뛴다(괄호 안은 통째로).
    function skipTo(i, end, stops) {
      let angle = 0
      while (i < end) {
        if (is(i, '<') && isTypeArguments(i)) angle++
        else if (is(i, '>') && angle > 0) angle--
        else if (angle === 0 && T[i].type === 'op' && stops.includes(T[i].text)) return i
        i = T[i].type === 'op' && Object.hasOwn(OPENERS, T[i].text) ? pair[i] + 1 : i + 1
      }
      return end
    }
    const isTypeArguments = (i) => {
      const read = i > 0 && isIdent(i - 1) ? readType(i - 1) : null
      return Boolean(read && read.next > i)
    }

    function collectMembers(cls) {
      let i = cls.open + 1
      const end = cls.close
      if (cls.kind === 'record') {
        const paren = skipTo(cls.headAt, cls.open, ['('])
        if (paren < cls.open) {
          for (const p of parameterList(paren)) addField(cls, p.nameAt, 'component', { read: p.read })
          cls.paren = paren
        }
      }
      if (cls.kind === 'enum') {
        while (i < end && !is(i, ';')) {
          i = skipAnnotations(i)
          if (isIdent(i)) {
            addField(cls, i, 'constant', { type: ofClass(cls), set: new Set(['static']) })
            cls.members.push({ kind: 'constant', at: i, end: (i = skipTo(i, end, [',', ';'])) })
          }
          if (is(i, ',')) i++
          else if (!is(i, ';')) break
        }
      }
      while (i < end) {
        if (is(i, ';')) {
          i++
          continue
        }
        const { next, set } = modifiers(i)
        i = next
        if (is(i, '{')) {
          cls.members.push({ kind: 'block', at: i })
          i = pair[i] + 1
          continue
        }
        if (typeWord(i)) {
          const inner = collectType(i, set, cls)
          if (!inner) return
          if (cls.types.has(inner.name)) duplicates++
          cls.types.set(inner.name, inner.symbol)
          cls.members.push({ kind: 'type', cls: inner })
          i = inner.close + 1
          continue
        }
        const member = { set, generics: is(i, '<') ? i : -1 }
        if (member.generics >= 0) {
          let depth = 0
          for (; i < end; i++) {
            if (is(i, '<')) depth++
            else if (is(i, '>') && --depth === 0) break
          }
          i++
        }
        if (isIdent(i) && (is(i + 1, '(') || is(i + 1, '{'))) {
          // 생성자. 이름은 클래스를 가리킨다.
          const paren = is(i + 1, '(') ? i + 1 : -1
          const body = skipTo(paren < 0 ? i + 1 : pair[paren] + 1, end, ['{', ';'])
          if (T[i].text === cls.name) bind(i, cls.symbol)
          cls.members.push({ ...member, kind: 'constructor', at: i, paren, body, end: is(body, '{') ? pair[body] : body })
          i = cls.members[cls.members.length - 1].end + 1
          continue
        }
        const read = readType(i)
        if (!read || !isIdent(read.next)) {
          i = Math.max(i + 1, skipTo(i, end, [';']) + 1) // 쓰다 만 줄은 건너뛴다
          continue
        }
        const nameAt = read.next
        if (is(nameAt + 1, '(')) {
          const body = skipTo(pair[nameAt + 1] + 1, end, ['{', ';'])
          const close = is(body, '{') ? pair[body] : body
          addMethod(cls, nameAt, { set, read, generic: member.generics >= 0, count: parameterList(nameAt + 1).length, varargs: parameterList(nameAt + 1).some((p) => is(p.nameAt - 1, '.')) })
          cls.members.push({ ...member, kind: 'method', at: nameAt, read, paren: nameAt + 1, body, end: close })
          i = close + 1
        } else {
          const stop = skipTo(nameAt, end, [';'])
          const names = declarators(nameAt, stop)
          for (const d of names) addField(cls, d.at, 'field', { set, read, extraDims: d.dims })
          cls.members.push({ kind: 'field', read, names })
          i = stop + 1
        }
      }
    }

    // a = 1, b[] = {2} -> [{ at, dims, from, to }] (from~to 는 = 뒤의 식)
    function declarators(i, stop) {
      const list = []
      while (i < stop && isIdent(i)) {
        const d = { at: i, dims: 0, from: 0, to: 0 }
        i++
        while (is(i, '[') && is(i + 1, ']')) {
          d.dims++
          i += 2
        }
        const comma = skipTo(i, stop, [','])
        if (is(i, '=')) {
          d.from = i + 1
          d.to = comma
        }
        list.push(d)
        i = comma + 1
      }
      return list
    }

    // ( 안의 매개변수들. [{ read, nameAt }]
    function parameterList(paren) {
      const list = []
      let i = paren + 1
      while (i < pair[paren]) {
        const read = readType(modifiers(i).next)
        if (read && isIdent(read.next)) {
          let after = read.next + 1
          while (is(after, '[')) {
            read.dims++
            after += 2
          }
          list.push({ read, nameAt: read.next })
        }
        i = skipTo(i, pair[paren], [',']) + 1
      }
      return list
    }

    // ---- 2단계: 상속 관계와 멤버의 타입 연결 ----
    function linkHeader(cls, outerScope) {
      const scope = newScope(outerScope)
      const after = typeParameters(cls.headAt, scope, cls.typeParameters)
      cls.scope = newScope(scope, cls)
      let i = cls.paren === undefined ? after : pair[cls.paren] + 1
      while (i < cls.open) {
        if (is(i, 'extends') || is(i, 'implements') || is(i, ',')) {
          const read = readType(i + 1)
          if (!read) break
          const type = useType(read, scope)
          if (type && type.cls) cls.supers.push(type)
          else {
            cls.inherits.push(isPlain(type) ? type.name : '')
            if (!isPlain(type)) cls.opaque = true
          }
          i = read.next
        } else if (is(i, 'permits') || is(i, '&')) {
          const read = readType(i + 1)
          if (!read) break
          useType(read, scope)
          i = read.next
          while (is(i, ',')) {
            const more = readType(i + 1)
            if (!more) break
            useType(more, scope)
            i = more.next
          }
        } else i++
      }
      for (const m of cls.members) if (m.kind === 'type') linkHeader(m.cls, cls.scope)
    }

    function linkMembers(cls) {
      for (const symbol of cls.fields.values()) {
        if (!symbol.read) continue
        const type = linkType(symbol.read, cls.scope)
        symbol.declared = type && symbol.extraDims ? { ...type, dims: type.dims + symbol.extraDims } : type
        symbol.type = fill(symbol.declared, NOTHING)
      }
      for (const m of cls.members) {
        if (m.kind === 'type') linkMembers(m.cls)
        else if (m.paren >= 0 || m.kind === 'constructor') {
          m.scope = newScope(cls.scope)
          if (m.generics >= 0) typeParameters(m.generics, m.scope)
          const type = m.read ? linkType(m.read, m.scope) : null
          const symbol = m.kind === 'method' ? bound[m.at] : null
          m.parameters = m.paren >= 0 ? parameterList(m.paren).map((p) => ({ nameAt: p.nameAt, declared: linkType(p.read, m.scope) })) : []
          for (const p of m.parameters) p.type = fill(p.declared, NOTHING)
          if (symbol) Object.assign(symbol, { declared: type, type: fill(type, NOTHING), parameters: m.parameters.map((p) => p.declared) })
          for (let i = (m.paren >= 0 ? pair[m.paren] : m.at) + 1; i < m.body; i++) {
            if (!is(i, 'throws') && !is(i, ',')) continue
            const read = readType(i + 1)
            if (read) useType(read, m.scope)
          }
        }
      }
    }

    // ---- 3단계: 본문 읽기 ----
    function walkClass(cls) {
      for (const m of cls.members) {
        if (m.kind === 'type') walkClass(m.cls)
        else if (m.kind === 'block') block(m.at, cls.scope)
        else if (m.kind === 'field') {
          for (const d of m.names) if (d.to > d.from) expression(d.from, d.to, cls.scope, bound[d.at].type, true)
        } else if (m.kind === 'constant') {
          let i = m.at + 1
          if (is(i, '(')) {
            expression(i + 1, pair[i], cls.scope, null)
            i = pair[i] + 1
          }
          if (is(i, '{')) anonymous(i, ofClass(cls), cls.scope)
        } else {
          for (const p of m.parameters) declare(m.scope, p.nameAt, 'parameter', p.type)
          if (is(m.body, '{')) block(m.body, m.scope)
        }
      }
    }

    function openClass(cls, scope) {
      linkHeader(cls, scope)
      linkMembers(cls)
      walkClass(cls)
    }

    // new X() { ... } 의 본문
    function anonymous(brace, superType, scope) {
      const cls = { name: '', kind: 'class', set: new Set(), outer: currentClass(scope), supers: superType && superType.cls ? [superType] : [], inherits: superType && superType.cls ? [] : [isPlain(superType) ? superType.name : ''], opaque: !(superType && superType.cls) && !isPlain(superType), fields: new Map(), methods: new Map(), types: new Map(), members: [], open: brace, close: pair[brace], headAt: brace, symbol: null }
      classes.push(cls)
      collectMembers(cls)
      openClass(cls, scope)
    }

    function block(brace, scope) {
      statements(brace + 1, pair[brace], newScope(scope))
    }
    function statements(i, end, scope) {
      while (i < end) i = Math.max(i + 1, statement(i, end, scope))
    }

    // 문장 하나를 읽고 다음 자리를 돌려준다.
    function statement(i, end, scope) {
      if (is(i, ';')) return i + 1
      if (is(i, '{')) {
        block(i, scope)
        return pair[i] + 1
      }
      const text = T[i].type === 'word' ? T[i].text : ''
      if ((text === 'if' || text === 'while' || text === 'synchronized') && is(i + 1, '(')) {
        const inner = newScope(scope)
        expression(i + 2, pair[i + 1], inner, null)
        let next = statement(pair[i + 1] + 1, end, inner)
        if (text === 'if' && is(next, 'else')) next = statement(next + 1, end, inner)
        // if (!(o instanceof A a)) return; 뒤에서도 a 가 보이므로 바깥에도 남긴다.
        for (const [name, symbol] of inner.names) if (symbol.kind === 'pattern') scope.names.set(name, symbol)
        return next
      }
      if (text === 'for' && is(i + 1, '(')) return forStatement(i, end, scope)
      if (text === 'do') {
        const next = statement(i + 1, end, newScope(scope))
        if (!is(next, 'while') || !is(next + 1, '(')) return next
        expression(next + 2, pair[next + 1], scope, null)
        return pair[next + 1] + 2
      }
      if (text === 'try') return tryStatement(i, end, scope)
      if (text === 'switch' && is(i + 1, '(')) {
        expression(i + 2, pair[i + 1], scope, null)
        const brace = pair[i + 1] + 1
        if (!is(brace, '{')) return brace
        switchBody(brace, scope)
        return pair[brace] + 1
      }
      if (text === 'break' || text === 'continue') return skipTo(i, end, [';']) + 1
      if (text === 'return' || text === 'throw' || text === 'assert' || text === 'else') return expressionStatement(i + 1, end, scope)
      if (text === 'yield' && !(is(i + 1, '=') || is(i + 1, '.') || is(i + 1, '++') || is(i + 1, '--'))) return expressionStatement(i + 1, end, scope)
      if (isIdent(i) && is(i + 1, ':')) return statement(i + 2, end, scope) // 이름표
      const { next, set } = modifiers(i)
      if (typeWord(next)) {
        const cls = collectType(next, set, currentClass(scope))
        if (!cls) return skipTo(next, end, [';', '{'])
        scope.types.set(cls.name, cls.symbol)
        openClass(cls, scope)
        return cls.close + 1
      }
      const read = readType(next)
      if (read && isIdent(read.next) && (read.next + 1 >= end || ['=', ';', ',', '['].some((c) => is(read.next + 1, c)))) {
        const stop = skipTo(read.next, end, [';'])
        localVariables(read, stop, scope)
        return stop + 1
      }
      return expressionStatement(i, end, scope)
    }

    function expressionStatement(i, end, scope) {
      const stop = skipTo(i, end, [';'])
      expression(i, stop, scope, null)
      return stop + 1
    }

    function localVariables(read, stop, scope) {
      const type = useType(read, scope)
      for (const d of declarators(read.next, stop)) {
        const symbol = declare(scope, d.at, 'variable', type && d.dims ? { ...type, dims: type.dims + d.dims } : type)
        if (d.to <= d.from) continue
        const value = expression(d.from, d.to, scope, symbol.type, true)
        if (type && type.name === 'var' && !type.cls) symbol.type = value
      }
    }

    function forStatement(i, end, scope) {
      const inner = newScope(scope)
      const close = pair[i + 1]
      const start = modifiers(i + 2).next
      const read = readType(start)
      if (read && isIdent(read.next) && is(read.next + 1, ':')) {
        const type = useType(read, inner)
        const symbolAt = read.next
        const list = expression(read.next + 2, close, inner, null)
        declare(inner, symbolAt, 'variable', type && type.name === 'var' && !type.cls ? element(list) : type)
      } else {
        const first = skipTo(start, close, [';'])
        if (read && isIdent(read.next)) localVariables(read, first, inner)
        else expression(start, first, inner, null)
        expression(first + 1, close, inner, null)
      }
      return statement(close + 1, end, inner)
    }

    function tryStatement(i, end, scope) {
      const inner = newScope(scope)
      i++
      if (is(i, '(')) {
        statements(i + 1, pair[i], inner)
        i = pair[i] + 1
      }
      if (!is(i, '{')) return i
      block(i, inner)
      i = pair[i] + 1
      while (is(i, 'catch') && is(i + 1, '(')) {
        const handler = newScope(scope)
        let k = modifiers(i + 2).next
        let read = readType(k)
        let type = null
        for (let count = 0; read; count++) {
          type = useType(read, handler)
          if (count > 0) type = external('Exception') // A | B: 둘 다 담을 수 있는 종류
          k = read.next
          read = is(k, '|') ? readType(k + 1) : null
        }
        if (isIdent(k)) declare(handler, k, 'parameter', type)
        i = pair[i + 1] + 1
        if (!is(i, '{')) return i
        block(i, handler)
        i = pair[i] + 1
      }
      if (is(i, 'finally') && is(i + 1, '{')) {
        block(i + 1, scope)
        i = pair[i + 1] + 1
      }
      return i
    }

    function switchBody(brace, outer) {
      const end = pair[brace]
      const shared = newScope(outer)
      let i = brace + 1
      while (i < end) {
        if (is(i, 'case') || (is(i, 'default') && (is(i + 1, ':') || is(i + 1, '->')))) {
          const stop = skipTo(i + 1, end, [':', '->'])
          const arrow = is(stop, '->')
          const scope = arrow ? newScope(shared) : shared
          if (is(i, 'case')) caseLabel(i + 1, stop, scope)
          i = arrow ? statement(stop + 1, end, scope) : stop + 1
        } else i = Math.max(i + 1, statement(i, end, shared))
      }
    }

    function caseLabel(i, stop, scope) {
      while (i < stop) {
        const comma = skipTo(i, stop, [','])
        const read = readType(i)
        if (read && (isIdent(read.next) || is(read.next, '(')) && read.next < comma) {
          const next = pattern(i, scope)
          if (is(next, 'when')) expression(next + 1, stop, scope, null)
          else if (next < comma) expression(next, stop, scope, null)
          return
        }
        if (isIdent(i) && i + 1 === comma) {
          // case RED: 는 enum 의 상수이거나 final 변수다. 둘 다 있으면 모르는 것으로 둔다.
          const constants = symbols.filter((s) => s.kind === 'constant' && s.name === T[i].text)
          const variable = findVariable(scope, T[i].text)
          const options = new Set([...constants, ...(variable ? [variable] : [])])
          if (options.size === 1) bind(i, [...options][0])
          else unsure(i, options.size > 1)
        } else expression(i, comma, scope, null)
        i = comma + 1
      }
    }

    // Type name 또는 Type(안쪽 패턴들). 반환: 다음 자리
    function pattern(i, scope) {
      const read = readType(modifiers(i).next)
      if (!read) return i + 1
      const type = useType(read, scope)
      let next = read.next
      if (is(next, '(')) {
        for (let k = next + 1; k < pair[next]; k = skipTo(k, pair[next], [',']) + 1) pattern(k, scope)
        next = pair[next] + 1
      }
      if (isIdent(next) && !is(next, 'when')) declare(scope, next++, 'pattern', type)
      return next
    }

    // 식을 읽는다. 식이 한 덩어리(a.b().c)면 그 타입, 아니면 null.
    //   expected: 이 식이 들어갈 자리의 타입(람다 매개변수와 <> 의 타입을 알아내는 데 쓴다)
    //   direct: 식 전체가 그 자리에 바로 들어가는가
    function expression(i, end, scope, expected, direct) {
      let parts = 0
      let result = null
      let cast = null
      let operator = false
      while (i < end) {
        const t = T[i]
        if (is(i, '(') && is(pair[i] + 1, '->')) {
          i = lambda(i, end, scope, expected)
          parts++
        } else if (isIdent(i) && is(i + 1, '->')) {
          i = lambda(i, end, scope, expected)
          parts++
        } else if (is(i, 'instanceof')) {
          const start = modifiers(i + 1).next
          const read = readType(start)
          operator = true
          i = !read ? i + 1 : isIdent(read.next) || is(read.next, '(') ? pattern(start, scope) : (useType(read, scope), read.next)
        } else if (is(i, '(')) {
          const read = readType(i + 1)
          const after = pair[i] + 1
          const isCast = read && read.next === pair[i] && after < end && !is(after, 'instanceof') && (T[after].type !== 'op' || is(after, '(') || is(after, '!') || is(after, '~'))
          if (isCast) {
            const type = useType(read, scope)
            if (parts === 0 && !cast) cast = type
            i = after
          } else {
            const p = chain(after, expression(i + 1, pair[i], scope, expected, direct), scope, expected)
            result = p.type
            i = p.next
            parts++
          }
        } else if (t.type === 'word' || t.type === 'text') {
          const p = primary(i, scope, expected, end)
          result = p.type
          i = Math.max(i + 1, p.next)
          parts++
        } else if (is(i, '{')) {
          // 배열 초기값
          for (let k = i + 1; k < pair[i]; ) {
            const stop = skipTo(k, pair[i], [','])
            expression(k, stop, scope, element(expected), true)
            k = stop + 1
          }
          i = pair[i] + 1
          operator = true
        } else {
          operator = true
          i++
        }
      }
      return parts === 1 && !operator ? cast || result : null
    }

    // 람다의 매개변수 n번째의 타입
    function lambdaParameter(expected, n) {
      if (!expected) return null
      if (expected.lambda) return expected.lambda[Math.min(n, expected.lambda.length - 1)] || null
      if (expected.cls) {
        const methods = [...expected.cls.methods.values()].flat().filter((m) => !m.set.has('static') && !m.set.has('default'))
        return methods.length === 1 && methods[0].parameters ? fill(methods[0].parameters[n], actualOf(expected)) : null
      }
      return expected.args[SAME_ARGUMENT.has(expected.name) ? 0 : n] || null
    }

    function lambda(i, end, scope, expected) {
      const inner = newScope(scope)
      let arrow
      if (is(i, '(')) {
        arrow = pair[i] + 1
        const typed = parameterList(i)
        if (typed.length > 0) for (const p of typed) declare(inner, p.nameAt, 'parameter', isVar(p.read) ? null : useType(p.read, inner))
        else {
          let n = 0
          for (let k = i + 1; k < pair[i]; k++) if (isIdent(k)) declare(inner, k, 'parameter', lambdaParameter(expected, n++), { lambda: true })
        }
      } else {
        arrow = i + 1
        declare(inner, i, 'parameter', lambdaParameter(expected, 0), { lambda: true })
      }
      if (is(arrow + 1, '{')) {
        block(arrow + 1, inner)
        return pair[arrow + 1] + 1
      }
      const stop = skipTo(arrow + 1, end, [','])
      bodies.set(i, expression(arrow + 1, stop, inner, null))
      return stop
    }
    const isVar = (read) => read.path.length === 1 && T[read.path[0]].text === 'var'

    // 반환: 인수마다의 타입
    function callArguments(paren, scope, expectedOf) {
      return argumentStarts(paren).map((k, n) => expression(k, argumentEnd(k, pair[paren]), scope, expectedOf ? expectedOf(n) : null, true))
    }
    function argumentStarts(paren) {
      const starts = []
      for (let k = paren + 1; k < pair[paren]; k = argumentEnd(k, pair[paren]) + 1) starts.push(k)
      return starts
    }
    // a < b, c > d 처럼 헷갈리는 모양은 제네릭으로 읽히지 않을 때만 쉼표에서 끊는다.
    const argumentEnd = (k, end) => skipTo(k, end, [','])

    function primary(i, scope, expected, end) {
      const t = T[i]
      if (t.type === 'text') return chain(i + 1, t.text[0] === '"' ? external('String') : null, scope, expected)
      if (t.text === 'new') return creation(i, scope, expected)
      if (t.text === 'switch' && is(i + 1, '(')) {
        expression(i + 2, pair[i + 1], scope, null)
        const brace = pair[i + 1] + 1
        if (!is(brace, '{')) return { next: brace, type: null }
        switchBody(brace, scope)
        return { next: pair[brace] + 1, type: null }
      }
      if (t.text === 'this' || t.text === 'super') {
        const cls = currentClass(scope)
        if (is(i + 1, '(')) {
          callArguments(i + 1, scope)
          return { next: pair[i + 1] + 1, type: null }
        }
        const up = cls && cls.supers[0]
        return chain(i + 1, t.text === 'this' ? cls && ofClass(cls) : up || external('?'), scope, expected)
      }
      if (PRIMS.has(t.text)) return chain(i + 1, external(t.text), scope, expected)
      if (!isIdent(i)) return { next: i + 1, type: null }
      if (is(i + 1, '(')) {
        const methods = findMethods(scope, t.text)
        return chain(pair[i + 1] + 1, call(i, methods, scope), scope, expected)
      }
      const variable = findVariable(scope, t.text)
      if (variable) {
        bind(i, variable)
        return chain(i + 1, variable.type, scope, expected)
      }
      const type = findType(scope, t.text)
      if (type) {
        bind(i, type)
        return chain(i + 1, type.cls ? asClassName(ofClass(type.cls)) : null, scope, expected)
      }
      unsure(i, false)
      return chain(i + 1, asClassName(external(t.text)), scope, expected)
    }

    // 메서드 부르기. 같은 이름이 여럿이면 인수 개수로 고른다. 맞는 것이 없으면 첫 번째로 두고, 어느 것인지 모른다고 적어 둔다.
    //   type: 점 앞의 타입(Box<String> 의 메서드면 T 자리에 String 을 넣는다)
    function call(i, methods, scope, type) {
      const actual = actualOf(type)
      let method = null
      if (methods) {
        const count = argumentStarts(i + 1).length
        method = methods.find((m) => m.count === count)
        if (!method) (method = methods[0]).unclear.push(i)
        bind(i, method)
      } else unsure(i, false)
      callArguments(i + 1, scope, (n) => (method && method.parameters ? fill(method.parameters[n], actual) : null))
      return method && !method.generic ? fill(method.declared, actual) : null
    }

    function creation(i, scope, expected) {
      const read = readType(i + 1)
      if (!read) return { next: i + 1, type: null }
      let type = useType(read, scope)
      let next = read.next
      if (is(next, '(')) {
        // new ArrayList<>(): 들어갈 자리의 꺾쇠와 같다. 내가 만든 클래스는 같은 클래스일 때만 믿는다.
        const isWhole = !is(pair[next] + 1, '.')
        if (type && type.args.length === 0 && is(next - 1, '>') && expected && (type.cls ? isWhole && expected.cls === type.cls : true)) type = { ...type, args: expected.args || [] }
        const item = type && !type.cls ? type.args[0] : null
        const constructor = type && type.cls && type.cls.members.filter((m) => m.kind === 'constructor')
        callArguments(next, scope, (n) => (constructor && constructor.length === 1 && constructor[0].parameters ? fill((constructor[0].parameters[n] || {}).declared, actualOf(type)) : lambdas.place([item])))
        next = pair[next] + 1
        if (is(next, '{')) {
          anonymous(next, type, scope)
          next = pair[next] + 1
        }
      } else {
        let dims = 0
        while (is(next, '[')) {
          expression(next + 1, pair[next], scope, null)
          next = pair[next] + 1
          dims++
        }
        if (type) type = { ...type, dims: type.dims + dims }
        if (is(next, '{')) {
          expression(next, pair[next] + 1, scope, type, true)
          next = pair[next] + 1
        }
      }
      return chain(next, type, scope, expected)
    }

    // 점, 대괄호, :: 로 이어지는 부분
    function chain(i, type, scope, expected) {
      for (;;) {
        if (is(i, '[')) {
          expression(i + 1, pair[i], scope, null)
          type = element(type)
          i = pair[i] + 1
        } else if (is(i, '::')) {
          if (isIdent(i + 1)) member(i + 1, type, true)
          return { next: i + 2, type: null }
        } else if (is(i, '.')) {
          let k = i + 1
          if (is(k, '<')) while (k < T.length && !is(k++, '>'));
          if (is(k, 'new')) return creation(k, scope, expected)
          if (is(k, 'this')) {
            type = type && { ...type, isStatic: false }
            i = k + 1
          }
          else if (is(k, 'class') || is(k, 'super')) {
            type = external('?')
            i = k + 1
          } else if (!isIdent(k)) return { next: k, type: null }
          else if (is(k + 1, '(')) {
            type = memberCall(k, type, scope, expected)
            i = pair[k + 1] + 1
          } else {
            type = member(k, type, false)
            i = k + 1
          }
        } else return { next: i, type }
      }
    }

    // 점 뒤의 이름을 연결한다. 반환: 필드의 타입
    function member(i, type, isMethod) {
      const name = T[i].text
      receivers.set(i, type)
      if (!type) {
        unsure(i, true)
        return null
      }
      if (type.dims > 0) return !isMethod && name === 'length' ? external('int') : null
      if (!type.cls && type.isStatic && type.name === 'Map' && name === 'Entry') return asClassName(external('Entry'))
      if (!type.cls) return isMethod ? null : fieldType(type, name)
      if (isMethod && (methodsOf(type.cls, name) || []).length > 1) methodsOf(type.cls, name)[0].unclear.push(i) // A::f 는 어느 f 인지 모른다
      const found = isMethod ? (methodsOf(type.cls, name) || [])[0] || fieldOf(type.cls, name) : fieldOf(type.cls, name) || typeOf(type.cls, name)
      if (!found) return null
      bind(i, found)
      return found.kind === 'type' ? asClassName(ofClass(found.cls)) : fill(found.declared || found.type, actualOf(type))
    }

    function memberCall(i, type, scope, expected) {
      const name = T[i].text
      receivers.set(i, type)
      if (type && type.cls && type.dims === 0) {
        const methods = methodsOf(type.cls, name)
        if (methods) return call(i, methods, scope, type)
        const component = fieldOf(type.cls, name)
        if (component && component.kind === 'component') bind(i, component) // record 의 x()
        callArguments(i + 1, scope)
        if (component && component.kind === 'component') return fill(component.declared, actualOf(type))
        if (type.cls.kind === 'enum' && name === 'values') return { ...ofClass(type.cls), dims: 1 }
        if (type.cls.kind === 'enum' && name === 'valueOf') return ofClass(type.cls)
        return returnType(external(type.cls.kind === 'enum' && name === 'name' ? 'String' : '', []), name === 'name' ? 'toString' : name) || null
      }
      if (!type) unsure(i, true)
      const known = type && type.dims === 0 ? type : null
      if (known && (known.name === 'Collections' || known.name === 'Arrays') && known.args.length === 0) {
        // Collections.sort(list, (a, b) -> ...): 첫 인수의 원소 타입
        const first = argumentEnd(i + 2, pair[i + 1])
        const list = expression(i + 2, first, scope, null, true)
        const item = element(list)
        for (let k = first + 1; k < pair[i + 1]; ) {
          const stop = argumentEnd(k, pair[i + 1])
          expression(k, stop, scope, lambdas.place([item]), true)
          k = stop + 1
        }
        return utilityType(name, list, item)
      }
      const starts = argumentStarts(i + 1)
      const bodyOf = (n) => (n < starts.length ? lambdas.boxed(bodies.get(starts[n])) : null)
      let result = null
      let hint = () => null
      if (known && known.isStatic && (known.name === 'Comparator' || known.name === 'Entry')) {
        // Comparator.comparingInt(x -> x.a): x 의 타입은 이 비교기가 들어갈 자리에서 안다.
        const item = (expected && (expected.lambda ? expected.lambda[0] : expected.name === 'Comparator' ? expected.args[0] : null)) || null
        hint = (n) => lambdas.comparing(known.name, name, item, n, bodyOf)
        result = external('Comparator', [item])
      } else if (known && known.isStatic && known.name === 'Collectors') {
        const item = (expected && expected.element) || null
        hint = (n) => lambdas.collecting(name, item, n, bodyOf)
      } else if (known) {
        hint = (n) => lambdas.argument(known, name, starts.length, n, bodyOf)
        if (known.args.length === 1) {
          const item = known.args[0]
          if (known.name === 'Comparator') result = known
          else if (item && SAME.has(name) && !(name === 'peek' && known.name !== 'Stream')) result = external(/tream$/.test(name) ? 'Stream' : known.name, [item])
          else if (item && ELEMENT.has(name)) result = known.name === 'Stream' && OPTIONAL.has(name) ? external('Optional', [item]) : item
        } else if (known.args.length === 2 && known.name !== 'Entry' && MAP_VALUE.has(name)) result = known.args[1]
      }
      const listed = known && name === 'collect' ? collected(i + 2, known.args[0]) : known && returnType(known, name)
      if (listed !== undefined) result = listed
      const types = callArguments(i + 1, scope, hint)
      if (is(i - 1, '>')) return listed === undefined || /^(of|map|flatMap|mapToObj)$/.test(name) ? null : result // Stream.<Base>of(...): 적어 준 타입은 읽지 않는다
      const made = known && !known.isStatic ? lambdas.result(known, name, bodyOf) : undefined
      if (made) return made
      if (known && known.isStatic && name === 'of' && /^(List|Set|Stream)$/.test(known.name)) return external(known.name, [sameType(types)])
      return result
    }

    // List.of(a, b) 의 원소 타입. 모두 같은 타입일 때만 안다(배열 하나를 넣으면 뜻이 달라지므로 모르는 것으로 둔다).
    function sameType(types) {
      const list = types.map(lambdas.boxed)
      const first = list[0]
      return first && first.dims === 0 && first.args.length === 0 && list.every((t) => t && t.dims === 0 && t.name === first.name && t.cls === first.cls && t.args.length === 0) ? first : null
    }

    // Arrays.이름(...)·Collections.이름(...) 의 결과. list: 첫 인수의 타입, item: 그 원소의 타입
    function utilityType(name, list, item) {
      if (name === 'max' || name === 'min') return item
      if (name === 'stream' && item) {
        const numbers = { int: 'IntStream', long: 'LongStream', double: 'DoubleStream' }
        return item.dims === 0 && Object.hasOwn(numbers, item.name) ? external(numbers[item.name]) : external('Stream', [item])
      }
      if (name === 'asList') return external('List', [list && list.dims > 0 && !PRIMS.has(item && item.name) ? item : null])
      if (name === 'copyOf' || name === 'copyOfRange' || name === 'unmodifiableList') return list
      return name === 'toString' || name === 'deepToString' ? external('String') : null
    }

    // stream.collect(Collectors.toList()) 처럼 뻔한 것만 안다. i: 괄호 안 첫 자리
    function collected(i, item) {
      if (!is(i, 'Collectors') || !is(i + 1, '.') || !is(i + 3, '(') || !is(pair[i + 3] + 1, ')')) return null
      const name = T[i + 2].text
      if (name === 'joining') return external('String')
      return name === 'toList' ? external('List', [item || null]) : name === 'toSet' ? external('Set', [item || null]) : null
    }

    // ---- 파일 전체 ----
    const rootScope = newScope(null)
    const tops = []
    for (let i = 0; i < T.length; ) {
      if (is(i, 'import') || is(i, 'package')) {
        i = skipTo(i, T.length, [';']) + 1
        continue
      }
      const { next, set } = modifiers(i)
      const cls = typeWord(next) ? collectType(next, set, null) : null
      if (cls) {
        if (rootScope.types.has(cls.name)) duplicates++
        rootScope.types.set(cls.name, cls.symbol)
        tops.push(cls)
        i = cls.close + 1
      } else i = next + 1
    }
    for (const cls of tops) linkHeader(cls, rootScope)
    for (const cls of tops) linkMembers(cls)
    for (const cls of tops) walkClass(cls)
    for (const s of symbols) s.refs.sort((a, b) => a - b)
    return { tokens: T, pair, symbols, bound, receivers, unknown, duplicates, classes }
  }

  const api = { analyze, textOf, INTERFACES }
  if (node) module.exports = api
  else root.javaSymbols = api
})(typeof window !== 'undefined' ? window : globalThis)
