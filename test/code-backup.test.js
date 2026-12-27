// Copyright (c) dendr000. MIT License.
// 덮어쓰기 전 코드 백업: 무엇을 남기고, 못 남기면 덮지 않는지 확인한다. 임시 폴더와 지어낸 코드만 쓴다.
const test = require('node:test')
const assert = require('node:assert')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const files = require('../electron/core/solution-files')
const { createCodeBackup, KEEP } = require('../electron/core/code-backup')

const ID = 'Lv0_가짜/01_가'
const NAME = 'Main.js'

function withDirs(fn) {
  const top = fs.mkdtempSync(path.join(os.tmpdir(), 'puliteo-code-backup-'))
  const root = path.join(top, 'root')
  const solution = path.join(root, ...ID.split('/'), NAME)
  const original = path.join(root, 'original', ...ID.split('/'), NAME)
  for (const [file, text] of [[solution, '내 코드\r\n'], [original, '시작 코드\n']]) {
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, text)
  }
  let clock = new Date(2026, 0, 2, 3, 4, 5, 6).getTime()
  const backup = createCodeBackup(path.join(top, 'data'), { now: () => new Date(clock++) })
  const folder = path.join(backup.dir, ...ID.split('/'))
  const kept = () => (fs.existsSync(folder) ? fs.readdirSync(folder).sort().map((n) => fs.readFileSync(path.join(folder, n), 'utf8')) : [])
  try {
    fn({ root, solution, backup, folder, kept })
  } finally {
    fs.rmSync(top, { recursive: true, force: true })
  }
}

test('시작 코드로 되돌리면 파일에 있던 내 코드가 그대로 백업된다', () => {
  withDirs(({ root, solution, backup, folder, kept }) => {
    assert.strictEqual(files.restoreOriginal(root, ID, NAME, { backup }).ok, true)
    assert.strictEqual(fs.readFileSync(solution, 'utf8'), '시작 코드\n')
    assert.deepStrictEqual(kept(), ['내 코드\r\n'])
    assert.deepStrictEqual(fs.readdirSync(folder), ['Main.2026-01-02-030405006.js'])
  })
})

test('편집기에만 있고 파일에 없는 코드도 함께 백업한다', () => {
  withDirs(({ root, backup, kept }) => {
    files.restoreOriginal(root, ID, NAME, { backup, unsaved: '저장 못 한 코드' })
    assert.deepStrictEqual(kept().sort(), ['내 코드\r\n', '저장 못 한 코드'].sort())
  })
})

test('UTF-8 이 아닌 파일도 바이트 그대로 백업한다', () => {
  withDirs(({ root, solution, backup, folder }) => {
    const bytes = Buffer.from([0xb0, 0xa1, 0x0d, 0x0a])
    fs.writeFileSync(solution, bytes)
    files.restoreOriginal(root, ID, NAME, { backup })
    assert.deepStrictEqual(fs.readFileSync(path.join(folder, fs.readdirSync(folder)[0])), bytes)
  })
})

test('백업하지 못하면 덮어쓰지 않는다', () => {
  withDirs(({ root, solution, backup }) => {
    fs.mkdirSync(path.dirname(backup.dir), { recursive: true })
    fs.writeFileSync(backup.dir, '폴더 자리를 막은 파일')
    assert.strictEqual(files.restoreOriginal(root, ID, NAME, { backup }).error, 'BACKUP_FAILED')
    assert.strictEqual(files.writeSolution(root, ID, NAME, '새 코드', 0, true, backup).error, 'BACKUP_FAILED')
    assert.strictEqual(fs.readFileSync(solution, 'utf8'), '내 코드\r\n')
  })
})

test('강제로 덮어쓰면 덮인 내용을 백업하고, 평소 저장은 백업하지 않는다', () => {
  withDirs(({ root, backup, kept }) => {
    const { mtimeMs } = files.readSolution(root, ID, NAME)
    files.writeSolution(root, ID, NAME, '둘째', mtimeMs, false, backup)
    assert.deepStrictEqual(kept(), [])
    files.writeSolution(root, ID, NAME, '셋째', 0, true, backup)
    assert.deepStrictEqual(kept(), ['둘째'])
  })
})

test('이미 시작 코드와 같으면 백업을 만들지 않는다', () => {
  withDirs(({ root, solution, backup, kept }) => {
    fs.writeFileSync(solution, '시작 코드\n')
    files.restoreOriginal(root, ID, NAME, { backup, unsaved: '시작 코드\n' })
    assert.deepStrictEqual(kept(), [])
  })
})

test('같은 내용은 또 남기지 않고, 파일마다 최근 것만 남긴다', () => {
  withDirs(({ backup, folder, kept }) => {
    backup.save(ID, 'Main.py', '다른 파일')
    backup.save(ID, NAME, '0')
    backup.save(ID, NAME, '0')
    assert.strictEqual(kept().length, 2)
    for (let i = 1; i <= KEEP; i++) backup.save(ID, NAME, String(i))
    const js = fs.readdirSync(folder).filter((n) => n.endsWith('.js'))
    assert.strictEqual(js.length, KEEP)
    assert.strictEqual(kept().includes('0'), false)
    assert.strictEqual(kept().includes('다른 파일'), true)
  })
})

test('같은 순간에 두 번 백업해도 앞의 것을 덮지 않는다', () => {
  withDirs(({ backup, kept }) => {
    const still = createCodeBackup(path.dirname(backup.dir), { now: () => new Date(2026, 0, 1) })
    assert.strictEqual(still.save(ID, NAME, '가').ok, true)
    assert.strictEqual(still.save(ID, NAME, '나').ok, true)
    assert.deepStrictEqual(kept().sort(), ['가', '나'])
  })
})

test('잘못된 문제 이름이나 파일 이름은 백업하지 않는다', () => {
  withDirs(({ backup }) => {
    assert.strictEqual(backup.save('../밖', NAME, 'x').ok, false)
    assert.strictEqual(backup.save(ID, '../x.js', 'x').ok, false)
    assert.strictEqual(backup.save(ID, NAME, null).ok, false)
    assert.strictEqual(fs.existsSync(backup.dir), false)
  })
})
