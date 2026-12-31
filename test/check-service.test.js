// Copyright (c) dendr000. MIT License.
// 자동 컴파일 점검: 저장하지 않은 코드를 컴파일만 하고 실행하지 않는지 실제 도구로 확인한다(없으면 건너뜀).
const test = require('node:test')
const assert = require('node:assert')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { createCheckService } = require('../electron/core/check-service')
const { createRunService, removeStaleTemp } = require('../electron/core/run-service')
const { runners } = require('../electron/core/runners')
const tools = require('../electron/core/tool-locator')

const ID = 'Lv0_가짜/01_가짜'

function setup(t) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'ar-check-'))
  const root = path.join(base, 'root')
  const tmpBase = path.join(base, 'tmp')
  fs.mkdirSync(path.join(root, ...ID.split('/')), { recursive: true })
  fs.mkdirSync(tmpBase)
  t.after(() => fs.rmSync(base, { recursive: true, force: true }))
  const state = { running: false }
  const service = createCheckService({ runService: createRunService({ runners, tools, tmpBase }), isRunning: () => state.running })
  const check = (fileName, source, extra) => service.check({ root, problemId: ID, fileName, source, ...extra })
  return { base, tmpBase, state, service, check, mark: path.join(base, 'ran.txt') }
}

const quoted = (p) => JSON.stringify(p)
const WRITERS = [
  ['Java', tools.java, 'Main.java', (p) => `class Main { static { try { new java.io.FileWriter(${quoted(p)}).close(); } catch (Exception e) {} } public static void main(String[] a) {} }`],
  ['Python', tools.python, 'Main.py', (p) => `open(${quoted(p)}, "w").close()`],
  ['JavaScript', tools.node, 'Main.js', (p) => `require('fs').writeFileSync(${quoted(p)}, '')`],
  ['C', tools.c, 'Main.c', (p) => `#include <stdio.h>\nint main(void) { fopen(${quoted(p)}, "w"); return 0; }`],
  ['SQL', tools.node, 'Main.sql', (p) => `ATTACH DATABASE '${p}' AS x; CREATE TABLE x.t(a);`],
]
for (const [name, tool, fileName, code] of WRITERS) {
  test('실행하지 않는다: ' + name, { skip: tool() ? false : '도구가 없어 건너뜀' }, async (t) => {
    const f = setup(t)
    // mode 를 run 으로 보내도 컴파일만 한다. 저장한 파일이 없어도 보낸 코드로 점검한다.
    const r = await f.check(fileName, code(f.mark), { mode: 'run', cases: [{ id: 'a', input: '', expected: '' }] })
    assert.strictEqual(r.phase, 'compile', JSON.stringify(r))
    assert.strictEqual(fs.existsSync(f.mark), false)
    assert.deepStrictEqual(fs.readdirSync(f.tmpBase), [])
  })
}

test('실행 중이면 BUSY, 이상한 값과 폴더 밖 이름은 거절한다', async (t) => {
  const f = setup(t)
  assert.strictEqual((await f.check('Main.js', undefined)).error, 'BAD_ARGUMENT')
  assert.strictEqual((await f.check('..\\Main.js', 'x')).error, 'BAD_FILE_NAME')
  assert.strictEqual((await f.check('Main.js', 'x'.repeat(1024 * 1024 + 1))).error, 'FILE_TOO_LARGE')
  f.state.running = true
  assert.strictEqual((await f.check('Main.js', 'x')).error, 'BUSY')
})

test('새 점검이 오면 앞 점검을 멈추고 임시 폴더를 남기지 않는다', async (t) => {
  const f = setup(t)
  const first = f.check('Main.js', 'const a = ;')
  const second = f.check('Main.js', 'const a = 1;')
  assert.strictEqual((await first).stopped, true)
  assert.strictEqual((await second).ok, true)
  const third = f.check('Main.js', 'const a = 1;')
  f.service.stop()
  assert.strictEqual((await third).stopped, true)
  assert.deepStrictEqual(fs.readdirSync(f.tmpBase), [])
})

test('앱이 꺼져 남은 임시 폴더는 하루가 지난 것만 치운다', (t) => {
  const { tmpBase } = setup(t)
  const day = 24 * 60 * 60 * 1000
  const now = Date.now()
  const make = (name, age) => {
    const dir = path.join(tmpBase, name)
    fs.mkdirSync(dir)
    fs.writeFileSync(path.join(dir, 'Main.js'), '')
    fs.utimesSync(dir, new Date(now - age), new Date(now - age))
  }
  make('ar-run-Ab12Cd', day + 60000)
  make('ar-run-New123', day - 60000)
  make('ar-run-my-notes', day * 9)
  make('other', day * 9)
  removeStaleTemp(tmpBase, now)
  assert.deepStrictEqual(fs.readdirSync(tmpBase).sort(), ['ar-run-New123', 'ar-run-my-notes', 'other'])
  removeStaleTemp(path.join(tmpBase, '없음'), now)
})

test('SQL 은 입력 탭에서 만든 표의 열을 알아본다', async (t) => {
  const f = setup(t)
  const sql = 'SELECT nick FROM student;'
  assert.strictEqual((await f.check('Main.sql', sql)).ok, false) // 기본 데이터의 student 에는 nick 이 없다
  const r = await f.check('Main.sql', sql, { input: 'CREATE TABLE student(nick TEXT);' })
  assert.strictEqual(r.ok, true, r.compileOutput)
})
