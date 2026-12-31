// Copyright (c) dendr000. MIT License.
// 변수로 빼기에서 새 변수를 만들 문장을 찾는다(Java). 옮기면 뜻이 달라지는 자리(반복 조건, && 뒤쪽 등)는 이유를 돌려준다. 순수 함수.
(function (root) {
  const REASON = {
    field: '메서드 안의 식만 변수로 뺄 수 있습니다',
    loop: '반복할 때마다 다시 계산하는 자리라 변수로 빼면 뜻이 달라집니다',
    maybe: '&&, ||, ? : 의 뒤쪽은 계산하지 않을 때도 있어 변수로 빼면 뜻이 달라집니다',
    lambda: '중괄호 없는 람다 안은 뺄 수 없습니다. { } 로 감싼 뒤 다시 하세요',
    braces: '앞에 변수를 넣을 자리가 없습니다. 이 문장을 중괄호 { } 로 감싼 뒤 다시 하세요',
    label: 'case 에 쓴 값은 변수로 뺄 수 없습니다',
    first: 'this(...), super(...) 앞에는 변수를 만들 수 없습니다',
    assert: 'assert 의 식은 계산하지 않을 때도 있어 변수로 뺄 수 없습니다',
    resource: 'try ( ) 안의 식은 변수로 뺄 수 없습니다',
  }
  const refuse = (key) => ({ reason: REASON[key] })

  // a: java-symbols.js 의 분석, at: 식의 첫 조각.
  // 반환: { start(문장의 첫 조각), member(감싸는 메서드), inLambda } 또는 { reason }
  function statementAt(a, at) {
    const { tokens: T, pair } = a
    const is = (i, ...texts) => i < T.length && T[i].type !== 'text' && texts.includes(T[i].text)
    const encloses = (i) => i < at && at < pair[i]
    let inLambda = false

    function skipTo(i, end, ...stops) {
      while (i < end && !is(i, ...stops)) i = pair[i] > i ? pair[i] + 1 : i + 1
      return i
    }
    // i 에서 시작하는 문장의 다음 자리
    function after(i, end) {
      if (is(i, '{')) return pair[i] + 1
      if (T[i].type === 'word' && is(i + 1, ':') && !is(i, 'default')) return after(i + 2, end)
      if (is(i, 'if', 'while', 'for', 'synchronized', 'switch') && is(i + 1, '(')) {
        const next = after(pair[i + 1] + 1, end)
        return is(i, 'if') && is(next, 'else') ? after(next + 1, end) : next
      }
      if (is(i, 'do')) return skipTo(after(i + 1, end), end, ';') + 1
      if (is(i, 'try')) {
        let next = is(i + 1, '(') ? pair[i + 1] + 1 : i + 1
        next = pair[next] + 1
        while (is(next, 'catch', 'finally')) next = pair[is(next, 'catch') ? pair[next + 1] + 1 : next + 1] + 1
        return next
      }
      const cls = a.classes.find((c) => c.name && c.symbol.token > i && c.symbol.token < end && T.slice(i, c.symbol.token).every((t) => t.type === 'word'))
      return cls ? cls.close + 1 : skipTo(i, end, ';') + 1
    }

    function inBlock(brace) {
      for (let i = brace + 1; i < pair[brace]; ) {
        const next = after(i, pair[brace])
        if (at < next) return inside(i, next, i)
        i = next
      }
      return refuse('field')
    }
    function inSwitch(brace) {
      for (let i = brace + 1; i < pair[brace]; ) {
        if (is(i, 'case', 'default')) {
          const stop = skipTo(i, pair[brace], ':', '->')
          if (at < stop) return refuse('label')
          i = stop + 1
          if (is(stop, ':')) continue
          const next = after(i, pair[brace])
          if (at < next) return only(i, next)
          i = next
        } else {
          const next = after(i, pair[brace])
          if (at < next) return inside(i, next, i)
          i = next
        }
      }
      return refuse('label')
    }
    // 문장 하나만 올 수 있는 자리. 중괄호가 있어야 그 안에 변수를 만들 수 있다.
    function only(i, end) {
      const found = inside(i, end, i)
      return found.start === i ? refuse('braces') : found
    }

    // i~end 문장 안에 식이 있다. start: 변수를 넣을 자리(이름표가 있으면 그 앞)
    function inside(i, end, start) {
      if (is(i, '{')) return inBlock(i)
      if (T[i].type === 'word' && is(i + 1, ':')) return inside(i + 2, end, start)
      if (is(i, 'if', 'while', 'for', 'synchronized', 'switch') && is(i + 1, '(')) {
        if (encloses(i + 1)) {
          if (is(i, 'while') || (is(i, 'for') && at > skipTo(i + 2, pair[i + 1], ';'))) return refuse('loop')
          return simple(i + 1, end, start)
        }
        const body = pair[i + 1] + 1
        if (is(i, 'switch')) return inSwitch(body)
        const next = after(body, end)
        return at < next ? only(body, next) : only(next + 1, end)
      }
      if (is(i, 'do')) {
        const next = after(i + 1, end)
        return at < next ? only(i + 1, next) : refuse('loop')
      }
      if (is(i, 'try')) {
        for (let k = i + 1; k < end; k = pair[k] > k ? pair[k] + 1 : k + 1) if (encloses(k)) return is(k, '{') ? inBlock(k) : refuse('resource')
      }
      if (is(i, 'assert')) return refuse('assert')
      if (is(i, 'this', 'super') && encloses(i + 1)) return refuse('first')
      return simple(i, end, start)
    }
    // 식 안에 들어 있는 블록(람다, switch 식)이면 그 안에서 찾는다.
    function simple(i, end, start) {
      for (let k = i; k < at; k++) {
        if (pair[k] > k && !encloses(k)) k = pair[k]
        else if (is(k, '{') && encloses(k)) {
          if (is(k - 1, '->')) {
            inLambda = true
            return inBlock(k)
          }
          if (is(k - 1, ')') && is(pair[k - 1] - 1, 'switch')) return inSwitch(k)
        }
      }
      return { start }
    }

    const cls = a.classes.filter((c) => c.open < at && at < c.close).sort((x, y) => y.open - x.open)[0]
    const bodyOf = (m) => (m.kind === 'block' ? m.at : m.body)
    const member = cls && cls.members.find((m) => /^(method|constructor|block)$/.test(m.kind) && is(bodyOf(m), '{') && encloses(bodyOf(m)))
    if (!member) return refuse('field')
    const found = inBlock(bodyOf(member))
    return found.reason ? found : { start: found.start, member, inLambda }
  }

  // 문장의 시작과 식 사이에서 아직 끝나지 않은 것들: 식을 감싸는 괄호, 식의 결과를 넣을 = . 옮길 수 없는 자리면 이유를 돌려준다.
  // 반환: { pending: Set(조각 번호) } 또는 { reason }
  function pathTo({ tokens: T, pair }, start, at) {
    const pending = new Set()
    let isPast = false // 쉼표로 나뉜 앞쪽인가
    for (let i = at - 1; i >= start; i--) {
      if (T[i].type !== 'op') continue
      const text = T[i].text
      if (pair[i] < i) i = pair[i]
      else if (pair[i] > i) {
        pending.add(i)
        isPast = false
      } else if (text === ',') isPast = true
      else if (isPast) continue
      else if (text === '->') return refuse('lambda')
      else if (text === '&&' || text === '||' || text === '?') return refuse('maybe')
      else if (text === '=' || text === '>=' || text === '<=') pending.add(i)
    }
    return { pending }
  }

  const api = { statementAt, pathTo }
  if (typeof module !== 'undefined' && module.exports) module.exports = api
  else root.javaExtractPlace = api
})(typeof window !== 'undefined' ? window : globalThis)
