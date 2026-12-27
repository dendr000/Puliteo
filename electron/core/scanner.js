// Copyright (c) dendr000. MIT License.
// 문제 루트 폴더를 읽어 단계(Lv)와 문제 목록을 만든다. 파일은 읽기만 하고 바꾸지 않는다.
//
// 기대하는 구조:
//   <root>/Lv0_기초연습/01_A+B/Main.java
//   <root>/Lv0_기초연습/07_1부터_n까지의_합/Solution.java
// 위 규칙에 맞지 않는 폴더(original, docs, .git 등)는 건너뛴다.
const fs = require('node:fs')
const path = require('node:path')

// 단계 폴더(Lv0_기초연습 ...) 말고, 선생님이 낸 과제를 모아 두는 `과제` 폴더도 한 묶음으로 읽는다(Lv 번호 없이 맨 뒤에 둔다).
const LEVEL_RE = /^Lv(\d+)_(.+)$/
const ASSIGNMENT_FOLDER = '과제'
const ASSIGNMENT_LEVEL = 999
const PROBLEM_RE = /^(\d+)_(.+)$/

const LANGUAGES = {
  '.java': 'java',
  '.py': 'python',
  '.js': 'javascript',
  '.c': 'c',
  '.cpp': 'cpp',
  '.sql': 'sql',
}

// 입출력 문제는 Main, 함수 작성 문제는 Solution 으로 시작하는 파일이다(사이트 시작 코드 규칙).
function kindOf(fileName) {
  const base = path.parse(fileName).name.toLowerCase()
  if (base === 'main' || path.extname(fileName).toLowerCase() === '.sql') return 'io'
  if (base === 'solution') return 'function'
  return 'unknown'
}

function languageOf(fileName) {
  return LANGUAGES[path.extname(fileName).toLowerCase()] || null
}

// 폴더 안의 항목들. 권한이 없는 등으로 읽을 수 없으면 null.
function readDir(dir) {
  try {
    return fs.readdirSync(dir, { withFileTypes: true })
  } catch {
    return null
  }
}

function listProblemFiles(entries) {
  const files = []
  for (const entry of entries) {
    if (!entry.isFile()) continue
    const language = languageOf(entry.name)
    if (!language) continue
    files.push({ name: entry.name, language, kind: kindOf(entry.name) })
  }
  files.sort((a, b) => a.name.localeCompare(b.name))
  return files
}

function titleFromFolder(rest) {
  return rest.replace(/_/g, ' ')
}

// 반환: { ok: true, root, levels: [{ level, folder, label, problems: [...] }], problemCount, unreadable: ['단계/문제'] }
//         unreadable: 읽을 수 없어 목록에서 뺀 단계·문제 폴더
//       { ok: false, error: 'ROOT_NOT_FOUND' | 'ROOT_NOT_DIRECTORY' | 'ROOT_UNREADABLE', root }
function scanProblems(root) {
  if (typeof root !== 'string' || root.trim() === '') return { ok: false, error: 'ROOT_NOT_FOUND', root }
  let stat
  try {
    stat = fs.statSync(root)
  } catch {
    return { ok: false, error: 'ROOT_NOT_FOUND', root }
  }
  if (!stat.isDirectory()) return { ok: false, error: 'ROOT_NOT_DIRECTORY', root }

  const rootEntries = readDir(root)
  if (!rootEntries) return { ok: false, error: 'ROOT_UNREADABLE', root }

  const levels = []
  const unreadable = []
  let problemCount = 0
  for (const levelEntry of rootEntries) {
    if (!levelEntry.isDirectory()) continue
    const isAssignment = levelEntry.name === ASSIGNMENT_FOLDER
    const levelMatch = isAssignment ? null : LEVEL_RE.exec(levelEntry.name)
    if (!levelMatch && !isAssignment) continue

    const levelNumber = isAssignment ? ASSIGNMENT_LEVEL : Number(levelMatch[1])
    const levelDir = path.join(root, levelEntry.name)
    const problemEntries = readDir(levelDir)
    if (!problemEntries) {
      unreadable.push(levelEntry.name)
      continue
    }
    const problems = []
    for (const problemEntry of problemEntries) {
      if (!problemEntry.isDirectory()) continue
      const problemMatch = PROBLEM_RE.exec(problemEntry.name)
      if (!problemMatch) continue
      const id = `${levelEntry.name}/${problemEntry.name}`
      const entries = readDir(path.join(levelDir, problemEntry.name))
      if (!entries) {
        unreadable.push(id)
        continue
      }
      const files = listProblemFiles(entries)
      problems.push({
        id,
        level: levelNumber,
        number: Number(problemMatch[1]),
        title: titleFromFolder(problemMatch[2]),
        folder: problemEntry.name,
        files,
        kind: files.length > 0 ? files[0].kind : 'unknown',
      })
    }
    problems.sort((a, b) => a.number - b.number || a.folder.localeCompare(b.folder))
    problemCount += problems.length
    const label = isAssignment ? ASSIGNMENT_FOLDER : titleFromFolder(levelMatch[2])
    levels.push({ level: levelNumber, folder: levelEntry.name, label, name: isAssignment ? label : `Lv${levelNumber} ${label}`, assignment: isAssignment, problems })
  }
  levels.sort((a, b) => a.level - b.level)
  return { ok: true, root, levels, problemCount, unreadable }
}

module.exports = { scanProblems, kindOf, languageOf }
