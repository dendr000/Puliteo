// Copyright (c) dendr000. MIT License.
// 앱 데이터 JSON 파일 하나를 안전하게 읽고 쓴다(케이스, 지문, SQL 묶음, 설정이 함께 쓴다).
// "파일이 없음"과 "있는데 못 읽음"을 구분해서, 못 읽은 파일을 빈 자료로 덮어쓰는 일을 막는다.
// 백업은 backups 폴더에 둔다: <이름>.prev.json(저장 직전 내용), <이름>.<날짜>.json(그날 처음 내용, 최근 14개).
const fs = require('node:fs')
const path = require('node:path')

const KEEP_DAILY = 14
const RETRY_COUNT = 2
const RETRY_WAIT_MS = 40

const isPlainObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v)

// 백신 검사처럼 아주 짧은 잠금은 잠깐 기다렸다 다시 하면 풀린다. 파일이 없는 것은 기다리지 않는다.
function withRetry(fn) {
  for (let i = 0; ; i++) {
    try {
      return fn()
    } catch (e) {
      if (i >= RETRY_COUNT || (e && e.code === 'ENOENT')) throw e
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, RETRY_WAIT_MS)
    }
  }
}

// 임시 파일에 다 쓰고 디스크에 내려보낸 뒤 이름을 바꾼다. 도중에 꺼져도 반쯤 쓰인 파일이 남지 않는다.
function writeAtomic(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const tmp = file + '.tmp'
  const fd = fs.openSync(tmp, 'w')
  try {
    fs.writeFileSync(fd, text, 'utf8')
    fs.fsyncSync(fd)
  } finally {
    fs.closeSync(fd)
  }
  withRetry(() => fs.renameSync(tmp, file))
}

// 올바른 자료(객체)면 돌려주고, 깨졌으면 null.
function parse(text) {
  try {
    const data = JSON.parse(text.replace(/^\uFEFF/, ''))
    return isPlainObject(data) ? data : null
  } catch {
    return null
  }
}

const pad = (n, len = 2) => String(n).padStart(len, '0')
const dayOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const stampOf = (d) => `${dayOf(d)}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}${pad(d.getMilliseconds(), 3)}`

// label: 안내 문구에 쓰는 이름. options: { backup: false 면 백업하지 않음, now: 시험용 시계 }
function createJsonFile(dir, fileName, label, options = {}) {
  const file = path.join(dir, fileName)
  const base = path.basename(fileName, '.json')
  const backupDir = path.join(dir, 'backups')
  const prevFile = path.join(backupDir, base + '.prev.json')
  const useBackup = options.backup !== false
  const now = options.now || (() => new Date())
  const dailyRe = new RegExp('^' + base + '\\.\\d{4}-\\d{2}-\\d{2}\\.json$')
  let backupFailed = false

  function dailyNames() {
    try {
      return fs.readdirSync(backupDir).filter((n) => dailyRe.test(n)).sort()
    } catch {
      return []
    }
  }

  // 백업 중 가장 최근의 올바른 것
  function newestBackup() {
    if (!useBackup) return null
    for (const candidate of [prevFile, ...dailyNames().reverse().map((n) => path.join(backupDir, n))]) {
      try {
        const data = parse(fs.readFileSync(candidate, 'utf8'))
        if (data) return { data, file: candidate }
      } catch {
        // 이 백업을 못 읽으면 다음 것을 본다.
      }
    }
    return null
  }

  // state: 'ok' | 'missing'(처음 쓰는 상태) | 'unreadable'(있는데 못 읽음) | 'restored'(깨져서 백업을 읽음) | 'broken'(깨졌고 백업도 없음)
  function load() {
    let raw
    try {
      raw = withRetry(() => fs.readFileSync(file, 'utf8'))
    } catch (e) {
      return { state: e && e.code === 'ENOENT' ? 'missing' : 'unreadable', data: {} }
    }
    const data = parse(raw)
    if (data) return { state: 'ok', data, raw }
    const backup = newestBackup()
    return backup ? { state: 'restored', data: backup.data } : { state: 'broken', data: {} }
  }

  // 올바르게 읽은 내용만 백업한다. 그날의 백업이 이미 있으면 그대로 둔다.
  function backupDaily(raw) {
    const daily = path.join(backupDir, `${base}.${dayOf(now())}.json`)
    if (fs.existsSync(daily)) return
    writeAtomic(daily, raw)
    for (const name of dailyNames().slice(0, -KEEP_DAILY)) fs.rmSync(path.join(backupDir, name), { force: true })
  }

  function backup(raw, withPrev) {
    if (!useBackup) return
    try {
      if (withPrev) writeAtomic(prevFile, raw)
      backupDaily(raw)
      backupFailed = false
    } catch {
      backupFailed = true // 저장은 계속하되 notice() 로 알린다.
    }
  }

  const readFailed = () => ({ ok: false, error: 'READ_FAILED', message: `${label} 파일을 읽지 못해 저장하지 않았습니다. 잠시 뒤 다시 해 보세요.` })

  // loaded: 바로 앞에서 load() 가 돌려준 것. 결과: { ok: true } 또는 { ok: false, error, message }
  function save(loaded, data) {
    if (loaded.state === 'unreadable') return readFailed()
    try {
      if (loaded.state === 'restored' || loaded.state === 'broken') {
        // 깨진 파일도 되살릴 단서이므로 덮어쓰기 전에 다른 이름으로 남긴다.
        fs.copyFileSync(file, `${file}.broken-${stampOf(now())}`, fs.constants.COPYFILE_EXCL)
      } else if (loaded.state === 'ok') {
        backup(loaded.raw, true)
      }
      writeAtomic(file, JSON.stringify(data, null, 2))
      return { ok: true }
    } catch (e) {
      return { ok: false, error: 'WRITE_FAILED', message: `${label} 파일에 저장하지 못했습니다 (${(e && e.code) || '알 수 없는 오류'}).` }
    }
  }

  // 앱을 켤 때 부른다: 오늘 백업이 없으면 만든다.
  function startupBackup() {
    const loaded = load()
    if (loaded.state === 'ok') backup(loaded.raw, false)
  }

  // 사용자에게 알릴 문제가 있으면 문구, 없으면 null
  function notice() {
    const { state } = load()
    if (state === 'unreadable') return `${label} 파일을 읽지 못했습니다. 자료를 지키려고 저장을 막아 두었습니다. 다른 프로그램이 파일을 쓰고 있다면 닫은 뒤 문제를 다시 여세요.`
    if (state === 'restored') return `${label} 파일이 깨져 있어 백업의 내용을 보여 줍니다. 마지막에 저장한 것이 빠졌을 수 있습니다. 깨진 파일은 다음에 저장할 때 따로 보관합니다.`
    if (state === 'broken') return `${label} 파일이 깨져 있고 쓸 수 있는 백업이 없습니다. 깨진 파일은 다음에 저장할 때 따로 보관합니다.`
    if (backupFailed) return `${label} 백업을 만들지 못했습니다. 디스크 공간을 확인하세요.`
    return null
  }

  return { file, load, save, readFailed, startupBackup, notice }
}

module.exports = { createJsonFile, KEEP_DAILY }
