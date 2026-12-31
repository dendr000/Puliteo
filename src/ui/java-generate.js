// Copyright (c) dendr000. MIT License.
// 코드 만들기(Java): 커서가 든 클래스의 필드로 생성자, getter, setter, toString, equals·hashCode 를 만든다. 화면을 모르는 순수 함수.
(function (root) {
  const node = typeof module !== 'undefined' && module.exports
  const { analyze, textOf } = node ? require('./java-symbols') : root.javaSymbols
  const { createImporter } = node ? require('./java-imports') : root.javaImports

  const PRIMITIVE = new Set('byte short int long float double char boolean'.split(' '))
  const refuse = (reason) => ({ ok: false, reason })

  // 커서(offset)가 든 가장 안쪽 클래스를 읽는다.
  // 반환: { ok: true, a, cls, fields, startOf(번호), endOf(번호) } 또는 { ok: false, reason }
  function read(source, offset) {
    const a = analyze(source)
    if (!a.tokens) return refuse(`${a.errorLine + 1}번째 줄의 괄호나 따옴표 짝이 안 맞아 만들 수 없습니다`)
    const T = a.tokens
    const lineStarts = [0]
    for (let i = source.indexOf('\n'); i >= 0; i = source.indexOf('\n', i + 1)) lineStarts.push(i + 1)
    const startOf = (i) => lineStarts[T[i].line] + T[i].column
    const endOf = (i) => startOf(i) + T[i].text.length
    // 'static class A' 처럼 이름 앞의 말에 커서가 있어도 그 클래스로 본다.
    const headOf = (c) => {
      const [name, line] = [startOf(c.symbol.token), lineStarts[T[c.symbol.token].line]]
      return /[{};]/.test(source.slice(line, name)) ? name : line
    }
    const inside = a.classes.filter((c) => c.name && headOf(c) <= offset && offset <= endOf(c.close))
    const cls = inside.sort((x, y) => y.open - x.open)[0]
    if (!cls) return refuse('클래스 안에 커서를 두고 누르세요')
    if (cls.kind !== 'class' && cls.kind !== 'enum') return refuse(`${cls.kind === 'record' ? 'record' : 'interface'} 에는 만들 수 없습니다. 클래스 안에 커서를 두고 누르세요`)
    const fields = cls.members.filter((m) => m.kind === 'field').flatMap((m) => m.names.map((d) => fieldOf(T, cls, m, d))).filter((f) => f && !f.isStatic)
    return { ok: true, a, cls, fields, startOf, endOf }
  }

  function fieldOf(T, cls, m, d) {
    const name = T[d.at].text
    const symbol = cls.fields.get(name)
    if (!symbol || symbol.token !== d.at) return null
    const dims = m.read.dims + d.dims
    const type = textOf(T, m.read.path[0], m.read.next) + '[]'.repeat(d.dims)
    return { name, type, dims, isPrimitive: dims === 0 && PRIMITIVE.has(type), isStatic: symbol.set.has('static'), isFinal: symbol.set.has('final'), hasValue: d.to > d.from }
  }

  // ---- 이미 있는 것 ----
  // 이 클래스나 이 파일에 있는 부모 클래스에 같은 이름, 같은 인수 개수의 메서드가 있는가
  function hasMethod(cls, name, count, seen = new Set()) {
    if (seen.has(cls)) return false
    seen.add(cls)
    return (cls.methods.get(name) || []).some((m) => m.count === count) || cls.supers.some((s) => s.cls.kind === 'class' && hasMethod(s.cls, name, count, seen))
  }
  const hasOwn = (cls, name, count) => (cls.methods.get(name) || []).some((m) => m.count === count)
  const constructorsOf = (cls) => cls.members.filter((m) => m.kind === 'constructor')
  const typesOf = (a, m) => m.parameters.map((p) => typeBefore(a, m, p))
  // 매개변수 이름 앞의 타입 글: (final int a, List<String> b) 의 'int', 'List<String>'
  function typeBefore(a, m, p) {
    let from = p.nameAt - 1
    for (let depth = 0; from > m.paren; from--) {
      const text = a.tokens[from].text
      if (text === '>') depth++
      else if (text === '<') depth--
      else if (depth === 0 && (text === ',' || text === 'final')) break
    }
    const after = a.tokens[p.nameAt + 1].text === '[' ? '[]' : ''
    return textOf(a.tokens, from + 1, p.nameAt).replace(/\s*\.\s*\.\s*\.$/, '[]') + after
  }

  // 부모의 생성자에 넘겨야 하는 인수. 필요 없으면 [], 알 수 없으면 null
  function parentParameters(a, cls) {
    const parent = cls.supers.map((s) => s.cls).find((c) => c.kind === 'class')
    if (!parent) return []
    const list = constructorsOf(parent)
    if (list.length === 0 || list.some((m) => m.parameters.length === 0)) return []
    const m = list.find((x) => !x.set.has('private'))
    // 꺾쇠를 받는 부모나 throws 가 있는 생성자는 그대로 옮기면 컴파일되지 않을 수 있다.
    if (!m || parent.typeParameters.length > 0 || m.body !== a.pair[m.paren] + 1) return null
    const types = typesOf(a, m)
    return m.parameters.map((p, n) => ({ name: a.tokens[p.nameAt].text, type: types[n] }))
  }

  // ---- 만들 코드(줄 목록, 들여쓰기는 단계 수만큼 \t) ----
  const capital = (name) => name[0].toUpperCase() + name.slice(1)
  const bare = (f) => (f.type === 'boolean' && /^is[A-Z]/.test(f.name) ? f.name.slice(2) : f.name) // boolean isEnd -> isEnd(), setEnd()
  const getterName = (f) => (f.type === 'boolean' ? 'is' : 'get') + capital(bare(f))
  const setterName = (f) => 'set' + capital(bare(f))
  const getter = (f) => [`public ${f.type} ${getterName(f)}() {`, `\treturn ${f.name};`, '}']
  const setter = (f) => [`public void ${setterName(f)}(${f.type} ${f.name}) {`, `\tthis.${f.name} = ${f.name};`, '}']

  function missing(cls, fields, nameOf, count) {
    const used = new Set(['getClass'])
    return fields.filter((f) => {
      const name = nameOf(f)
      if (used.has(name) || hasMethod(cls, name, count)) return false
      used.add(name)
      return true
    })
  }

  // 표준 클래스 이름. 같은 이름의 내 클래스가 있으면 패키지까지 쓴다.
  function utility(a) {
    const mine = (name) => a.symbols.some((s) => s.kind === 'type' && s.name === name)
    return (name) => (mine(name) ? 'java.util.' + name : name)
  }

  function toStringOf(cls, fields, std) {
    const value = (f) => (f.dims === 0 ? f.name : `${std('Arrays')}.${f.dims > 1 ? 'deepToString' : 'toString'}(${f.name})`)
    const parts = fields.map((f, n) => `"${n === 0 ? cls.name + '{' : ', '}${f.name}=" + ${value(f)}`)
    return ['@Override', 'public String toString() {', `\treturn ${parts.join(' + ')} + "}";`, '}']
  }

  function equalsOf(cls, fields, std) {
    const type = cls.name + (cls.typeParameters.length > 0 ? '<' + cls.typeParameters.map(() => '?').join(', ') + '>' : '')
    const same = (f) => {
      const mine = f.name === 'o' || f.name === 'other' ? 'this.' + f.name : f.name // equals 안의 변수 이름과 겹친다
      const its = 'other.' + f.name
      if (f.dims > 0) return `${std('Arrays')}.${f.dims > 1 ? 'deepEquals' : 'equals'}(${mine}, ${its})`
      if (f.type === 'double') return `Double.compare(${mine}, ${its}) == 0`
      if (f.type === 'float') return `Float.compare(${mine}, ${its}) == 0`
      return f.isPrimitive ? `${mine} == ${its}` : `${std('Objects')}.equals(${mine}, ${its})`
    }
    return ['@Override', 'public boolean equals(Object o) {', '\tif (this == o) return true;', '\tif (o == null || getClass() != o.getClass()) return false;', `\t${type} other = (${type}) o;`, `\treturn ${fields.map(same).join(' && ')};`, '}']
  }

  function hashCodeOf(fields, std) {
    const value = (f) => (f.dims === 0 ? f.name : `${std('Arrays')}.${f.dims > 1 ? 'deepHashCode' : 'hashCode'}(${f.name})`)
    return ['@Override', 'public int hashCode() {', `\treturn ${std('Objects')}.hash(${fields.map(value).join(', ')});`, '}']
  }

  // 만들 수 있는 것들. [{ id, label, detail, blocks: [줄 목록, ...], isConstructor }]
  function itemsOf({ a, cls, fields }) {
    const items = []
    const std = utility(a)
    const add = (id, label, detail, blocks) => items.push({ id, label, detail, blocks, isConstructor: /onstructor$/.test(id) })
    const names = (list) => list.map((f) => f.name).join(', ')

    if (cls.kind === 'class') {
      const own = constructorsOf(cls).filter((m) => m.paren >= 0)
      const exists = (types) => own.some((m) => m.parameters.length === types.length && typesOf(a, m).every((t, n) => t === types[n]))
      const parent = parentParameters(a, cls)
      const settable = fields.filter((f) => !(f.isFinal && f.hasValue))
      if (parent) {
        const taken = new Set([...settable, ...parent].map((f) => f.name))
        const passed = parent.map((p) => {
          let name = p.name
          while (name !== p.name ? taken.has(name) : settable.some((f) => f.name === name)) name = 'super' + capital(name)
          return { name, type: p.type }
        })
        const parameters = [...passed, ...settable]
        const list = parameters.map((f) => `${f.type} ${f.name}`).join(', ')
        if (parameters.length > 0 && !exists(parameters.map((f) => f.type))) {
          add('constructor', '생성자', `${cls.name}(${list})`, [[`public ${cls.name}(${list}) {`, ...(passed.length > 0 ? [`\tsuper(${names(passed)});`] : []), ...settable.map((f) => `\tthis.${f.name} = ${f.name};`), '}']])
        }
        if (parent.length === 0 && !exists([]) && !settable.some((f) => f.isFinal)) add('emptyConstructor', '기본 생성자', `${cls.name}()`, [[`public ${cls.name}() {`, '}']])
      }
    }
    if (fields.length === 0) return items

    const gets = missing(cls, fields, getterName, 0)
    const sets = cls.kind === 'enum' ? [] : missing(cls, fields.filter((f) => !f.isFinal), setterName, 1)
    if (gets.length > 0 && sets.length > 0) add('accessors', 'getter 와 setter', names(fields.filter((f) => gets.includes(f) || sets.includes(f))), fields.flatMap((f) => [...(gets.includes(f) ? [getter(f)] : []), ...(sets.includes(f) ? [setter(f)] : [])]))
    if (gets.length > 0) add('getter', 'getter', names(gets), gets.map(getter))
    if (sets.length > 0) add('setter', 'setter', names(sets), sets.map(setter))
    if (!hasOwn(cls, 'toString', 0)) add('toString', 'toString', '필드 값을 글로 보여 주기', [toStringOf(cls, fields, std)])
    if (cls.kind === 'class') {
      const blocks = [...(hasOwn(cls, 'equals', 1) ? [] : [equalsOf(cls, fields, std)]), ...(hasOwn(cls, 'hashCode', 0) ? [] : [hashCodeOf(fields, std)])]
      const label = blocks.length === 2 ? 'equals 와 hashCode' : hasOwn(cls, 'equals', 1) ? 'hashCode' : 'equals'
      if (blocks.length > 0) add('equals', label, '필드 값이 같으면 같은 것으로 보기', blocks)
    }
    return items
  }

  // 만들 수 있는 것의 목록. 반환: { ok: true, className, items: [{ id, label, detail }] } 또는 { ok: false, reason }
  function choicesAt(source, offset) {
    const r = read(source, offset)
    if (!r.ok) return r
    return { ok: true, className: r.cls.name, items: itemsOf(r).map(({ id, label, detail }) => ({ id, label, detail })) }
  }

  // ---- 넣을 자리 ----
  // 만든 코드를 넣는 편집. 앞뒤 빈 줄을 한 줄로 맞춘다. 반환: { from, to, text, lead(코드 앞에 붙은 글자 수) }
  function insertion(source, { a, cls, startOf, endOf }, item, tabSize, eol) {
    const T = a.tokens
    const lineIndent = (i) => /^[ \t]*/.exec(source.slice(source.lastIndexOf('\n', startOf(i) - 1) + 1))[0]
    const outer = lineIndent(cls.open)
    const isSplit = T[cls.open + 1].line > T[cls.open].line && cls.open + 1 < cls.close
    const step = /\t/.test(isSplit ? lineIndent(cls.open + 1) : outer) ? '\t' : ' '.repeat(tabSize)
    const inner = isSplit ? lineIndent(cls.open + 1) : outer + step
    const code = item.blocks.map((lines) => lines.map((l) => inner + l.replace(/^\t+/, (tabs) => step.repeat(tabs.length))).join(eol)).join(eol + eol)

    let from = 0
    if (item.isConstructor) {
      const last = [...cls.members].reverse().find((m) => m.kind === 'constructor') || [...cls.members].reverse().find((m) => m.kind === 'field')
      let i = cls.open
      if (last && last.kind === 'constructor') i = last.end
      else if (last) for (i = last.names[last.names.length - 1].at; T[i].text !== ';'; i++) if (a.pair[i] > i) i = a.pair[i]
      from = endOf(i)
      from += /^(?:[ \t]*(?:\/\/[^\r\n]*|\/\*[^\r\n]*?\*\/(?=[ \t]*(?:\r?\n|$))))?/.exec(source.slice(from))[0].length // 줄 끝 주석은 그 줄에 남긴다
    } else from = source.slice(0, startOf(cls.close)).trimEnd().length

    const gap = /^\s*/.exec(source.slice(from))[0]
    const to = from + gap.length
    const isLast = to === startOf(cls.close)
    const lead = eol + (from === endOf(cls.open) ? '' : eol)
    const tail = isLast ? eol + outer : eol + eol + (gap.includes('\n') ? gap.slice(gap.lastIndexOf('\n') + 1) : inner)
    return { from, to, text: lead + code + tail, lead: lead.length + inner.length }
  }

  // id 를 만든다. 반환: { ok: true, label, edits: [{ from, to, text }], cursor(고친 뒤 코드에서 새 코드가 시작하는 자리) } 또는 { ok: false, reason }
  function generateAt(source, offset, id, tabSize) {
    const r = read(source, offset)
    if (!r.ok) return r
    const item = itemsOf(r).find((i) => i.id === id)
    if (!item) return refuse('만들 수 없습니다')
    const eol = source.includes('\r\n') ? '\r\n' : '\n'
    const { lead, ...edit } = insertion(source, r, item, tabSize, eol)
    const used = ['Arrays', 'Objects'].filter((name) => new RegExp(`(?<![\\w.])${name}\\.`).test(edit.text))
    const added = createImporter(source, eol)(used)
    const edits = added ? [{ from: added.offset, to: added.offset, text: added.text }, edit] : [edit]
    return { ok: true, label: item.label, edits, cursor: edit.from + lead + (added ? added.text.length : 0) }
  }

  const api = { choicesAt, generateAt }
  if (node) module.exports = api
  else root.javaGenerate = api
})(typeof window !== 'undefined' ? window : globalThis)
