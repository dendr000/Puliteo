// Copyright (c) dendr000. MIT License.
// 풀이 코드를 덮어쓰기 전에 이전 내용을 앱 설정 폴더에 남긴다(시작 코드로 되돌리기, 충돌 때 한쪽 고르기).
// 위치: code-backups/<단계>/<문제>/<이름>.<날짜-시각>.<확장자>. 파일마다 최근 20개만 둔다.
// 풀이가 들어 있으므로 저장소나 문제 폴더에는 만들지 않는다.
const fs = require('node:fs')
const path = require('node:path')
const { resolveUnder } = require('./solution-files')

const KEEP = 20
const STAMP_RE = /^\d{4}-\d{2}-\d{2}-\d{9}(?:-\d+)?$/

const pad = (n, len = 2) => String(n).padStart(len, '0')
const stampOf = (d) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}${pad(d.getMilliseconds(), 3)}`

// options.now: 시험용 시계
function createCodeBackup(userDataDir, options = {}) {
  const dir = path.join(userDataDir, 'code-backups')
  const now = options.now || (() => new Date())

  // 이 파일의 백업 이름들(오래된 것부터)
  function listFor(folder, stem, ext) {
    return fs
      .readdirSync(folder)
      .filter((n) => n.startsWith(stem + '.') && n.endsWith(ext) && STAMP_RE.test(n.slice(stem.length + 1, -ext.length)))
      .sort()
  }

  // data: 글자 또는 Buffer(파일을 바이트 그대로 남길 때). 방금 남긴 백업과 같으면 또 만들지 않는다.
  function save(problemId, fileName, data) {
    const r = resolveUnder(dir, problemId, fileName)
    if (r.error) return { ok: false, error: r.error }
    if (typeof data !== 'string' && !Buffer.isBuffer(data)) return { ok: false, error: 'BAD_ARGUMENT' }
    const bytes = Buffer.from(data)
    const folder = path.dirname(r.path)
    const ext = path.extname(fileName)
    const stem = path.basename(fileName, ext)
    try {
      fs.mkdirSync(folder, { recursive: true })
      const latest = listFor(folder, stem, ext).pop()
      if (latest && fs.readFileSync(path.join(folder, latest)).equals(bytes)) return { ok: true }
      const stamp = stampOf(now())
      for (let i = 1; ; i++) {
        try {
          fs.writeFileSync(path.join(folder, `${stem}.${stamp}${i > 1 ? '-' + i : ''}${ext}`), bytes, { flag: 'wx', flush: true })
          break
        } catch (e) {
          if (e.code !== 'EEXIST' || i >= 9) throw e
        }
      }
    } catch (e) {
      return { ok: false, error: 'BACKUP_FAILED', message: e && e.code ? String(e.code) : 'unknown' }
    }
    try {
      for (const name of listFor(folder, stem, ext).slice(0, -KEEP)) fs.rmSync(path.join(folder, name))
    } catch {
      // 오래된 백업을 못 지워도 새 백업은 남았으므로 계속한다.
    }
    return { ok: true }
  }

  return { dir, save }
}

module.exports = { createCodeBackup, KEEP }
