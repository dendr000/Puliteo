// Copyright (c) dendr000. MIT License.
// 화면(렌더러)이 부를 수 있는 기능을 허용 목록으로만 등록한다.
const { ipcMain, dialog, app, clipboard, shell } = require('electron')
const fs = require('node:fs')
const { scanProblems } = require('./core/scanner')
const files = require('./core/solution-files')
const { createCodeBackup } = require('./core/code-backup')
const { createCaseStore } = require('./core/case-store')
const { createStatementStore } = require('./core/statement-store')
const { extractExamples, markExisting } = require('./core/statement-examples')
const tools = require('./core/tool-locator')
const { createRunService, removeStaleTemp } = require('./core/run-service')
const { createCheckService } = require('./core/check-service')
const { runners } = require('./core/runners')
const { builtinList } = require('./core/runners/sql')
const { createSqlPresetStore } = require('./core/sql-preset-store')
const { inspectTables } = require('./core/sql-tables')
const { createSettingsStore } = require('./core/settings')
const { progressAll, progressOne } = require('./core/progress-status')
const path = require('node:path')
const { createMobileControl } = require('./core/mobile-control')

function registerIpcHandlers(getWindow, appId) {
  const settings = createSettingsStore(app.getPath('userData'))
  const caseStore = createCaseStore(app.getPath('userData'))
  const statementStore = createStatementStore(app.getPath('userData'))

  ipcMain.handle('app:info', () => ({
    name: app.getName(),
    version: app.getVersion(),
    appId,
  }))

  // 폰 접속(내장 웹 서버, 읽기 전용). 기본 꺼짐. 앱 창이 열려 있는 동안만 동작한다.
  const mobile = createMobileControl({ settings, staticDir: path.join(__dirname, '..', 'src', 'mobile') })
  mobile.startIfEnabled()
  ipcMain.handle('mobile:status', () => mobile.status())
  ipcMain.handle('mobile:setEnabled', (_e, on) => mobile.setEnabled(on === true))
  ipcMain.handle('mobile:regenerate', () => mobile.regenerate())
  app.on('will-quit', () => {
    mobile.stop()
  })

  ipcMain.handle('settings:get', () => settings.get())
  // 실행 시간 제한(초). 범위 검사는 settings.set 이 한다(1~120, 벗어나면 이전 값 유지).
  ipcMain.handle('settings:setTimeout', (_e, sec) => {
    try {
      return { ok: true, settings: settings.set({ timeoutSec: sec }) }
    } catch (e) {
      return { ok: false, message: e.message }
    }
  })

  ipcMain.handle('problems:scan', () => scanProblems(settings.get().root))
  // 진행 현황: 풀이 파일이 시작 코드에서 바뀌었는지와 코드 해시(읽기만 한다)
  ipcMain.handle('problems:progressAll', () => progressAll(settings.get().root))
  ipcMain.handle('problems:progressOne', (_e, problemId) => (typeof problemId === 'string' ? progressOne(settings.get().root, problemId) : null))

  const codeBackup = createCodeBackup(app.getPath('userData'))
  // 풀이 파일 읽기·저장. 인수 검사는 solution-files 가 한다(화면 값은 믿지 않는다).
  ipcMain.handle('files:read', (_e, problemId, fileName) => files.readSolution(settings.get().root, problemId, fileName))
  ipcMain.handle('files:stat', (_e, problemId, fileName) => files.statSolution(settings.get().root, problemId, fileName))
  ipcMain.handle('files:write', (_e, problemId, fileName, content, baseMtimeMs, force) =>
    files.writeSolution(settings.get().root, problemId, fileName, content, baseMtimeMs, force === true, codeBackup),
  )
  ipcMain.handle('files:restoreOriginal', (_e, problemId, fileName, unsaved) =>
    files.restoreOriginal(settings.get().root, problemId, fileName, { backup: codeBackup, unsaved }),
  )
  ipcMain.handle('files:backupCode', (_e, problemId, fileName, text) => codeBackup.save(problemId, fileName, text))
  // 백업 폴더를 탐색기로 연다. 여는 위치는 고정이라 화면에서 받지 않는다.
  ipcMain.handle('files:openBackups', async () => {
    try {
      fs.mkdirSync(codeBackup.dir, { recursive: true })
      return { ok: (await shell.openPath(codeBackup.dir)) === '' }
    } catch {
      return { ok: false }
    }
  })
  // 실행: 한 번에 하나만 돈다. 출력은 run:event 로 조금씩 보내고, 끝나면 type 'done' 으로 결과를 보낸다.
  // SQL 기본 데이터 묶음(내장 수정본과 사용자 묶음). 실행기는 tools.sqlPresets() 로 최신 내용을 읽는다.
  const sqlPresets = createSqlPresetStore(app.getPath('userData'), builtinList())
  ipcMain.handle('sqlPresets:list', () => sqlPresets.list())
  ipcMain.handle('sqlPresets:save', (_e, id, sql) => sqlPresets.save(id, sql))
  ipcMain.handle('sqlPresets:reset', (_e, id) => sqlPresets.reset(id))
  ipcMain.handle('sqlPresets:add', (_e, id, sql) => sqlPresets.add(id, sql))
  ipcMain.handle('sqlPresets:remove', (_e, id) => sqlPresets.remove(id))
  // SQL "표 보기": 저장된 풀이 파일(과 입력 탭의 준비 SQL)로 지금 쓸 수 있는 표와 내용을 조사한다. 읽기만 한다.
  ipcMain.handle('sqlTables:inspect', (_e, problemId, fileName, input) => {
    const read = files.readSolution(settings.get().root, problemId, fileName)
    if (!read.ok) return { ok: false, error: '풀이 파일을 읽지 못했습니다 (' + read.error + ')' }
    return inspectTables(read.content, typeof input === 'string' ? input.slice(0, 200000) : '', sqlPresets.forRun())
  })
  // 저장 파일 보호: 켤 때 오늘 백업을 만들고, 못 읽거나 깨진 파일이 있으면 화면에 알린다.
  for (const store of [caseStore, statementStore, sqlPresets]) store.startupBackup()
  ipcMain.handle('storage:notices', () => [settings, caseStore, statementStore, sqlPresets].map((s) => s.notice()).filter(Boolean))
  removeStaleTemp()
  const runService = createRunService({ runners, tools: { ...tools, sqlPresets: () => sqlPresets.forRun() } })
  let activeRun = null
  let runCounter = 0

  // 자동 컴파일 점검: 편집기의 지금 코드를 컴파일만 확인한다(실행하지 않음). 실행이 시작되면 점검을 멈춰 자리를 비킨다.
  const checkService = createCheckService({ runService, isRunning: () => activeRun !== null })
  ipcMain.handle('check:start', (_e, request) => {
    if (!request || typeof request !== 'object') return { ok: false, phase: 'prepare', error: 'BAD_ARGUMENT' }
    return checkService.check({ root: settings.get().root, problemId: request.problemId, fileName: request.fileName, source: request.source, input: request.input })
  })
  ipcMain.handle('check:stop', () => checkService.stop())

  ipcMain.handle('run:start', (_e, request) => {
    if (activeRun) return { ok: false, error: 'BUSY' }
    if (!request || typeof request !== 'object') return { ok: false, error: 'BAD_ARGUMENT' }
    checkService.stop()
    const current = settings.get()
    // 케이스 실행이면 저장된 케이스를 저장소에서 읽는다(화면이 보낸 내용은 믿지 않는다). caseIds 로 일부만 고를 수 있다.
    let cases
    if (request.useCases) {
      const wanted = Array.isArray(request.caseIds) ? new Set(request.caseIds.filter((x) => typeof x === 'string')) : null
      cases = caseStore.list(request.problemId).filter((c) => !wanted || wanted.has(c.id))
    }
    const runId = ++runCounter
    const send = (payload) => {
      const win = getWindow()
      if (win && !win.isDestroyed()) win.webContents.send('run:event', { runId, ...payload })
    }
    const job = runService.start(
      {
        root: current.root,
        problemId: request.problemId,
        fileName: request.fileName,
        mode: request.mode === 'compile' ? 'compile' : 'run',
        input: typeof request.input === 'string' ? request.input : '',
        interactive: request.interactive === true,
        timeoutMs: current.timeoutSec * 1000,
        cases,
      },
      send,
    )
    activeRun = { runId, job }
    job.done
      .catch((e) => ({ ok: false, phase: 'prepare', error: 'INTERNAL', message: String((e && e.message) || e) }))
      .then((result) => {
        activeRun = null
        send({ type: 'done', result, problemId: request.problemId, fileName: request.fileName })
      })
    return { ok: true, runId }
  })

  // 앱이 끝날 때 돌고 있는 풀이 프로세스가 남지 않게 한다.
  app.on('will-quit', () => {
    if (activeRun) activeRun.job.stop()
    checkService.stop()
  })

  // 실행 중인 프로그램에 한 줄(또는 글자)을 보낸다. 최대 100KB. 입력 끝(EOF)은 run:endInput.
  ipcMain.handle('run:input', (_e, text) => {
    if (!activeRun || typeof text !== 'string' || text.length > 100 * 1024) return { ok: false }
    return { ok: activeRun.job.write(text) }
  })
  ipcMain.handle('run:endInput', () => {
    if (!activeRun) return { ok: false }
    return { ok: activeRun.job.endInput() }
  })

  ipcMain.handle('run:stop', () => {
    if (!activeRun) return { ok: false }
    activeRun.job.stop()
    return { ok: true }
  })

  ipcMain.handle('cases:list', (_e, problemId) => caseStore.list(problemId))
  ipcMain.handle('cases:save', (_e, problemId, item) => caseStore.save(problemId, item))
  ipcMain.handle('cases:remove', (_e, problemId, id) => caseStore.remove(problemId, id))

  // 지문: 앱 설정 폴더에만 저장한다(문제 폴더·저장소에는 쓰지 않는다).
  ipcMain.handle('statement:get', (_e, problemId) => statementStore.get(problemId))
  ipcMain.handle('statement:setText', (_e, problemId, text) => statementStore.setText(problemId, text))
  ipcMain.handle('statement:addImage', (_e, problemId, data) => {
    if (!(data instanceof ArrayBuffer) && !ArrayBuffer.isView(data)) return { ok: false, error: 'BAD_ARGUMENT' }
    const bytes = ArrayBuffer.isView(data) ? Buffer.from(data.buffer, data.byteOffset, data.byteLength) : Buffer.from(data)
    return statementStore.addImage(problemId, bytes)
  })
  // 저장된 지문 글에서 예시를 찾아 케이스 후보로 돌려준다(저장은 하지 않는다). kind 는 'function' 이면 함수 문제.
  ipcMain.handle('statement:examples', (_e, problemId, kind) => {
    const k = kind === 'function' ? 'function' : 'io'
    const found = extractExamples(statementStore.get(problemId).text, k)
    return { ok: true, candidates: markExisting(found.candidates, caseStore.list(problemId), k), skipped: found.skipped }
  })
  ipcMain.handle('statement:image', (_e, problemId, id) => statementStore.readImage(problemId, id))
  ipcMain.handle('statement:removeImage', (_e, problemId, id) => statementStore.removeImage(problemId, id))

  ipcMain.handle('tools:info', () => ({
    java: tools.java() ? tools.java().version : null,
    python: tools.python() ? tools.python().version : null,
    node: tools.node().version,
  }))

  ipcMain.handle('clipboard:write', (_e, text) => {
    if (typeof text !== 'string') return { ok: false }
    clipboard.writeText(text)
    return { ok: true }
  })

  // 문제 루트 폴더를 사용자가 고른다. 취소하면 아무것도 바꾸지 않는다.
  ipcMain.handle('settings:chooseRoot', async () => {
    const result = await dialog.showOpenDialog(getWindow(), {
      title: '문제 풀이 폴더 선택',
      properties: ['openDirectory'],
    })
    if (result.canceled || result.filePaths.length === 0) return { changed: false, settings: settings.get() }
    try {
      return { changed: true, settings: settings.set({ root: result.filePaths[0] }) }
    } catch (e) {
      return { changed: false, settings: settings.get(), message: e.message }
    }
  })
}

module.exports = { registerIpcHandlers }
