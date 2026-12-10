// Copyright (c) dendr000. MIT License.
// 붙여 넣은 지문 글에서 예시를 찾아 케이스 후보(이름, 입력, 기대 출력)로 바꾼다. 파일·화면과 무관한 순수 함수.
// 함수 문제: `solution("a b") → {"a": 1}` / `"a b" → {"a": 1}` / `solution(10) = 55` 한 줄 한 예시. 입력은 인수 JSON 배열, 기대 출력은 JSON.
// 입출력 문제: `입력`/`출력`(또는 `예제 입력 1`/`예제 출력 1`) 이름표 아래 덩어리를 차례로 짝짓는다.
const ARROWS = ['⟶', '→', '⇒', '->', '=>']
const BULLET_RE = /^\s*(?:[·•▪●○◦*>-]+|\d+[.)])\s+/
const MAX_CANDIDATES = 100

// 따옴표·괄호 밖의 첫 화살표(없으면 호출 모양일 때의 '=')를 찾아 [왼쪽, 오른쪽]으로 나눈다.
function splitAtArrow(line) {
  let quote = null
  let depth = 0
  let equalsAt = -1
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (quote) {
      if (ch === '\\') i++
      else if (ch === quote) quote = null
      continue
    }
    if (ch === '"' || ch === '`' || (ch === "'" && !/\w/.test(line[i - 1] || ''))) {
      quote = ch
      continue
    }
    if ('([{'.includes(ch)) depth++
    else if (')]}'.includes(ch)) depth = Math.max(0, depth - 1)
    if (depth > 0) continue
    for (const a of ARROWS) {
      if (line.startsWith(a, i)) return [line.slice(0, i), line.slice(i + a.length)]
    }
    if (ch === '=' && equalsAt < 0 && line[i + 1] !== '=' && line[i - 1] !== '=') equalsAt = i
  }
  if (equalsAt >= 0 && /^[A-Za-z_$][\w$.]*\s*\(/.test(line.trim())) return [line.slice(0, equalsAt), line.slice(equalsAt + 1)]
  return null
}

// 파이썬·자바스크립트식 값 글자를 JSON 글자로 바꾼다(작은따옴표, True/False/None, 튜플, 따옴표 없는 키, 끝 쉼표).
function toJsonText(src) {
  let out = ''
  let i = 0
  const s = String(src)
  while (i < s.length) {
    const ch = s[i]
    if (ch === '"' || ch === "'" || ch === '`') {
      let j = i + 1
      let body = ''
      while (j < s.length && s[j] !== ch) {
        if (s[j] === '\\' && j + 1 < s.length) {
          body += s[j] + s[j + 1]
          j += 2
        } else {
          body += s[j] === '"' && ch !== '"' ? '\\"' : s[j]
          j++
        }
      }
      if (j >= s.length) return null
      out += '"' + body + '"'
      i = j + 1
    } else if (/[A-Za-z_$]/.test(ch)) {
      let j = i
      while (j < s.length && /[\w$]/.test(s[j])) j++
      const word = s.slice(i, j)
      const next = s.slice(j).match(/^\s*(.)/)
      if (word === 'True' || word === 'true') out += 'true'
      else if (word === 'False' || word === 'false') out += 'false'
      else if (word === 'None' || word === 'null' || word === 'nil') out += 'null'
      else if (next && next[1] === ':') out += '"' + word + '"'
      else return null
      i = j
    } else if (ch === '(') {
      out += '['
      i++
    } else if (ch === ')') {
      out += ']'
      i++
    } else {
      out += ch
      i++
    }
  }
  return out.replace(/,\s*([\]}])/g, '$1')
}

function parseValue(text) {
  const json = toJsonText(text.trim())
  if (json === null || json === '') return { ok: false }
  try {
    return { ok: true, value: JSON.parse(json) }
  } catch {
    return { ok: false }
  }
}

// 결과 뒤에 붙은 설명("→ 55 (1부터 10까지의 합)", "// 설명")을 걷어 내며 읽어 본다.
function parseResult(text) {
  const base = text.trim().replace(/[.;]$/, '')
  const tries = [base, base.replace(/\s*\([^()]*\)\s*$/, ''), base.replace(/\s*(\/\/|#).*$/, '')]
  for (const t of tries) {
    const r = parseValue(t)
    if (r.ok) return r
  }
  return { ok: false }
}

function functionCandidates(text) {
  const candidates = []
  let skipped = 0
  for (const raw of text.split(/\r?\n/)) {
    let line = raw.trim()
    if (!line) continue
    line = line.replace(BULLET_RE, '')
    const parts = splitAtArrow(line)
    if (!parts) continue
    const left = parts[0].trim()
    const call = /^[A-Za-z_$][\w$.]*\s*\(([\s\S]*)\)$/.exec(left)
    const args = parseValue('[' + (call ? call[1] : left) + ']')
    const result = parseResult(parts[1])
    if (!args.ok || !result.ok || !Array.isArray(args.value)) {
      skipped++
      continue
    }
    candidates.push({ input: JSON.stringify(args.value), expected: JSON.stringify(result.value) })
  }
  return { candidates, skipped }
}

const EXAMPLE_PREFIX = '(?:예제|예시|샘플|Sample|sample)\\s*'
const STRICT_IN = new RegExp('^\\s*(?:' + EXAMPLE_PREFIX + '입력|입력\\s*예(?:제|시)?)\\s*\\d*\\s*[:：]?\\s*(.*)$')
const STRICT_OUT = new RegExp('^\\s*(?:' + EXAMPLE_PREFIX + '출력|출력\\s*예(?:제|시)?)\\s*\\d*\\s*[:：]?\\s*(.*)$')
const LOOSE_IN = /^\s*(?:입력|Input|input)\s*\d*\s*[:：]\s*(.*)$/
const LOOSE_OUT = /^\s*(?:출력|Output|output)\s*\d*\s*[:：]\s*(.*)$/

function blocks(text, inRe, outRe) {
  const pairs = []
  let cur = null
  let target = null
  const flush = () => {
    if (cur && cur.input.length && cur.output.length) pairs.push({ input: cur.input.join('\n'), expected: cur.output.join('\n') })
    cur = null
  }
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/\s+$/, '')
    if (/^\s*```/.test(line)) continue
    const mi = inRe.exec(line)
    const mo = outRe.exec(line)
    if (mi) {
      flush()
      cur = { input: [], output: [] }
      target = 'input'
      if (mi[1].trim()) cur.input.push(mi[1].trim())
    } else if (mo && cur) {
      target = 'output'
      if (mo[1].trim()) cur.output.push(mo[1].trim())
    } else if (!line.trim()) {
      target = null
    } else if (cur && target) {
      cur[target].push(line.trim())
    }
  }
  flush()
  return pairs
}

function ioCandidates(text) {
  let pairs = blocks(text, STRICT_IN, STRICT_OUT)
  if (pairs.length === 0) pairs = blocks(text, LOOSE_IN, LOOSE_OUT)
  return { candidates: pairs, skipped: 0 }
}

// text: 지문 글, kind: 'function' 이면 함수 문제. 결과: { candidates: [{ name, input, expected }], skipped: 읽지 못한 줄 수 }
function extractExamples(text, kind) {
  const found = kind === 'function' ? functionCandidates(String(text || '')) : ioCandidates(String(text || ''))
  const candidates = found.candidates.slice(0, MAX_CANDIDATES).map((c, i) => ({ name: '예시 ' + (i + 1), input: c.input, expected: c.expected }))
  return { candidates, skipped: found.skipped }
}

const norm = (kind, s) => {
  if (kind === 'function') {
    try {
      return JSON.stringify(JSON.parse(s))
    } catch {
      return String(s).trim()
    }
  }
  return String(s).replace(/\s+$/gm, '').trim()
}

// 이미 같은 입력·기대 출력의 케이스가 있는 후보에 exists: true 를 붙인다.
function markExisting(candidates, cases, kind) {
  const keys = new Set((cases || []).map((c) => norm(kind, c.input) + '\u0000' + norm(kind, c.expected)))
  return candidates.map((c) => ({ ...c, exists: keys.has(norm(kind, c.input) + '\u0000' + norm(kind, c.expected)) }))
}

module.exports = { extractExamples, markExisting, splitAtArrow, toJsonText }
