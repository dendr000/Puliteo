// Copyright (c) dendr000. MIT License.
// 단축 입력이 뜨면 안 되는 자리(점 뒤 등)를 실제 등록 코드로 확인한다. Monaco 는 필요한 만큼만 흉내 낸다.
const test = require('node:test')
const assert = require('node:assert')
const snippetData = require('../src/ui/snippet-data')

const providers = {}
global.window = { snippetData, javaImports: { classNamesIn: () => [] } }
require('../src/ui/snippets')
window.registerSnippets(
  {
    languages: {
      CompletionItemInsertTextRule: { InsertAsSnippet: 4 },
      CompletionItemKind: { Snippet: 27 },
      registerCompletionItemProvider: (language, provider) => (providers[language] = provider),
    },
  },
  () => () => [],
)

// line 의 끝에 커서가 있을 때 뜨는 단축 입력 이름들
function labelsAt(language, line) {
  const word = /[A-Za-z0-9_]*$/.exec(line)[0]
  const model = {
    getWordUntilPosition: () => ({ word, startColumn: line.length - word.length + 1, endColumn: line.length + 1 }),
    getValueInRange: (r) => line.slice(r.startColumn - 1, r.endColumn - 1),
  }
  return providers[language].provideCompletionItems(model, { lineNumber: 1, column: line.length + 1 }).suggestions.map((s) => s.label)
}

const LANGS = ['java', 'python', 'javascript', 'c', 'cpp', 'sql']

test('점 뒤에는 어느 언어에서도 단축 입력이 뜨지 않는다', () => {
  for (const language of LANGS) for (const line of ['sum.', 'sum.so', '"a".so', 'add(1, 2).i', '  .f', 'sum. so', '1.']) assert.deepStrictEqual(labelsAt(language, line), [], language + ' ' + line)
})

test('C·C++ 의 -> 뒤와 Java 의 :: 뒤에도 뜨지 않는다', () => {
  assert.deepStrictEqual(labelsAt('c', 'node->i'), [])
  assert.deepStrictEqual(labelsAt('cpp', 'node->i'), [])
  assert.deepStrictEqual(labelsAt('java', 'Main::so'), [])
})

test('그 밖의 자리에서는 그대로 모두 뜬다', () => {
  for (const language of LANGS) for (const line of ['', 'f', '    f', 'x = f', '(f', '{ f', 'a.b(); f']) assert.strictEqual(labelsAt(language, line).length, snippetData.SNIPPETS[language].length, language + ' ' + line)
  assert.ok(labelsAt('java', 'list.forEach(x -> so').includes('sout'))
  assert.ok(labelsAt('java', 'case 1 -> so').includes('sout'))
  assert.ok(labelsAt('cpp', 'std::so').includes('sort'))
})
