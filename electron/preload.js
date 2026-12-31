// Copyright (c) dendr000. MIT License.
const { contextBridge, ipcRenderer } = require('electron')

// 화면(렌더러)에는 필요한 함수만 노출한다. Node 의 나머지 기능은 보이지 않는다.
contextBridge.exposeInMainWorld('runnerApi', {
  getAppInfo: () => ipcRenderer.invoke('app:info'),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setTimeoutSec: (sec) => ipcRenderer.invoke('settings:setTimeout', sec),
  // 저장 파일에 문제가 있으면 알릴 문구 목록(없으면 빈 배열)
  getStorageNotices: () => ipcRenderer.invoke('storage:notices'),
  getMobileStatus: () => ipcRenderer.invoke('mobile:status'),
  setMobileEnabled: (on) => ipcRenderer.invoke('mobile:setEnabled', on === true),
  regenerateMobileToken: () => ipcRenderer.invoke('mobile:regenerate'),
  chooseRoot: () => ipcRenderer.invoke('settings:chooseRoot'),
  scanProblems: () => ipcRenderer.invoke('problems:scan'),
  getProgressAll: () => ipcRenderer.invoke('problems:progressAll'),
  getProgressOne: (problemId) => ipcRenderer.invoke('problems:progressOne', problemId),
  readFile: (problemId, fileName) => ipcRenderer.invoke('files:read', problemId, fileName),
  statFile: (problemId, fileName) => ipcRenderer.invoke('files:stat', problemId, fileName),
  writeFile: (problemId, fileName, content, baseMtimeMs, force) =>
    ipcRenderer.invoke('files:write', problemId, fileName, content, baseMtimeMs, force === true),
  // unsaved: 편집기의 지금 코드. 덮어쓰기 전에 파일 내용과 함께 백업한다.
  restoreOriginal: (problemId, fileName, unsaved) => ipcRenderer.invoke('files:restoreOriginal', problemId, fileName, unsaved),
  backupCode: (problemId, fileName, text) => ipcRenderer.invoke('files:backupCode', problemId, fileName, text),
  openCodeBackups: () => ipcRenderer.invoke('files:openBackups'),
  // request.useCases 가 true 면 저장된 케이스를 전부(또는 caseIds 만) 실행한다.
  startRun: (request) => ipcRenderer.invoke('run:start', request),
  // 자동 컴파일 점검(실행하지 않음). request: { problemId, fileName, source, input }
  checkCode: (request) => ipcRenderer.invoke('check:start', request),
  stopCheck: () => ipcRenderer.invoke('check:stop'),
  listCases: (problemId) => ipcRenderer.invoke('cases:list', problemId),
  saveCase: (problemId, item) => ipcRenderer.invoke('cases:save', problemId, item),
  removeCase: (problemId, id) => ipcRenderer.invoke('cases:remove', problemId, id),
  getStatement: (problemId) => ipcRenderer.invoke('statement:get', problemId),
  setStatementText: (problemId, text) => ipcRenderer.invoke('statement:setText', problemId, text),
  addStatementImage: (problemId, data) => ipcRenderer.invoke('statement:addImage', problemId, data),
  getStatementExamples: (problemId, kind) => ipcRenderer.invoke('statement:examples', problemId, kind),
  getStatementImage: (problemId, id) => ipcRenderer.invoke('statement:image', problemId, id),
  removeStatementImage: (problemId, id) => ipcRenderer.invoke('statement:removeImage', problemId, id),
  stopRun: () => ipcRenderer.invoke('run:stop'),
  sendRunInput: (text) => ipcRenderer.invoke('run:input', text),
  endRunInput: () => ipcRenderer.invoke('run:endInput'),
  listSqlPresets: () => ipcRenderer.invoke('sqlPresets:list'),
  saveSqlPreset: (id, sql) => ipcRenderer.invoke('sqlPresets:save', id, sql),
  resetSqlPreset: (id) => ipcRenderer.invoke('sqlPresets:reset', id),
  addSqlPreset: (id, sql) => ipcRenderer.invoke('sqlPresets:add', id, sql),
  removeSqlPreset: (id) => ipcRenderer.invoke('sqlPresets:remove', id),
  inspectSqlTables: (problemId, fileName, input) => ipcRenderer.invoke('sqlTables:inspect', problemId, fileName, input),
  getToolInfo: () => ipcRenderer.invoke('tools:info'),
  // 실행 중 출력과 종료 결과가 온다. 해제 함수를 돌려준다.
  onRunEvent: (callback) => {
    const listener = (_event, payload) => callback(payload)
    ipcRenderer.on('run:event', listener)
    return () => ipcRenderer.removeListener('run:event', listener)
  },
  // 창을 닫기 전에 메인 프로세스가 부른다. 저장을 마쳤으면 closeReady(), 사용자에게 묻는 동안은 closeHold() 로 알린다.
  onBeforeClose: (callback) => ipcRenderer.on('app:before-close', () => callback()),
  closeReady: () => ipcRenderer.send('app:close-ready'),
  closeHold: () => ipcRenderer.send('app:close-hold'),
  copyText: (text) => ipcRenderer.invoke('clipboard:write', text),
})
