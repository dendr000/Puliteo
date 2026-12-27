// Copyright (c) dendr000. MIT License.
// 문제 폴더 스캔 시험. 임시 폴더에 가짜 문제만 만들어 쓰고, 끝나면 지운다.
const test = require('node:test')
const assert = require('node:assert')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { scanProblems, kindOf, languageOf } = require('../electron/core/scanner')
const { createSettingsStore } = require('../electron/core/settings')

function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'acadrunner-test-'))
}

function put(root, relPath, text = '') {
  const file = path.join(root, relPath)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, text)
}

test('단계와 문제를 번호 순서대로 찾는다', () => {
  const root = makeTempDir()
  try {
    put(root, 'Lv1_입문/02_나머지_구하기/Solution.java')
    put(root, 'Lv1_입문/01_세_수의_합/Solution.java')
    put(root, 'Lv0_기초연습/02_구구단/Main.java')
    put(root, 'Lv0_기초연습/01_A+B/Main.java')
    const result = scanProblems(root)
    assert.strictEqual(result.ok, true)
    assert.deepStrictEqual(result.levels.map((l) => l.level), [0, 1])
    assert.strictEqual(result.levels[0].label, '기초연습')
    assert.deepStrictEqual(result.levels[0].problems.map((p) => p.title), ['A+B', '구구단'])
    assert.deepStrictEqual(result.levels[1].problems.map((p) => p.number), [1, 2])
    assert.strictEqual(result.problemCount, 4)
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test('폴더 이름의 밑줄은 제목에서 공백이 된다', () => {
  const root = makeTempDir()
  try {
    put(root, 'Lv0_기초연습/18_소수_개수_(효율성)/Solution.java')
    const p = scanProblems(root).levels[0].problems[0]
    assert.strictEqual(p.title, '소수 개수 (효율성)')
    assert.strictEqual(p.id, 'Lv0_기초연습/18_소수_개수_(효율성)')
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test('규칙에 맞지 않는 폴더와 파일은 건너뛴다', () => {
  const root = makeTempDir()
  try {
    put(root, 'Lv0_기초연습/01_A+B/Main.java')
    put(root, 'original/Lv0_기초연습/01_A+B/Main.java')
    put(root, 'docs/readme.md')
    put(root, '.git/config')
    put(root, 'Lv0_기초연습/memo.txt')
    put(root, 'Lv0_기초연습/없는번호/Main.java')
    put(root, 'Lv0_기초연습/01_A+B/notes.md')
    const result = scanProblems(root)
    assert.strictEqual(result.levels.length, 1)
    assert.strictEqual(result.problemCount, 1)
    assert.deepStrictEqual(result.levels[0].problems[0].files.map((f) => f.name), ['Main.java'])
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test('문제 유형은 파일 이름으로, 언어는 확장자로 판별한다', () => {
  assert.strictEqual(kindOf('Main.java'), 'io')
  assert.strictEqual(kindOf('main.py'), 'io')
  assert.strictEqual(kindOf('Solution.java'), 'function')
  assert.strictEqual(kindOf('Helper.java'), 'unknown')
  assert.strictEqual(languageOf('A.java'), 'java')
  assert.strictEqual(languageOf('a.PY'), 'python')
  assert.strictEqual(languageOf('a.js'), 'javascript')
  assert.strictEqual(languageOf('a.txt'), null)
})

test('한 문제 폴더에 여러 언어 파일이 있으면 모두 담는다', () => {
  const root = makeTempDir()
  try {
    put(root, 'Lv0_기초연습/07_합/Solution.java')
    put(root, 'Lv0_기초연습/07_합/solution.py')
    const p = scanProblems(root).levels[0].problems[0]
    assert.deepStrictEqual(p.files.map((f) => f.language).sort(), ['java', 'python'])
    assert.strictEqual(p.kind, 'function')
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test('없는 폴더, 파일, 빈 값은 오류 코드로 알린다', () => {
  assert.deepStrictEqual(scanProblems(path.join(os.tmpdir(), 'acadrunner-없는폴더-xyz')).error, 'ROOT_NOT_FOUND')
  assert.strictEqual(scanProblems('').error, 'ROOT_NOT_FOUND')
  assert.strictEqual(scanProblems(undefined).error, 'ROOT_NOT_FOUND')
  const root = makeTempDir()
  try {
    put(root, 'a.txt', 'x')
    assert.strictEqual(scanProblems(path.join(root, 'a.txt')).error, 'ROOT_NOT_DIRECTORY')
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test('문제 75개 규모도 한 번에 찾는다 (수락 기준)', () => {
  const root = makeTempDir()
  try {
    const counts = [21, 12, 12, 10, 6, 5, 5, 4]
    counts.forEach((n, level) => {
      for (let i = 1; i <= n; i++) {
        const num = String(i).padStart(2, '0')
        put(root, `Lv${level}_단계${level}/${num}_문제${i}/Solution.java`)
      }
    })
    const started = Date.now()
    const result = scanProblems(root)
    assert.ok(result.problemCount >= 75) // 자바 75문제 + 이후 추가된 문제
    assert.ok(result.levels.length >= 8)
    assert.ok(Date.now() - started < 1000, '1초 안에 끝나야 한다')
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test('설정은 기본값을 주고, 저장하면 다시 읽을 수 있다', () => {
  const dir = makeTempDir()
  try {
    const store = createSettingsStore(dir)
    assert.ok(store.get().root.length > 0)
    store.set({ root: 'D:\\다른\\폴더' })
    assert.strictEqual(createSettingsStore(dir).get().root, 'D:\\다른\\폴더')
    store.set({ root: '' })
    assert.strictEqual(store.get().root, 'D:\\다른\\폴더', '빈 값으로는 바꾸지 않는다')
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('깨진 설정 파일은 기본값으로 대체한다', () => {
  const dir = makeTempDir()
  try {
    fs.writeFileSync(path.join(dir, 'settings.json'), '{깨진 json')
    const store = createSettingsStore(dir)
    assert.ok(store.get().root.length > 0)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

// 실제 문제 폴더가 있으면 읽기만 해서 구조를 확인한다. 없으면 건너뛴다.
test('실제 문제 폴더(읽기 전용): 문제 수 확인(8단계 이상)', { skip: !fs.existsSync('C:\\dev\\AcademicTest') }, () => {
  const result = scanProblems('C:\\dev\\AcademicTest')
  assert.strictEqual(result.ok, true)
  assert.ok(result.levels.length >= 8)
  assert.ok(result.problemCount >= 75) // 자바 75문제 + 이후 추가된 문제
})

test('과제 폴더는 Lv 단계 뒤에 한 묶음으로 읽고 이름에는 Lv 를 붙이지 않는다', () => {
  const root = makeTempDir()
  try {
    put(root, '과제/02_둘째_과제/Solution.java')
    put(root, '과제/01_첫째_과제/Solution.py')
    put(root, 'Lv7_코테심화/01_가짜_문제/Solution.java')
    put(root, 'Lv0_기초연습/01_A+B/Main.java')
    const result = scanProblems(root)
    assert.deepStrictEqual(result.levels.map((l) => l.name), ['Lv0 기초연습', 'Lv7 코테심화', '과제'])
    const last = result.levels[2]
    assert.strictEqual(last.assignment, true)
    assert.deepStrictEqual(last.problems.map((p) => p.id), ['과제/01_첫째_과제', '과제/02_둘째_과제'])
    assert.strictEqual(result.problemCount, 4)
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

// 읽을 수 없는 폴더 흉내: 이름이 name 으로 끝나는 폴더를 읽을 때만 권한 오류를 낸다.
function blockFolder(t, name) {
  const real = fs.readdirSync
  t.mock.method(fs, 'readdirSync', (dir, ...rest) => {
    if (String(dir).endsWith(name)) throw Object.assign(new Error('EPERM'), { code: 'EPERM' })
    return real(dir, ...rest)
  })
}

for (const [what, blocked, titles] of [
  ['문제', '02_나', ['가', '다']],
  ['단계', 'Lv1_모의', ['가', '나']],
]) {
  test(`읽을 수 없는 ${what} 폴더가 있어도 나머지 문제는 보여 주고 그 폴더를 알려 준다`, (t) => {
    const root = makeTempDir()
    try {
      put(root, 'Lv0_가짜/01_가/Main.js')
      put(root, 'Lv0_가짜/02_나/Main.js')
      put(root, 'Lv1_모의/01_다/Main.js')
      assert.deepStrictEqual(scanProblems(root).unreadable, [])
      blockFolder(t, blocked)
      const result = scanProblems(root)
      assert.strictEqual(result.ok, true)
      assert.deepStrictEqual(result.levels.flatMap((l) => l.problems.map((p) => p.title)), titles)
      assert.strictEqual(result.problemCount, 2)
      assert.deepStrictEqual(result.unreadable, [what === '문제' ? 'Lv0_가짜/02_나' : 'Lv1_모의'])
    } finally {
      t.mock.restoreAll()
      fs.rmSync(root, { recursive: true, force: true })
    }
  })
}

test('문제 폴더 전체를 읽을 수 없으면 오류로 알려 준다', (t) => {
  const root = makeTempDir()
  try {
    blockFolder(t, path.basename(root))
    assert.deepStrictEqual(scanProblems(root), { ok: false, error: 'ROOT_UNREADABLE', root })
  } finally {
    t.mock.restoreAll()
    fs.rmSync(root, { recursive: true, force: true })
  }
})
