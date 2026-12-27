// Copyright (c) dendr000. MIT License.
const { app, BrowserWindow, nativeTheme, ipcMain, Menu } = require('electron')
const path = require('node:path')
const { registerIpcHandlers } = require('./ipc-handlers')
const { createCloseGuard } = require('./core/close-guard')
const { migrateUserData } = require('./core/migrate-user-data')

const APP_ID = 'com.puliteo.app'

// 작업 표시줄 그룹·고정의 정체성. 창을 만들기 전에 호출해야 한다. package.json 의 appId 와 같은 값.
app.setName('Puliteo')
app.setAppUserModelId(APP_ID)

// 옛 이름(AcademicRunner)의 설정 폴더에 있던 설정·통과 기록을 새 폴더로 한 번 가져온다. 실패해도 앱은 켜진다.
try {
  migrateUserData(app.getPath('appData'), app.getPath('userData'))
} catch {
  // 가져오기를 못 해도 새 설정으로 시작한다.
}

// 두 번 실행되어 아이콘이 둘 생기는 것을 막는다.
const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
}

let mainWindow = null

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 960,
    minHeight: 600,
    title: '풀이터',
    // 첫 화면이 번쩍이지 않도록 시스템 테마에 맞는 배경색을 미리 준다.
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#1b1e24' : '#f6f7f9',
    // 개발 모드(electron .)에서도 앱 아이콘이 보이게 한다. 패키징된 exe 는 exe 안의 아이콘을 쓴다.
    icon: path.join(__dirname, '..', 'build', 'icon.ico'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })
  mainWindow.setMenuBarVisibility(false)
  mainWindow.loadFile(path.join(__dirname, '..', 'src', 'index.html'))
  // 닫기 전에 화면이 저장하고, 저장하지 못한 코드가 있으면 사용자에게 묻는다(close-guard.js).
  const guard = createCloseGuard({
    ask: () => mainWindow.webContents.send('app:before-close'),
    close: () => {
      if (mainWindow) mainWindow.close()
    },
  })
  mainWindow.on('close', guard.onClose)
  ipcMain.on('app:close-ready', guard.approve)
  ipcMain.on('app:close-hold', guard.hold)
  mainWindow.on('closed', () => {
    guard.dispose()
    mainWindow = null
  })
}

// 화면이 부를 수 있는 기능은 허용 목록 IPC 로만 등록한다.
if (gotLock) registerIpcHandlers(() => mainWindow, APP_ID)

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.focus()
  }
})

if (gotLock) {
  // 메뉴는 화면 안의 메뉴바(src/ui/menubar.js)가 맡는다. 기본 메뉴를 두면 Ctrl+R(새로고침)·개발자 도구 키가 살아 있다.
  Menu.setApplicationMenu(null)
  app.whenReady().then(createWindow)
}

app.on('window-all-closed', () => {
  app.quit()
})
