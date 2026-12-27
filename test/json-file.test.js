// Copyright (c) dendr000. MIT License.
const test = require('node:test')
const assert = require('node:assert')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { createJsonFile, KEEP_DAILY } = require('../electron/core/json-file')
const { createSettingsStore } = require('../electron/core/settings')
const { createMobileControl } = require('../electron/core/mobile-control')

function withDir(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'puliteo-json-'))
  try {
    return fn(dir)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}
const backups = (dir) => fs.readdirSync(path.join(dir, 'backups')).sort()

test('파일이 없으면 처음 쓰는 상태로 보고 알림 없이 저장한다', () => {
  withDir((dir) => {
    const f = createJsonFile(dir, 'a.json', '시험')
    const loaded = f.load()
    assert.deepStrictEqual(loaded, { state: 'missing', data: {} })
    assert.strictEqual(f.notice(), null)
    assert.deepStrictEqual(f.save(loaded, { x: 1 }), { ok: true })
    assert.deepStrictEqual(f.load().data, { x: 1 })
    assert.strictEqual(fs.existsSync(f.file + '.tmp'), false)
  })
})

test('깨졌고 백업도 없으면 알리고, 저장할 때 깨진 파일을 남긴다', () => {
  for (const bad of ['', '{', '[1]', 'null', '3']) {
    withDir((dir) => {
      const f = createJsonFile(dir, 'a.json', '시험')
      fs.writeFileSync(f.file, bad)
      const loaded = f.load()
      assert.strictEqual(loaded.state, 'broken')
      assert.match(f.notice(), /백업이 없습니다/)
      assert.strictEqual(f.save(loaded, { x: 1 }).ok, true)
      const kept = fs.readdirSync(dir).find((n) => n.startsWith('a.json.broken-'))
      assert.strictEqual(fs.readFileSync(path.join(dir, kept), 'utf8'), bad)
      assert.strictEqual(f.notice(), null)
    })
  }
})

test('깨진 파일을 따로 남기지 못하면 덮어쓰지 않는다', () => {
  withDir((dir) => {
    const f = createJsonFile(dir, 'a.json', '시험')
    fs.writeFileSync(f.file, '{')
    const real = fs.copyFileSync
    fs.copyFileSync = () => {
      throw Object.assign(new Error('ENOSPC'), { code: 'ENOSPC' })
    }
    try {
      assert.strictEqual(f.save(f.load(), { x: 1 }).error, 'WRITE_FAILED')
    } finally {
      fs.copyFileSync = real
    }
    assert.strictEqual(fs.readFileSync(f.file, 'utf8'), '{')
  })
})

test('직전 백업까지 깨졌으면 가장 최근 날짜의 올바른 백업을 쓴다', () => {
  withDir((dir) => {
    const f = createJsonFile(dir, 'a.json', '시험')
    fs.mkdirSync(path.join(dir, 'backups'))
    fs.writeFileSync(path.join(dir, 'backups', 'a.prev.json'), '{')
    fs.writeFileSync(path.join(dir, 'backups', 'a.2026-01-01.json'), '{"x":1}')
    fs.writeFileSync(path.join(dir, 'backups', 'a.2026-01-02.json'), '{"x":2}')
    fs.writeFileSync(path.join(dir, 'backups', 'a.2026-01-03.json'), '')
    fs.writeFileSync(f.file, '{')
    assert.deepStrictEqual(f.load(), { state: 'restored', data: { x: 2 } })
    assert.match(f.notice(), /백업의 내용/)
  })
})

test('날짜 백업은 그날 처음 내용을 지키고 최근 것만 남긴다', () => {
  withDir((dir) => {
    let day = 1
    const f = createJsonFile(dir, 'a.json', '시험', { now: () => new Date(2026, 0, day) })
    f.save(f.load(), { n: 0 })
    f.startupBackup()
    f.save(f.load(), { n: 1 })
    f.save(f.load(), { n: 2 })
    const read = (n) => JSON.parse(fs.readFileSync(path.join(dir, 'backups', n), 'utf8'))
    assert.deepStrictEqual(read('a.2026-01-01.json'), { n: 0 })
    assert.deepStrictEqual(read('a.prev.json'), { n: 1 })
    for (day = 2; day <= KEEP_DAILY + 5; day++) f.startupBackup()
    const daily = backups(dir).filter((n) => n !== 'a.prev.json')
    assert.strictEqual(daily.length, KEEP_DAILY)
    assert.strictEqual(daily[0], 'a.2026-01-06.json')
  })
})

test('백업을 못 만들어도 저장은 되고, 그 사실을 알린다', () => {
  withDir((dir) => {
    const f = createJsonFile(dir, 'a.json', '시험')
    f.save(f.load(), { x: 1 })
    fs.writeFileSync(path.join(dir, 'backups'), '폴더 자리를 막은 파일')
    assert.strictEqual(f.save(f.load(), { x: 2 }).ok, true)
    assert.deepStrictEqual(f.load().data, { x: 2 })
    assert.match(f.notice(), /백업을 만들지 못했습니다/)
  })
})

test('메모장이 붙인 BOM 이 있어도 깨진 것으로 보지 않는다', () => {
  withDir((dir) => {
    const f = createJsonFile(dir, 'a.json', '시험')
    fs.writeFileSync(f.file, '\uFEFF{"x":1}')
    assert.deepStrictEqual(f.load().data, { x: 1 })
  })
})

test('설정은 토큰이 들어 있어 백업하지 않는다', () => {
  withDir((dir) => {
    const s = createSettingsStore(dir)
    s.set({ timeoutSec: 20 })
    s.set({ timeoutSec: 30 })
    assert.strictEqual(fs.existsSync(path.join(dir, 'backups')), false)
  })
})

test('폰 접속: 설정을 저장하지 못하면 켜지 않고 이유를 알린다', async () => {
  let started = false
  const settings = {
    get: () => ({ mobileEnabled: false, mobileToken: '', mobilePort: 8787 }),
    set() {
      throw new Error('저장하지 못했습니다')
    },
  }
  const server = { isRunning: () => false, start: async () => (started = true), stop: async () => {} }
  const control = createMobileControl({ settings, staticDir: '.', createServer: () => server })
  const s = await control.setEnabled(true)
  assert.strictEqual(s.error, '저장하지 못했습니다')
  assert.strictEqual(control.regenerate().error, '저장하지 못했습니다')
  assert.strictEqual(started, false)
})
