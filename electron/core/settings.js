// Copyright (c) dendr000. MIT License.
// 앱 설정(문제 루트 폴더 등)을 사용자 데이터 폴더의 settings.json 에 저장한다.
// 파일 읽기·쓰기와 깨진 파일 처리는 json-file.js 가 맡는다.
const fs = require('node:fs')
const path = require('node:path')
const { createJsonFile } = require('./json-file')

const DEFAULTS = {
  // 문제 풀이를 모아 둔 폴더. 설정 화면에서 바꿀 수 있다.
  root: 'C:\\dev\\AcademicTest',
  // 실행 시간 제한(초). 무한 반복 풀이를 끊는다.
  timeoutSec: 10,
  // 폰 접속(내장 웹 서버). 기본은 꺼짐. 토큰은 이 설정 파일에만 둔다(코드·문서에 쓰지 않음).
  mobileEnabled: false,
  mobilePort: 8787,
  mobileToken: '',
}

// 문제 폴더의 처음 값: 내 PC 의 기본 폴더가 있으면 그것을, 없으면 저장소에 든 샘플 문제(samples)를 쓴다.
// 설치본(asar 안)의 샘플은 쓰기가 안 되므로 쓰지 않는다. exists 는 시험용으로 바꿀 수 있다.
function defaultRoot(exists) {
  const has = exists || ((p) => fs.existsSync(p))
  const samples = path.join(__dirname, '..', '..', 'samples')
  if (has(DEFAULTS.root)) return DEFAULTS.root
  if (!samples.includes('.asar') && has(samples)) return samples
  return DEFAULTS.root
}

const MIN_TIMEOUT_SEC = 1
const MAX_TIMEOUT_SEC = 120

function validTimeout(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= MIN_TIMEOUT_SEC && value <= MAX_TIMEOUT_SEC
}

const validPort = (v) => Number.isInteger(v) && v >= 1024 && v <= 65535
const validToken = (v) => typeof v === 'string' && /^[A-Za-z0-9_-]{16,200}$/.test(v)

function createSettingsStore(dir) {
  // 설정은 백업하지 않는다: 폰 접속 토큰이 들어 있어, 새로 만들어 버린 옛 토큰이 백업에서 되살아나면 안 된다.
  const store = createJsonFile(dir, 'settings.json', '설정', { backup: false })

  function get() {
    const merged = { ...DEFAULTS, root: defaultRoot(), ...store.load().data }
    if (!validTimeout(merged.timeoutSec)) merged.timeoutSec = DEFAULTS.timeoutSec // 깨진 값은 기본값으로
    if (typeof merged.mobileEnabled !== 'boolean') merged.mobileEnabled = DEFAULTS.mobileEnabled
    if (!validPort(merged.mobilePort)) merged.mobilePort = DEFAULTS.mobilePort
    if (!validToken(merged.mobileToken)) merged.mobileToken = DEFAULTS.mobileToken
    return merged
  }

  // 저장하지 못하면 code 가 붙은 오류를 던진다(바뀐 줄 알고 지나가지 않게).
  function set(patch) {
    const loaded = store.load()
    const next = { ...loaded.data }
    if (typeof patch.root === 'string' && patch.root.trim() !== '') next.root = patch.root
    if (validTimeout(patch.timeoutSec)) next.timeoutSec = patch.timeoutSec
    if (typeof patch.mobileEnabled === 'boolean') next.mobileEnabled = patch.mobileEnabled
    if (validPort(patch.mobilePort)) next.mobilePort = patch.mobilePort
    if (validToken(patch.mobileToken)) next.mobileToken = patch.mobileToken
    const r = store.save(loaded, next)
    if (!r.ok) throw Object.assign(new Error(r.message), { code: r.error })
    return get()
  }

  return { get, set, file: store.file, notice: store.notice }
}

module.exports = { createSettingsStore, DEFAULTS, defaultRoot }
