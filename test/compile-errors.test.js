// Copyright (c) dendr000. MIT License.
// 오류 글자에서 풀이의 줄·칸을 읽는다. 앞쪽은 고정된 글자, 뒤쪽은 이 PC 의 실제 컴파일러 출력으로 확인한다(도구가 없으면 건너뜀).
const test = require('node:test')
const assert = require('node:assert')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { findLocations, parseCompileErrors, errorsOfResult, shiftErrors } = require('../src/ui/compile-errors')
const { splitWithLines, splitStatements } = require('../electron/core/runners/sql-script.cjs')
const { createRunService } = require('../electron/core/run-service')
const { runners } = require('../electron/core/runners')
const tools = require('../electron/core/tool-locator')

const marked = (code, e) => code.split(/\r?\n/)[e.line - 1].slice(e.column - 1, e.endColumn - 1)

test('빈 글자나 위치가 없는 글자에서는 아무것도 찾지 않는다', () => {
  const context = { language: 'java', fileName: 'Main.java', code: '' }
  for (const text of ['', null, 'error: no source files']) assert.deepStrictEqual(parseCompileErrors(text, context), [])
})

test('풀이에 없는 줄과 이름이 비슷한 다른 파일은 찾지 않는다', () => {
  const context = { language: 'java', fileName: 'Main.java', code: 'a\nb' }
  assert.deepStrictEqual(findLocations('at x(Main.java:3)\nat y(MyMain.java:1)\nat z(Main.java:0)', context), [])
  const [only] = findLocations('\tat Main.f(Main.java:2)', context)
  assert.strictEqual(only.line, 2)
})

test('Python 실행 오류의 위치를 모두 찾고 앱이 덧붙인 줄은 뺀다', () => {
  const code = 'def f():\n    return [][1]\nf()'
  const text = 'Traceback (most recent call last):\n  File "Main.py", line 9, in <module>\n    solution()\n  File "Main.py", line 2, in f\n    return [][1]\n           ~~^^^\nIndexError: list index out of range\n'
  const found = findLocations(text, { language: 'python', fileName: 'Main.py', code })
  assert.deepStrictEqual(found.map((f) => [f.line, f.column]), [[2, 12]])
  assert.strictEqual(text.slice(found[0].start, found[0].end), 'File "Main.py", line 2')
})

test('gcc 의 note 는 오류로 세지 않는다', () => {
  const text = "Main.c:1:1: error: 'c' undeclared\nMain.c:1:1: note: each undeclared identifier\nMain.c:1:1: warning: unused variable 'b'"
  const list = parseCompileErrors(text, { language: 'c', fileName: 'Main.c', code: 'c' })
  assert.deepStrictEqual(list.map((e) => e.severity), ['error', 'warning'])
})

test('바로 실행하는 언어는 실행 결과에서 문법 오류만 밑줄로 고른다', () => {
  const context = { language: 'python', fileName: 'Main.py', code: 'a = (1\n[][1]' }
  const syntax = '  File "C:\\t\\Main.py", line 1\n    a = (1\n        ^\nSyntaxError: \'(\' was never closed\n'
  const runtime = 'Traceback (most recent call last):\n  File "Main.py", line 2, in <module>\nIndexError: list index out of range\n'
  assert.deepStrictEqual(errorsOfResult({ phase: 'run', compileOutput: '', stderr: syntax }, context).map((e) => [e.line, e.column]), [[1, 5]])
  assert.deepStrictEqual(errorsOfResult({ phase: 'run', compileOutput: '', stderr: runtime }, context), [])
  assert.strictEqual(errorsOfResult({ phase: 'cases', compileOutput: '', caseResults: [{ id: 'a' }, { id: 'b', stderr: syntax }] }, context).length, 1)
  assert.deepStrictEqual(errorsOfResult({ phase: 'cases', compileOutput: '', caseResults: [] }, context), [])
})

test('고친 줄의 밑줄은 지우고 아래쪽 밑줄은 줄 수만큼 옮긴다', () => {
  const at = (line, endLine = line) => ({ line, endLine })
  const change = (from, to, text) => ({ range: { startLineNumber: from, endLineNumber: to }, text })
  assert.deepStrictEqual(shiftErrors([at(1), at(3), at(5)], [change(3, 3, 'x')]), [at(1), at(5)])
  assert.deepStrictEqual(shiftErrors([at(1), at(5)], [change(3, 3, '\r\n\r\n')]), [at(1), at(7)])
  assert.deepStrictEqual(shiftErrors([at(1), at(5, 6)], [change(2, 4, '')]), [at(1), at(3, 4)])
  assert.deepStrictEqual(shiftErrors([at(4)], [change(1, 1, '\n'), change(6, 6, '\n')]), [at(5)])
  assert.deepStrictEqual(shiftErrors([at(2, 4)], [change(3, 3, 'x')]), [])
})

test('SQL 문장의 첫 줄과 끝 줄은 공백과 주석을 빼고 센다', () => {
  const sql = "-- 설명\r\nSELECT 1;\r\n\r\n/* 둘\r\n째 */ SELECT 'a;\r\nb'\r\nFROM t  \r\n;\r\n"
  assert.deepStrictEqual(splitWithLines(sql).map((s) => [s.line, s.endLine]), [[2, 2], [5, 7]])
  assert.strictEqual(splitStatements(sql).length, 2)
  assert.deepStrictEqual(splitWithLines(" ;;\n'안 닫힘"), [{ text: "'안 닫힘", line: 2, endLine: 2 }])
})

// 실제 컴파일러: [이름, 언어 도구, 파일, 코드, 기대 [줄, 밑줄 글자, 심각도, 메시지]]
const REAL = [
  ['Java 세미콜론(탭·한글 줄)', tools.java, 'Main.java', 'class Main {\n\tvoid f() {\n\t\tString s = "한글"; int b = 1\n\t}\n}\n', [[3, '1', 'error', /세미콜론[^]*';' expected/]]],
  ['Java 없는 이름·return·초기화를 한 번에', tools.java, 'Main.java', 'class Main {\n  int f() { }\n  void g() { String s = "가"; s.lenght(); int n; n++; }\n}\n', [[3, '.lenght', 'error', /method lenght\(\)/], [2, '}', 'error', /return/], [3, 'n', 'error', /initialized/]]],
  ['Java 공개 클래스 이름이 파일 이름과 다름', tools.java, 'Main.java', 'public class Other {\r\n  int a = "x";\r\n}\r\n', [[2, '"', 'error', /타입이 맞지/]]],
  ['Python 괄호', tools.python, 'Main.py', 'a = 1\nif a:\n    나 = "한글"; b = (1\n', [[3, '(', 'error', /괄호/]]],
  ['Python 들여쓰기', tools.python, 'Main.py', 'def f():\nreturn 1\n', [[2, 'return 1', 'error', /들여써야/]]],
  ['JavaScript', tools.node, 'Main.js', 'const a = 1\n\tconst 가 = "한글"; let b = ;\n', [[2, ';', 'error', /Unexpected token/]]],
  ['C(탭·한글 줄)', tools.c, 'Main.c', '#include <stdio.h>\nint main(void) {\n\tprintf("한글"); int a = b;\n    printf("가나"); return c;\n}\n', [[3, 'b', 'error', /선언하지/], [4, 'c', 'error', /선언하지/], [3, 'a', 'warning', /쓰지 않은/]]],
  ['C++', tools.cpp, 'Main.cpp', 'int main() { foo(); }\n', [[1, 'foo', 'error', /선언하지/]]],
  ['SQL(두 번째 문장 전체)', tools.node, 'Main.sql', "-- @data: none\nSELECT 1;\n  SELECT 1\n  FORM t;\n", [[3, null, 'error', /SQL 문법/]]],
]

for (const [name, tool, fileName, code, expected] of REAL) {
  test('실제 컴파일러: ' + name, { skip: tool() ? false : '도구가 없어 건너뜀' }, async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ar-err-root-'))
    const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'ar-err-tmp-'))
    try {
      const dir = path.join(root, 'Lv0_가짜', '01_가짜')
      fs.mkdirSync(dir, { recursive: true })
      fs.writeFileSync(path.join(dir, fileName), code)
      const r = await createRunService({ runners, tools, tmpBase }).start({ root, problemId: 'Lv0_가짜/01_가짜', fileName, mode: 'compile', input: '' }).done
      const language = { java: 'java', py: 'python', js: 'javascript', c: 'c', cpp: 'cpp', sql: 'sql' }[fileName.split('.')[1]]
      const list = parseCompileErrors(r.compileOutput, { language, fileName: r.sourceName, code })
      const show = r.compileOutput + JSON.stringify(list, null, 1)
      for (const [line, text, severity, message] of expected) {
        const hit = list.find((e) => e.line === line && e.severity === severity && message.test(e.message))
        assert.ok(hit, `${line}줄 ${message}\n${show}`)
        if (text !== null) assert.strictEqual(marked(code, hit), text, show)
        else assert.deepStrictEqual([hit.endLine, hit.column, hit.endColumn], [4, 3, 10], show)
      }
      assert.strictEqual(list.filter((e) => e.severity === 'error').length, expected.filter((e) => e[2] === 'error').length, show)
    } finally {
      fs.rmSync(root, { recursive: true, force: true })
      fs.rmSync(tmpBase, { recursive: true, force: true })
    }
  })
}
