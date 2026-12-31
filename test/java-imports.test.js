// Copyright (c) dendr000. MIT License.
const test = require('node:test')
const assert = require('node:assert')
const { createImporter, classNamesIn } = require('../src/ui/java-imports')
const { fixesAt } = require('../src/ui/java-quick-fix')
const { analyzeAll, analyzeJava, IMPORTABLE } = require('../src/ui/java-diagnostics')

function apply(source, edits) {
  return [...edits].sort((a, b) => b.start - a.start).reduce((s, e) => s.slice(0, e.start) + e.text + s.slice(e.end), source)
}
function add(source, names, eol) {
  const e = createImporter(source, eol)(names)
  return e ? apply(source, [{ start: e.offset, end: e.offset, text: e.text }]) : null
}
const fixes = (source, word, eol) => {
  const at = source.lastIndexOf(word)
  return fixesAt(source, at, at, eol || '\n', { analyzeAll, createImporter })
}

test('마지막 import 뒤에 넣는다', () => {
  assert.strictEqual(add('import java.util.Map;\nimport java.io.File;\n\nclass A {}', ['ArrayList']), 'import java.util.Map;\nimport java.io.File;\nimport java.util.ArrayList;\n\nclass A {}')
})

test('import 가 없으면 package 뒤, 그것도 없으면 맨 위에 빈 줄을 두고 넣는다', () => {
  assert.strictEqual(add('// 설명\npackage a.b;\n\nclass A {}', ['List']), '// 설명\npackage a.b;\n\nimport java.util.List;\n\nclass A {}')
  assert.strictEqual(add('class A {}', ['List']), 'import java.util.List;\n\nclass A {}')
  assert.strictEqual(add('\nclass A {}', ['List']), 'import java.util.List;\n\nclass A {}')
  assert.strictEqual(add('', ['List']), 'import java.util.List;\n')
})

test('여러 개는 이름순으로 한 번에, 파일의 줄바꿈으로 넣는다', () => {
  assert.strictEqual(add('import java.io.File;\r\nclass A {}', ['List', 'ArrayList', 'List', 'String'], '\r\n'), 'import java.io.File;\r\nimport java.util.ArrayList;\r\nimport java.util.List;\r\nclass A {}')
})

test('이미 있거나 필요 없으면 넣지 않는다', () => {
  assert.strictEqual(add('import java.util.*;\nclass A {}', ['List']), null)
  assert.strictEqual(add('import java.util.List;\nclass A {}', ['List']), null)
  assert.strictEqual(add('import java.awt.List;\nclass A {}', ['List']), null) // 같은 이름의 다른 클래스
  assert.strictEqual(add('class Stack {}\nclass A {}', ['Stack']), null) // 직접 만든 클래스
  assert.strictEqual(add('class A {}', ['String', 'Foo', 'constructor', 'toString']), null)
})

test('주석과 문자열 속 import 는 세지 않는다', () => {
  const src = '// import java.util.*;\nclass A { String s = "import java.util.*;"; }'
  assert.strictEqual(add(src, ['List']), 'import java.util.List;\n\n' + src)
  // import java.util.* 는 하위 패키지(stream)를 포함하지 않는다
  assert.match(add('import java.util.*;\nclass A {}', ['Collectors']), /\nimport java\.util\.stream\.Collectors;\n/)
})

test('표에 있는 모든 클래스는 넣고 나면 경고가 사라진다', () => {
  for (const name of IMPORTABLE) {
    const src = `class Main { ${name} x; }`
    assert.strictEqual(analyzeJava(src).length, 1, name)
    assert.deepStrictEqual(analyzeJava(add(src, [name])), [], name)
  }
})

test('스니펫에서 클래스 이름만 고른다', () => {
  assert.deepStrictEqual(classNamesIn('List<${1:Integer}> ${2:list} = new ArrayList<>();$0'), ['List', 'Integer', 'ArrayList'])
  assert.deepStrictEqual(classNamesIn('Map.Entry e; System.out.println(INF)'), ['Map', 'System', 'INF'])
})

test('빠른 수정: import 넣기와 모두 넣기', () => {
  const src = 'class A { List<String> a = new ArrayList<>(); }'
  const list = fixes(src, 'ArrayList')
  assert.deepStrictEqual(list.map((f) => f.title), ['ArrayList import 넣기', 'import 2개 모두 넣기'])
  assert.strictEqual(apply(src, list[1].edits), 'import java.util.ArrayList;\nimport java.util.List;\n\n' + src)
  assert.deepStrictEqual(fixes(src, 'class'), [])
})

test('빠른 수정: 이름 오타를 고치고 필요한 import 도 넣는다', () => {
  const src = 'class A { void f() { int total = 1; Stirng s = ""; ArayList x; int b = totl; } }'
  assert.match(apply(src, fixes(src, 'Stirng')[0].edits), /^class A .* String s/)
  assert.match(apply(src, fixes(src, 'totl')[0].edits), /int b = total;/)
  assert.match(apply(src, fixes(src, 'ArayList')[0].edits), /^import java\.util\.ArrayList;\n\nclass A .* ArrayList x;/)
})
