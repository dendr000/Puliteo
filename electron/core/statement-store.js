// Copyright (c) dendr000. MIT License.
// 문제별 지문(글, 캡처 이미지)을 앱 설정 폴더에만 저장한다. 문제 폴더와 git 저장소에는 닿지 않는다.
// 모양: statements.json = { "Lv0_기초연습/01_A+B": { text, images: [{ id, ext }] } }, 이미지 파일은 statement-images/<id>.<ext>
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')

const PROBLEM_ID_RE = /^(?:Lv\d+_[^/\\]+|과제)\/\d+_[^/\\]+$/
const IMAGE_ID_RE = /^[0-9a-f-]{36}$/
const MAX_TEXT_LENGTH = 200 * 1024
const MAX_IMAGES = 20
const MAX_IMAGE_BYTES = 8 * 1024 * 1024
const MIME = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif' }

function fail(error) {
  return { ok: false, error }
}

// 파일 첫 바이트로 이미지 형식을 알아낸다(확장자나 화면이 보낸 형식은 믿지 않는다).
function detectExt(bytes) {
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'png'
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpg'
  if (bytes.length >= 12 && bytes.toString('latin1', 0, 4) === 'RIFF' && bytes.toString('latin1', 8, 12) === 'WEBP') return 'webp'
  if (bytes.length >= 6 && /^GIF8[79]a$/.test(bytes.toString('latin1', 0, 6))) return 'gif'
  return null
}

function createStatementStore(dir) {
  const file = path.join(dir, 'statements.json')
  const imageDir = path.join(dir, 'statement-images')

  function readAll() {
    try {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8'))
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed
    } catch {
      // 파일이 없거나 깨졌으면 빈 상태로 시작한다.
    }
    return {}
  }

  function writeAll(all) {
    fs.mkdirSync(dir, { recursive: true })
    const tmp = file + '.tmp'
    fs.writeFileSync(tmp, JSON.stringify(all, null, 2), 'utf8')
    fs.renameSync(tmp, file)
  }

  const entryOf = (all, problemId) => {
    const e = all[problemId]
    const images = e && Array.isArray(e.images) ? e.images.filter((i) => i && IMAGE_ID_RE.test(String(i.id)) && MIME[i.ext]) : []
    return { text: e && typeof e.text === 'string' ? e.text : '', images }
  }

  // 글과 내용이 하나도 없으면 항목 자체를 지운다.
  function commit(all, problemId, entry) {
    if (!entry.text && entry.images.length === 0) delete all[problemId]
    else all[problemId] = entry
    writeAll(all)
  }

  function get(problemId) {
    if (!PROBLEM_ID_RE.test(String(problemId))) return { text: '', images: [] }
    const e = entryOf(readAll(), problemId)
    return { text: e.text, images: e.images.map((i) => ({ id: i.id })) }
  }

  function setText(problemId, text) {
    if (!PROBLEM_ID_RE.test(String(problemId))) return fail('BAD_PROBLEM_ID')
    if (typeof text !== 'string') return fail('BAD_ARGUMENT')
    if (text.length > MAX_TEXT_LENGTH) return fail('TEXT_TOO_LONG')
    const all = readAll()
    const entry = entryOf(all, problemId)
    entry.text = text
    commit(all, problemId, entry)
    return { ok: true }
  }

  // bytes: Buffer. 형식은 첫 바이트로 확인한다.
  function addImage(problemId, bytes) {
    if (!PROBLEM_ID_RE.test(String(problemId))) return fail('BAD_PROBLEM_ID')
    if (!Buffer.isBuffer(bytes) || bytes.length === 0) return fail('BAD_ARGUMENT')
    if (bytes.length > MAX_IMAGE_BYTES) return fail('IMAGE_TOO_LARGE')
    const ext = detectExt(bytes)
    if (!ext) return fail('BAD_IMAGE_TYPE')
    const all = readAll()
    const entry = entryOf(all, problemId)
    if (entry.images.length >= MAX_IMAGES) return fail('TOO_MANY_IMAGES')
    const id = crypto.randomUUID()
    fs.mkdirSync(imageDir, { recursive: true })
    fs.writeFileSync(path.join(imageDir, id + '.' + ext), bytes)
    entry.images.push({ id, ext })
    commit(all, problemId, entry)
    return { ok: true, image: { id } }
  }

  function readImage(problemId, id) {
    if (!PROBLEM_ID_RE.test(String(problemId))) return fail('BAD_PROBLEM_ID')
    const entry = entryOf(readAll(), problemId)
    const image = entry.images.find((i) => i.id === id)
    if (!image) return fail('NOT_FOUND')
    try {
      const bytes = fs.readFileSync(path.join(imageDir, image.id + '.' + image.ext))
      return { ok: true, dataUrl: 'data:' + MIME[image.ext] + ';base64,' + bytes.toString('base64') }
    } catch {
      return fail('NOT_FOUND')
    }
  }

  function removeImage(problemId, id) {
    if (!PROBLEM_ID_RE.test(String(problemId))) return fail('BAD_PROBLEM_ID')
    const all = readAll()
    const entry = entryOf(all, problemId)
    const image = entry.images.find((i) => i.id === id)
    if (!image) return fail('NOT_FOUND')
    entry.images = entry.images.filter((i) => i.id !== id)
    try {
      fs.rmSync(path.join(imageDir, image.id + '.' + image.ext), { force: true })
    } catch {
      // 파일이 이미 없어도 목록에서는 뺀다.
    }
    commit(all, problemId, entry)
    return { ok: true }
  }

  return { get, setText, addImage, readImage, removeImage }
}

module.exports = { createStatementStore, detectExt, MAX_TEXT_LENGTH, MAX_IMAGES, MAX_IMAGE_BYTES }
