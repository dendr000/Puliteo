// Copyright (c) dendr000. MIT License.
// 코드 조각이 무엇을 읽고 무엇을 바꾸는지 모은다(Java, 같은 파일 안). 두 조각의 순서를 바꿔도 되는지 보는 데 쓴다. 순수 함수.
// 모르는 메서드는 무엇이든 바꿀 수 있다고 본다.
(function (root) {
  const node = typeof module !== 'undefined' && module.exports
  const { KEYWORDS } = node ? require('./java-scope') : root.javaScope
  const { isWritten } = node ? require('./java-usages') : root.javaUsages

  const words = (text) => new Set(text.split(' '))
  // 값이 바뀌지 않는 클래스. 이것의 메서드는 아무것도 읽거나 바꾸지 않는 것과 같다.
  const FIXED = words('String Math Integer Long Double Float Short Byte Character Boolean Objects BigInteger BigDecimal')
  const TEXT = words('StringBuilder StringBuffer')
  // 표준 메서드 가운데 읽기만 하는 것
  const READS = words('length size get getOrDefault isEmpty contains containsKey containsValue containsAll indexOf lastIndexOf charAt substring toString equals hashCode compareTo peek peekFirst peekLast element first last getFirst getLast firstKey lastKey firstEntry lastEntry floor ceiling higher lower floorKey ceilingKey higherKey lowerKey floorEntry ceilingEntry keySet values entrySet getKey getValue subList stream asList copyOf copyOfRange of deepToString deepEquals max min frequency binarySearch unmodifiableList emptyList isPresent orElse hasNext hasMoreTokens countTokens name ordinal valueOf getClass getMessage iterator capacity compare reversed thenComparing thenComparingInt nanoTime currentTimeMillis')
  const WRITES_ARRAY = words('read toArray getChars')
  const READS_TEXT = words('length charAt substring toString indexOf equals')
  const VALUE = words('variable parameter pattern field component constant')

  // a: java-symbols.js 의 분석
  function createEffects(a) {
    const { tokens: T, pair, bound, receivers } = a
    const text = (i) => (T[i] && T[i].type !== 'text' ? T[i].text : '')
    const isLocal = (s) => /^(variable|parameter|pattern)$/.test(s.kind)

    // from~to 조각이 읽고 바꾸는 것. 이름은 선언으로, 나머지는 'array'(배열의 칸) 'object'(목록 같은 표준 객체) 'text'(StringBuilder) 로 적는다.
    // pending: 아직 실행되지 않은 괄호와 = 의 번호. 그 메서드 부르기와 대입은 세지 않는다.
    function of(from, to, pending = new Set()) {
      const reads = new Set()
      const writes = new Set()
      const seen = new Set()
      const read = (...what) => what.forEach((w) => reads.add(w))
      const write = (...what) => what.forEach((w) => writes.add(w))

      function anything() {
        read('array', 'object', 'text')
        write('array', 'object', 'text')
        for (const s of a.symbols) if (s.kind === 'field') (s.refs.some((i) => isWritten(a, i)) ? write : read)(s)
      }

      // 이름이 같은 메서드를 모두 읽는다(물려받아 다시 만든 것일 수 있다).
      function callMethod(name) {
        if (seen.has(name)) return
        seen.add(name)
        for (const cls of a.classes) {
          for (const m of cls.members) {
            if (m.kind !== 'method' || T[m.at].text !== name) continue
            if (text(m.body) === '{') scan(m.body, m.end, true)
            else if (cls.kind === 'interface') anything() // 람다로 만들었을 수 있다
          }
        }
      }
      function create(cls) {
        if (seen.has(cls)) return
        seen.add(cls)
        for (const m of cls.members) {
          if (m.kind === 'constructor' || m.kind === 'block') scan(m.kind === 'block' ? m.at : m.body, m.kind === 'block' ? pair[m.at] : m.end, true, cls)
          if (m.kind === 'field') for (const d of m.names) scan(d.from, d.to, true)
        }
        for (const up of cls.supers) create(up.cls)
      }

      function callStandard(i) {
        const name = T[i].text
        const type = receivers.get(i)
        const isRead = READS.has(name)
        if (!type) return isRead ? read('array', 'object', ...(READS_TEXT.has(name) ? ['text'] : [])) : anything()
        if (type.isStatic && /^(Collectors|Comparator|Entry)$/.test(type.name)) return undefined
        if (/Stream$/.test(type.name) && !type.cls) return read('array', 'object') // 안에 쓴 람다는 따로 읽는다
        if (type.dims > 0 || (!type.cls && FIXED.has(type.name))) return read('array')
        if (type.cls) return isRead ? undefined : anything()
        if (TEXT.has(type.name)) {
          read('text')
          return isRead ? undefined : write('text')
        }
        if (type.name === 'Arrays' || type.name === 'Collections' || type.name === 'System') {
          read('array', 'object')
          return isRead ? undefined : write('array', 'object')
        }
        // 받은 람다를 부르는 것들(Function, Supplier, Runnable, Comparator 등)
        if (/^(Runnable|Callable|Comparator|Iterator)$|(Function|Supplier|Consumer|Predicate|Operator)$/.test(type.name) && !isRead) return anything()
        read('object')
        if (!isRead) write('object')
        if (WRITES_ARRAY.has(name)) write('array')
      }

      // 값을 넣는 자리의 = 번호. i 는 값이 들어갈 자리의 바로 다음 조각
      function assignAt(i) {
        for (let k = i; k < i + 4; k++) {
          if (text(k) === '=' || text(k) === '>=' || text(k) === '<=') return k
          if (!/^[-+*/%&|^<>]$/.test(text(k))) return -1
        }
        return -1
      }
      // i~next 의 값을 읽거나 바꾼다. what 은 그 이름이나 'array'
      function use(what, next, isChanged) {
        const equal = isChanged ? assignAt(next) : -1
        if (equal !== next || text(next) !== '=') read(what)
        if (isChanged && !pending.has(equal)) write(what)
      }

      // isInner: 부른 메서드의 안(그 안의 지역 변수는 밖과 상관없다), made: 새로 만드는 중인 클래스(그 객체의 필드는 아직 아무도 쓰지 않는다)
      function scan(start, end, isInner, made) {
        for (let i = start; i < end; i++) {
          const t = T[i]
          if (t.type === 'text') continue
          if (t.type === 'op') {
            if (t.text === '[' && i > 0 && (T[i - 1].type === 'word' || /^[)\]]$/.test(text(i - 1))) && pair[i] > i + 1 && !pending.has(i)) {
              const next = pair[i] + 1
              const isChanged = /^(=|\+\+|--)$/.test(text(next)) || (/^[-+*/%&|^<>]$/.test(text(next)) && assignAt(next) >= 0 && text(next + 1) !== '')
              use('array', next, isChanged)
            } else if ((t.text === '++' || t.text === '--') && T[i + 1] && T[i + 1].type === 'word') write('array') // ++a[i]
            continue
          }
          if (t.text === 'new') {
            let k = i + 1
            while (T[k] && !/^[([{]$/.test(text(k))) k++
            if (text(k) === '(' && !pending.has(k)) {
              const made = [...Array(k - i).keys()].map((n) => bound[i + n]).filter((s) => s && s.kind === 'type')[0]
              if (made && made.cls) create(made.cls)
              else read('object')
            }
            continue
          }
          if (KEYWORDS.has(t.text)) continue
          const symbol = bound[i]
          const isReference = text(i - 1) === '::'
          if (text(i + 1) === '(' || isReference) {
            if (pending.has(i + 1) || (symbol && (symbol.kind === 'type' || symbol.token === i))) continue
            if (symbol && symbol.kind === 'method') callMethod(symbol.name)
            else if (symbol) read(symbol)
            else if (text(i - 1) !== 'new') callStandard(i)
            continue
          }
          if (!symbol) {
            if (text(i - 1) === '.' && t.text !== 'length') read('object')
            continue
          }
          if (!VALUE.has(symbol.kind) || (isInner && isLocal(symbol))) continue
          if (symbol.token === i && text(i + 1) !== '=') continue
          if (made && symbol.owner === made && !symbol.set.has('static') && (text(i - 1) !== '.' || text(i - 2) === 'this')) continue
          use(symbol, i + 1, isWritten(a, i))
          if (symbol.type && TEXT.has(symbol.type.name) && text(i + 1) !== '.') read('text') // 글로 바꿔 쓴다
        }
      }

      scan(from, to, false)
      return { reads, writes }
    }

    // 먼저 실행되던 before 보다 moved 를 앞으로 옮기면 결과가 달라질 수 있는가
    function isOrdered(before, moved) {
      const hits = (x, y) => [...x].some((one) => y.has(one))
      return hits(before.writes, moved.reads) || hits(before.writes, moved.writes) || hits(before.reads, moved.writes)
    }

    return { of, isOrdered }
  }

  const api = { createEffects }
  if (node) module.exports = api
  else root.javaEffects = api
})(typeof window !== 'undefined' ? window : globalThis)
