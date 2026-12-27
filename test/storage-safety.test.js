// Copyright (c) dendr000. MIT License.
// 저장 파일이 깨졌거나 잠겨서 못 읽을 때 남은 자료를 덮어쓰지 않는지 네 저장소(케이스, 지문, SQL 묶음, 설정)로 확인한다.
const test = require('node:test')
const assert = require('node:assert')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { createCaseStore } = require('../electron/core/case-store')
const { createStatementStore } = require('../electron/core/statement-store')
const { createSqlPresetStore } = require('../electron/core/sql-preset-store')
const { createSettingsStore } = require('../electron/core/settings')

const A = 'Lv0_가짜/01_가'
const B = 'Lv0_가짜/02_나'

function withDir(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'puliteo-safety-'))
  try {
    return fn(dir)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

// 다른 프로그램이 파일을 잡고 있는 상황을 흉내 낸다: file 을 읽으면 EBUSY.
function whileLocked(file, fn) {
  const real = fs.readFileSync
  fs.readFileSync = (p, ...rest) => {
    if (p === file) throw Object.assign(new Error('EBUSY: resource busy or locked'), { code: 'EBUSY' })
    return real(p, ...rest)
  }
  try {
    return fn()
  } finally {
    fs.readFileSync = real
  }
}

// 저장소마다: 파일 이름, 만들기, 첫 자료 넣기, 두 번째 자료 넣기(결과 돌려줌), 첫 자료가 남았는지
const STORES = [
  {
    file: 'cases.json',
    make: createCaseStore,
    first: (s) => s.save(A, { input: '1', expected: '1' }),
    second: (s) => s.save(B, { input: '2', expected: '2' }),
    hasFirst: (s) => s.list(A).length === 1,
  },
  {
    file: 'statements.json',
    make: createStatementStore,
    first: (s) => s.setText(A, '지어낸 글 하나'),
    second: (s) => s.setText(B, '지어낸 글 둘'),
    hasFirst: (s) => s.get(A).text === '지어낸 글 하나',
  },
  {
    file: 'sql-presets.json',
    make: (dir) => createSqlPresetStore(dir, []),
    first: (s) => s.add('one', 'CREATE TABLE a(x INTEGER);'),
    second: (s) => s.add('two', 'CREATE TABLE b(x INTEGER);'),
    hasFirst: (s) => s.list().some((p) => p.id === 'one'),
  },
]

for (const S of STORES) {
  test(S.file + ': 잠겨서 못 읽으면 저장을 거절하고 원래 자료를 지킨다', () => {
    withDir((dir) => {
      const store = S.make(dir)
      assert.strictEqual(S.first(store).ok, true)
      const file = path.join(dir, S.file)
      const before = fs.readFileSync(file, 'utf8')
      const r = whileLocked(file, () => S.second(store))
      assert.strictEqual(r.ok, false)
      assert.strictEqual(r.error, 'READ_FAILED')
      assert.ok(r.message)
      assert.strictEqual(fs.readFileSync(file, 'utf8'), before)
      assert.strictEqual(S.second(store).ok, true, '풀리면 다시 저장된다')
      assert.ok(S.hasFirst(store))
    })
  })

  test(S.file + ': 깨지면 백업의 자료를 보여 주고, 저장해도 자료와 깨진 파일이 남는다', () => {
    withDir((dir) => {
      const store = S.make(dir)
      S.first(store)
      S.second(store) // 저장 직전 내용(첫 자료)이 백업된다
      const file = path.join(dir, S.file)
      fs.writeFileSync(file, '{"반쯤 쓰인')
      assert.ok(S.hasFirst(store), '백업에서 읽는다')
      assert.strictEqual(S.second(store).ok, true)
      assert.ok(S.hasFirst(S.make(dir)), '저장한 뒤에도 남아 있다')
      const kept = fs.readdirSync(dir).filter((n) => n.startsWith(S.file + '.broken-'))
      assert.strictEqual(kept.length, 1)
      assert.strictEqual(fs.readFileSync(path.join(dir, kept[0]), 'utf8'), '{"반쯤 쓰인')
    })
  })
}

test('settings.json: 잠겨 있으면 바꾸지 않고 오류를 내며, 원래 설정을 지킨다', () => {
  withDir((dir) => {
    const store = createSettingsStore(dir)
    store.set({ root: 'D:\\가짜', timeoutSec: 30 })
    assert.throws(() => whileLocked(store.file, () => store.set({ timeoutSec: 20 })), { code: 'READ_FAILED' })
    assert.strictEqual(store.get().root, 'D:\\가짜')
    assert.strictEqual(store.get().timeoutSec, 30)
  })
})

test('지문: 못 읽은 상태를 빈 지문과 구분해 알려 준다', () => {
  withDir((dir) => {
    const store = createStatementStore(dir)
    store.setText(A, '지어낸 글')
    const r = whileLocked(path.join(dir, 'statements.json'), () => store.get(A))
    assert.strictEqual(r.error, 'READ_FAILED')
    assert.strictEqual(store.get(A).error, undefined)
  })
})

test('지문 이미지: 목록을 저장하지 못하면 이미지 파일을 지우거나 남기지 않는다', () => {
  withDir((dir) => {
    const store = createStatementStore(dir)
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    const { image } = store.addImage(A, png)
    const count = () => fs.readdirSync(path.join(dir, 'statement-images')).length
    const real = fs.renameSync
    fs.renameSync = () => {
      throw Object.assign(new Error('EPERM'), { code: 'EPERM' })
    }
    try {
      assert.strictEqual(store.removeImage(A, image.id).error, 'WRITE_FAILED')
      assert.strictEqual(store.addImage(A, png).error, 'WRITE_FAILED')
    } finally {
      fs.renameSync = real
    }
    assert.strictEqual(count(), 1)
    assert.strictEqual(store.readImage(A, image.id).ok, true)
  })
})
