// Copyright (c) dendr000. MIT License.
// 가운데 편집 영역: 파일 탭, 저장 상태, 코드 전체 복사, 시작 코드로 되돌리기, 자동 저장, 외부 변경 감지.
// 글자는 textContent 로만 넣는다.
(function () {
  const LANGUAGE_KEY = 'academicrunner.language'
  const MONACO_LANGUAGE = { java: 'java', python: 'python', javascript: 'javascript', c: 'c', cpp: 'cpp', sql: 'sql' }
  const RENAME_JAVA_ONLY = '이름 바꾸기는 Java 만 됩니다. Ctrl+F2 로 같은 글자를 모두 고칠 수 있습니다'
  const STATE_TEXT = { clean: '저장됨', dirty: '저장 대기 중...', saving: '저장 중...', error: '저장 실패' }
  const POLL_MS = 1500
  const BACKUP_FAILED_TEXT = '이전 코드를 백업하지 못해 그대로 두었습니다'

  function el(tag, className, text) {
    const node = document.createElement(tag)
    if (className) node.className = className
    if (text !== undefined) node.textContent = text
    return node
  }

  function button(label, title, onClick) {
    const b = el('button', 'text-button', label)
    b.type = 'button'
    b.title = title
    b.addEventListener('click', onClick)
    return b
  }

  // options: { settings: 편집기 설정 저장소, footer: 편집기 아래에 붙일 요소(실행 패널), onOpened(problem, level, file): 파일을 열었을 때, onSaved(problem): 저장·되돌리기 직후, getInput(): 입력 탭의 글자 }
  function createEditorPane(container, api, options) {
    options = options || {}
    // 화면 부품
    const root = el('div', 'editor-pane')
    const header = el('div', 'editor-header')
    const titleEl = el('span', 'editor-title')
    const tabs = el('div', 'editor-tabs')
    const statusEl = el('span', 'editor-status')
    const banner = el('div', 'editor-banner')
    banner.hidden = true
    const host = el('div', 'editor-host')
    root.append(header, banner, host)
    if (options.footer) root.appendChild(options.footer)

    // 열려 있는 파일의 상태
    let monaco = null
    let editor = null
    let model = null
    const models = window.modelCache.createModelCache() // 최근 파일의 되돌리기 기록과 커서 자리
    let marks = null // 컴파일 오류 밑줄(compile-marks.js)
    let current = null // { problem, level, file }
    let baseMtime = 0 // 마지막으로 읽거나 저장했을 때의 파일 수정 시각
    let applying = false // 코드로 내용을 바꾸는 중(사용자 입력이 아님)
    let conflict = false
    let lastError = ''
    let statusTimer = null
    let pollTimer = null
    let openSerial = 0

    const saver = window.autosaver.createAutosaver({
      delay: 800,
      save: saveNow,
      onState: renderStatus,
    })

    // 지금 코드의 사본. 결과가 돌아왔을 때 그사이 코드가 바뀌었는지 비교하는 데 쓴다.
    function snapshot() {
      if (!current || !model) return null
      return { problemId: current.problem.id, fileName: current.file.name, language: current.file.language, code: model.getValue(), modelId: model.id, version: model.getVersionId() }
    }

    // 컴파일 오류를 밑줄로 보여 준다(빈 목록이면 지운다). 결과를 기다리는 사이 코드나 파일이 바뀌었으면 줄이 어긋나므로 하지 않는다.
    function showCompileErrors(snap, errors) {
      if (!model || !marks || model.id !== snap.modelId || model.getVersionId() !== snap.version) return
      marks.set(errors)
      live.done(snap)
    }

    const liveEnabled = () => Boolean(options.settings && options.settings.get().liveCheck)
    const live = window.liveCheck.createLiveCheck({
      snapshot,
      isEnabled: liveEnabled,
      isHidden: () => document.hidden,
      check: (snap) => api.checkCode({ problemId: snap.problemId, fileName: snap.fileName, source: snap.code, input: options.getInput ? options.getInput() : '' }),
      cancel: () => api.stopCheck(),
      apply: (snap, result) => showCompileErrors(snap, window.compileErrors.errorsOfResult(result, { language: snap.language, fileName: result.sourceName, code: snap.code })),
    })
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) live.changed()
    })

    function themeName() {
      return document.documentElement.getAttribute('data-theme') === 'dark' ? 'vs-dark' : 'vs'
    }

    function renderStatus(state) {
      if (state === 'error' && lastError) statusEl.textContent = lastError
      else statusEl.textContent = STATE_TEXT[state] || ''
      statusEl.dataset.state = state
    }

    function flash(message) {
      statusEl.textContent = message
      clearTimeout(statusTimer)
      statusTimer = setTimeout(() => renderStatus(saver.state), 2500)
    }

    // 커서 옆에 잠깐 띄우는 안내. 긴 글을 상태 칸에 쓰면 버튼이 다음 줄로 밀린다.
    function notice(message) {
      const bubble = editor && editor.getContribution('editor.contrib.messageController')
      if (!bubble) return flash(message)
      editor.focus()
      setTimeout(() => bubble.showMessage(message, editor.getPosition()), 0) // 이름 입력 칸이 닫힌 다음에 띄운다
    }

    function showBanner(message, actions) {
      banner.replaceChildren(el('span', 'banner-text', message))
      for (const [label, fn] of actions) banner.appendChild(button(label, label, fn))
      banner.hidden = false
    }

    function hideBanner() {
      banner.hidden = true
      banner.replaceChildren()
    }

    function setContent(text) {
      applying = true
      try {
        // 파일의 줄바꿈(CRLF/LF)을 그대로 유지한다. 모델의 줄바꿈이 다르면 내용이 달라져 보이고 저장 때 바뀐다.
        const eol = text.includes('\r\n') ? monaco.editor.EndOfLineSequence.CRLF : monaco.editor.EndOfLineSequence.LF
        model.pushStackElement() // 앞뒤의 입력과 따로 되돌아가게 한다
        model.setEOL(eol)
        model.pushEditOperations([], [{ range: model.getFullModelRange(), text }], () => null)
        model.pushStackElement()
      } finally {
        applying = false
      }
    }

    // 저장. false 를 돌려주면 자동 저장기가 '저장 실패' 로 본다.
    async function saveNow() {
      if (!current || !model || conflict) return !conflict
      const { problem, file } = current
      const result = await api.writeFile(problem.id, file.name, model.getValue(), baseMtime, false)
      if (!current || current.problem !== problem || current.file !== file) return true // 저장하는 사이 다른 파일로 옮김
      if (result.ok) {
        baseMtime = result.mtimeMs
        lastError = ''
        if (options.onSaved) options.onSaved(problem)
        return true
      }
      if (result.error === 'CONFLICT') {
        conflict = true
        lastError = '다른 프로그램이 파일을 바꿨습니다'
        showBanner('이 파일을 다른 프로그램(VS Code 등)이 바꿨습니다. 어느 쪽을 쓸까요?', [
          ['내 코드로 덮어쓰기', async () => { await overwrite() }],
          ['파일 내용 불러오기', discardMine],
        ])
        return false
      }
      lastError = result.error === 'FILE_NOT_FOUND' ? '파일이 없어 저장할 수 없습니다' : '저장 실패 (' + (result.error || '알 수 없음') + ')'
      return false
    }

    async function overwrite() {
      const { problem, file } = current
      const result = await api.writeFile(problem.id, file.name, model.getValue(), baseMtime, true)
      if (result.ok) {
        baseMtime = result.mtimeMs
        conflict = false
        lastError = ''
        if (options.onSaved) options.onSaved(problem)
        hideBanner()
        saver.reset()
        flash('덮어썼습니다(이전 내용은 백업함)')
      } else if (result.error === 'BACKUP_FAILED') {
        flash(BACKUP_FAILED_TEXT)
      } else {
        flash('덮어쓰기 실패 (' + (result.error || '알 수 없음') + ')')
      }
    }

    // 충돌 때 파일 쪽을 고름: 편집기에 있던 내 코드를 백업하고 파일 내용을 불러온다.
    async function discardMine() {
      const { problem, file } = current
      const backup = await api.backupCode(problem.id, file.name, model.getValue())
      if (!current || current.file !== file) return
      if (!backup.ok) {
        flash(BACKUP_FAILED_TEXT)
        return
      }
      await reloadFromDisk('파일 내용을 불러왔습니다(내 코드는 백업함)')
    }

    async function reloadFromDisk(message) {
      const { problem, file } = current
      const result = await api.readFile(problem.id, file.name)
      if (!result.ok) {
        flash('파일을 읽을 수 없습니다 (' + result.error + ')')
        return
      }
      setContent(result.content)
      baseMtime = result.mtimeMs
      conflict = false
      lastError = ''
      hideBanner()
      saver.reset()
      if (message) flash(message)
    }

    // 1.5초마다 파일이 밖에서 바뀌었는지 확인한다.
    async function poll() {
      if (!current || !model || conflict || saver.state === 'saving') return
      const { problem, file } = current
      const result = await api.statFile(problem.id, file.name)
      if (!result.ok || !current || current.file !== file || saver.state === 'saving' || conflict) return
      if (result.mtimeMs === baseMtime) return
      if (saver.state === 'clean') {
        await reloadFromDisk('다른 프로그램의 변경을 불러왔습니다')
      } else {
        conflict = true
        lastError = '다른 프로그램이 파일을 바꿨습니다'
        renderStatus(saver.state)
        showBanner('편집 중에 다른 프로그램(VS Code 등)이 이 파일을 바꿨습니다. 어느 쪽을 쓸까요?', [
          ['내 코드로 덮어쓰기', async () => { await overwrite() }],
          ['파일 내용 불러오기', discardMine],
        ])
      }
    }

    // 줄 앞 공백만 맞춘다. Ctrl+Z 한 번에 되돌아간다. 안전하게 할 수 없으면 바꾸지 않고 이유를 보여 준다.
    function reindent() {
      if (!current || !model) return
      const result = window.reindentLib.reindent(model.getValue(), current.file.language, model.getOptions().tabSize)
      if (!result.ok) {
        const where = result.line === undefined ? '' : `${result.line + 1}번째 줄의 `
        flash({
          LANGUAGE: '들여쓰기 정리는 Java·JavaScript·C·C++ 만 됩니다',
          BRACKET: where + '괄호 짝이 안 맞아 정리하지 않았습니다',
          UNCLOSED: where + '따옴표나 주석이 닫히지 않아 정리하지 않았습니다',
        }[result.reason] || '안전하게 정리할 수 없어 그대로 두었습니다')
        return
      }
      if (result.edits.length > 0) {
        editor.pushUndoStop()
        editor.executeEdits('reindent', result.edits.map((e) => ({ range: new monaco.Range(e.line + 1, 1, e.line + 1, e.length + 1), text: e.text })))
        editor.pushUndoStop()
      }
      editor.focus()
      flash(result.edits.length > 0 ? `들여쓰기를 맞췄습니다 (${result.edits.length}줄)` : '들여쓰기가 이미 맞습니다')
    }

    // 계산한 편집들을 되돌리기 한 번으로 넣고 커서를 옮긴다. result: { edits: [{ from, to, text }], cursor }
    function putEdits(result) {
      const at = (offset) => model.getPositionAt(offset)
      editor.pushUndoStop()
      editor.executeEdits('java', result.edits.map((e) => ({ range: monaco.Range.fromPositions(at(e.from), at(e.to)), text: e.text })))
      editor.pushUndoStop()
      editor.setPosition(at(result.cursor))
      editor.revealPositionInCenterIfOutsideViewport(at(result.cursor))
    }

    // 변수로 빼기: 고른 식을 앞 줄의 새 변수로 옮기고, 이름을 바로 고칠 수 있게 이름 바꾸기 칸을 연다.
    function extractVariable() {
      if (!current || !model) return
      if (current.file.language !== 'java') return notice('이 기능은 Java 에서만 됩니다')
      const picked = editor.getSelection()
      const result = window.javaExtract.extractAt(model.getValue(), model.getOffsetAt(picked.getStartPosition()), model.getOffsetAt(picked.getEndPosition()))
      if (!result.ok) return notice(result.reason)
      putEdits(result)
      editor.focus()
      editor.trigger('menu', 'editor.action.rename', null)
    }

    // 코드 만들기: 커서가 든 클래스에 넣을 것을 고르게 하고 넣는다.
    async function generate() {
      if (!current || !model) return
      if (current.file.language !== 'java') return notice('이 기능은 Java 에서만 됩니다')
      const target = model
      const place = () => [target.getValue(), target.getOffsetAt(editor.getPosition())]
      const choices = window.javaGenerate.choicesAt(...place())
      if (!choices.ok) return notice(choices.reason)
      if (choices.items.length === 0) return notice(`${choices.className} 클래스에는 더 만들 것이 없습니다`)
      const id = await window.generateDialog.open(`${choices.className} 클래스에 코드 만들기`, choices.items)
      if (model !== target) return
      editor.focus()
      if (!id) return
      const result = window.javaGenerate.generateAt(...place(), id, target.getOptions().tabSize)
      if (!result.ok) return notice(result.reason)
      putEdits(result)
      flash(`코드를 넣었습니다: ${result.label}`)
    }

    async function copyAll() {
      if (!model) return
      const text = model.getValue()
      const result = await api.copyText(text)
      flash(result.ok ? `전체 복사됨 (${model.getLineCount()}줄)` : '복사 실패')
    }

    async function restore() {
      if (!current || !model) return
      const { problem, file } = current
      const agreed = await window.confirmDialog.open({
        title: '시작 코드로 되돌릴까요?',
        message: '지금 작성한 코드는 백업해 두고 파일을 시작 코드로 바꿉니다. 백업은 메뉴 파일 > "코드 백업 폴더 열기"에서 찾을 수 있습니다.',
        confirmLabel: '되돌리기',
        cancelLabel: '취소',
      })
      if (!agreed || !current || current.file !== file) return
      await saver.flush() // 진행 중인 저장이 되돌린 파일을 다시 덮지 않게 끝낸다
      if (!current || current.file !== file) return
      const result = await api.restoreOriginal(problem.id, file.name, model.getValue())
      if (!current || current.file !== file) return
      if (result.error === 'BACKUP_FAILED') {
        flash(BACKUP_FAILED_TEXT)
        return
      }
      if (!result.ok) {
        flash(result.error === 'ORIGINAL_NOT_FOUND' ? '시작 코드(original)를 찾을 수 없습니다' : '되돌리기 실패 (' + result.error + ')')
        return
      }
      setContent(result.content)
      baseMtime = result.mtimeMs
      conflict = false
      lastError = ''
      if (options.onSaved) options.onSaved(problem)
      hideBanner()
      saver.reset()
      flash('시작 코드로 되돌렸습니다(이전 코드는 백업함)')
    }

    async function ensureEditor() {
      if (editor) return true
      try {
        monaco = await window.loadMonaco()
      } catch (e) {
        host.replaceChildren(el('p', 'list-empty', e.message))
        return false
      }
      const importEditsFor = window.javaEditorFeatures.createImportEdits(monaco, () => Boolean(options.settings && options.settings.get().autoImport))
      window.registerSnippets(monaco, importEditsFor)
      const isChainOn = () => !options.settings || options.settings.get().chainCompletion
      window.registerMemberCompletion(monaco, importEditsFor, isChainOn)
      window.registerJavaSignatureHelp(monaco, isChainOn)
      window.javaQuickFix.registerQuickFix(monaco)
      window.registerJavaNavigation(monaco, notice)
      window.javaEditorFeatures.registerParamHints(monaco)
      editor = monaco.editor.create(host, {
        theme: themeName(),
        automaticLayout: true,
        fontFamily: "D2Coding, Consolas, 'Malgun Gothic', monospace",
        ...(options.settings ? window.editorSettingsLib.toMonacoOptions(options.settings.get()) : { fontSize: 14, tabSize: 4, minimap: { enabled: false } }),
        scrollBeyondLastLine: false,
        mouseWheelZoom: false, // 기본 확대는 한 칸에 크게 뛰고 저장도 안 되어 직접 처리한다(아래 Ctrl + 휠)
        renderWhitespace: 'none',
        snippetSuggestions: 'inline', // 단축 입력은 다른 제안과 섞어 정렬한다(변수가 먼저, 아래 sortText 참고)
        wordBasedSuggestions: 'off', // 같은 파일 이름 제안은 member-completion.js 가 직접 한다
        suggestSelection: 'first', // 최근에 고른 항목을 먼저 고르지 않고 항상 맨 위 제안을 고른다
        tabCompletion: 'on', // 단축 입력을 친 뒤 Tab 으로 펼침
        detectIndentation: false, // 파일 내용에서 탭 칸 수를 짐작하지 않고 설정값을 쓴다
      })
      // 다른 언어에는 이름 바꾸기가 없어 F2 가 반응하지 않으므로 대신 쓸 방법을 알린다.
      editor.addCommand(monaco.KeyCode.F2, () => notice(RENAME_JAVA_ONLY), "editorLangId != 'java'")
      let diagnostics = null
      marks = window.createCompileMarks(monaco, editor, () => diagnostics.refresh())
      diagnostics = window.javaEditorFeatures.attachDiagnostics(monaco, editor, marks.hasErrorAt)
      // Java: List< 처럼 타입 뒤에 < 를 치면 > 를 자동으로 닫고, 이미 있는 > 를 치면 덮어쓴다.
      editor.onDidType((text) => {
        if (!current || current.file.language !== 'java') return
        const pos = editor.getPosition()
        const m = editor.getModel()
        if (text === '<') {
          const line = m.getLineContent(pos.lineNumber)
          if (window.newCompletion.shouldCloseAngle(line.slice(0, pos.column - 1))) {
            editor.executeEdits('angle', [{ range: { startLineNumber: pos.lineNumber, endLineNumber: pos.lineNumber, startColumn: pos.column, endColumn: pos.column }, text: '>' }])
            editor.setPosition(pos)
          }
        } else if (text === '>') {
          const next = m.getValueInRange({ startLineNumber: pos.lineNumber, endLineNumber: pos.lineNumber, startColumn: pos.column, endColumn: pos.column + 1 })
          const prev = m.getValueInRange({ startLineNumber: pos.lineNumber, endLineNumber: pos.lineNumber, startColumn: pos.column - 2, endColumn: pos.column - 1 })
          // 방금 친 > 앞이 < 가 아니고 바로 뒤에 > 가 있으면, 자동으로 넣어 둔 > 를 덮어쓴 것으로 본다.
          if (next === '>' && prev !== '<') {
            editor.executeEdits('angle', [{ range: { startLineNumber: pos.lineNumber, endLineNumber: pos.lineNumber, startColumn: pos.column, endColumn: pos.column + 1 }, text: '' }])
          }
        }
      })
      // Ctrl + 휠: 휠 한 칸에 글자 크기 1씩. 설정에 저장되어 껐다 켜도 유지된다.
      let wheelAcc = 0
      host.addEventListener(
        'wheel',
        (ev) => {
          if (!ev.ctrlKey) return
          ev.preventDefault()
          wheelAcc += ev.deltaY
          if (Math.abs(wheelAcc) < 50) return // 정밀 휠이 잘게 나눠 보내는 값은 모아서 쓴다
          const step = wheelAcc < 0 ? 1 : -1
          wheelAcc = 0
          const size = Math.min(40, Math.max(8, editor.getOption(monaco.editor.EditorOption.fontSize) + step))
          editor.updateOptions({ fontSize: size })
          if (options.settings) options.settings.set({ fontSize: size })
        },
        { passive: false, capture: true }, // 편집기 안쪽이 이벤트를 막기 전에 받는다
      )
      if (options.settings) {
        // 설정 창에서 바꾼 값을 바로 적용하고, Ctrl + 휠로 바뀐 글자 크기도 저장한다.
        let wasLive = liveEnabled()
        options.settings.onChange((v) => {
          editor.updateOptions(window.editorSettingsLib.toMonacoOptions(v))
          if (v.liveCheck === wasLive) return
          wasLive = v.liveCheck
          if (!wasLive) marks.set([]) // 끄면 자동으로 그은 밑줄을 지운다
          live.recheck()
        })
        editor.onDidChangeConfiguration((e) => {
          if (!e.hasChanged(monaco.editor.EditorOption.fontSize)) return
          const size = editor.getOption(monaco.editor.EditorOption.fontSize)
          if (size !== options.settings.get().fontSize) options.settings.set({ fontSize: size })
        })
      }
      new MutationObserver(() => monaco.editor.setTheme(themeName())).observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['data-theme'],
      })
      pollTimer = setInterval(poll, POLL_MS)
      return true
    }

    function renderHeader() {
      header.replaceChildren()
      const { problem, level, file } = current
      titleEl.textContent = `${level.name} ${String(problem.number).padStart(2, '0')}. ${problem.title}`
      tabs.replaceChildren()
      for (const f of problem.files) {
        const tab = el('button', 'editor-tab' + (f === file ? ' active' : ''), f.name)
        tab.type = 'button'
        tab.addEventListener('click', () => { if (f !== current.file) openFile(problem, level, f) })
        tabs.appendChild(tab)
      }
      header.append(
        titleEl,
        tabs,
        el('span', 'spacer'),
        statusEl,
        ...(options.onCheck ? [button('제출 전 점검', '컴파일·시험 케이스·흔한 실수를 점검한 뒤 복사합니다', options.onCheck)] : []),
        button('전체 복사', '코드 전체를 클립보드에 복사합니다 (사이트에 붙여 넣기용)', copyAll),
        button('시작 코드로', '사이트 시작 코드로 되돌립니다', restore),
      )
    }

    // 현재 파일의 변경을 저장하고 다른 파일을 연다. 저장에 실패하면 이동을 취소할지 묻고 false 를 돌려준다.
    function preferredLanguage() {
      try {
        return localStorage.getItem(LANGUAGE_KEY) || 'java'
      } catch {
        return 'java'
      }
    }

    // 저장을 시도한 뒤에도 저장하지 못한 코드가 있으면 그 이유, 없으면 ''.
    function unsavedReason() {
      if (conflict) return '다른 프로그램이 같은 파일을 바꿔서 저장하지 않았습니다'
      if (saver.state === 'error') return lastError || '파일에 저장하지 못했습니다'
      return ''
    }

    // 전에 연 파일이면 그때의 모델(되돌리기 기록)과 커서 자리를 다시 쓴다. 그사이 파일이 바뀌었으면 파일 내용을 넣는다.
    function attachModel(problem, file, content) {
      if (model) {
        model.pushStackElement() // 돌아와서 치는 글자가 지금까지의 입력과 한 덩어리로 되돌아가지 않게 한다
        models.saveView(model, editor.saveViewState())
      }
      const key = problem.id + '\n' + file.name
      const kept = models.use(key)
      if (kept) {
        model = kept.model
        if (!window.modelCache.sameAsFile(model.getValue(), content)) setContent(content)
      } else {
        model = monaco.editor.createModel(content, MONACO_LANGUAGE[file.language] || 'plaintext')
        model.onDidChangeContent(() => {
          if (!applying) saver.changed()
          live.changed()
        })
        models.add(key, model)
      }
      editor.setModel(model)
      if (kept && kept.view) editor.restoreViewState(kept.view)
      models.trim() // 새 모델을 붙인 뒤에 옛 모델을 버린다(붙은 채로 버리면 편집기 내부에서 취소 오류가 난다)
    }

    async function openFile(problem, level, file) {
      try {
        localStorage.setItem(LANGUAGE_KEY, file.language)
      } catch {
        // 저장하지 못해도 열기는 계속한다.
      }
      const serial = ++openSerial
      if (current && model) {
        await saver.flush()
        if (serial !== openSerial) return false
        const reason = unsavedReason()
        if (reason) {
          if (window.confirmDialog.isOpen()) return false
          const agreed = await window.confirmDialog.askDiscard(reason, '저장하지 않고 옮기기')
          if (!agreed || serial !== openSerial) return false
        }
      }
      container.replaceChildren(root)
      if (!(await ensureEditor())) return true
      const result = await api.readFile(problem.id, file.name)
      if (serial !== openSerial) return true
      if (!result.ok) {
        current = null
        container.replaceChildren(el('p', 'list-empty', '파일을 읽을 수 없습니다 (' + result.error + ')'))
        return true
      }
      attachModel(problem, file, result.content)
      current = { problem, level, file }
      baseMtime = result.mtimeMs
      conflict = false
      lastError = ''
      hideBanner()
      saver.reset()
      renderHeader()
      editor.focus()
      if (options.onOpened) options.onOpened(problem, level, file)
      live.opened()
      return true
    }

    return {
      // 문제를 연다. 첫 파일(입출력이면 Main)을 보여 준다. false 면 사용자가 이동을 취소한 것이다.
      async open(problem, level) {
        if (problem.files.length === 0) {
          if (current && model) await saver.flush()
          current = null
          container.replaceChildren(el('p', 'list-empty', '이 문제 폴더에는 풀이 파일이 없습니다.'))
          return true
        }
        // 언어별 파일이 여럿이면 마지막에 고른 언어를 먼저 연다(없으면 Java, 그것도 없으면 첫 파일).
        const want = preferredLanguage()
        return openFile(problem, level, problem.files.find((x) => x.language === want) || problem.files.find((x) => x.language === 'java') || problem.files[0])
      },
      flush: () => saver.flush(),
      snapshot,
      showCompileErrors,
      // 그 파일이 열려 있으면 해당 자리로 커서를 옮긴다. 열려 있지 않으면 false.
      goTo(snapshot, line, column) {
        if (!current || !model || current.problem.id !== snapshot.problemId || current.file.name !== snapshot.fileName) return false
        const position = model.validatePosition({ lineNumber: line, column })
        editor.setPosition(position)
        editor.revealPositionInCenterIfOutsideViewport(position)
        editor.focus()
        return true
      },
      // 편집기의 현재 코드 전체(저장 여부와 상관없이 화면에 보이는 그대로)
      getText: () => (model ? model.getValue() : ''),
      // 메뉴에서 편집기 기본 기능을 부른다(실행 취소, 찾기 등). name: Monaco 동작 id
      trigger(name) {
        if (!editor) return
        editor.focus()
        editor.trigger('menu', name, null)
      },
      // Java 에서만 되는 편집기 기능을 메뉴에서 부른다. 다른 언어면 안 되는 이유를 보여 준다.
      triggerJava(name) {
        if (current && current.file.language !== 'java') notice(name === 'editor.action.rename' ? RENAME_JAVA_ONLY : '이 기능은 Java 에서만 됩니다')
        else this.trigger(name)
      },
      // 글자 크기: delta 만큼 키우거나(양수) 줄이고(음수), 0 이면 기본(14)으로. 8~40 으로 제한한다.
      changeFontSize(delta) {
        if (!editor) return
        const size = delta === 0 ? 14 : Math.min(40, Math.max(8, editor.getOption(monaco.editor.EditorOption.fontSize) + delta))
        editor.updateOptions({ fontSize: size })
        if (options.settings) options.settings.set({ fontSize: size })
      },
      // 지금 열려 있는 파일. 실행 패널이 무엇을 실행할지 알아내는 데 쓴다.
      currentFile: () => (current ? { problem: current.problem, level: current.level, file: current.file } : null),
      // 떠나기 전 저장: 저장하지 못한 코드가 있으면 ok 가 false 이고 reason 에 이유가 있다.
      async saveBeforeLeave() {
        if (!current || !model) return { ok: true }
        await saver.flush()
        const reason = unsavedReason()
        return reason ? { ok: false, reason } : { ok: true }
      },
      // 실행해도 되는 상태인가: 저장하지 못한 변경이나 충돌이 있으면 디스크의 옛 파일을 실행하게 되므로 막는다.
      async prepareRun() {
        if (!current) return { ok: false, reason: '열려 있는 파일이 없습니다' }
        await saver.flush()
        if (conflict) return { ok: false, reason: '다른 프로그램이 파일을 바꿔 저장하지 못했습니다. 위 안내에서 먼저 선택하세요' }
        if (saver.state === 'error') return { ok: false, reason: lastError || '저장하지 못해 실행하지 않습니다' }
        return { ok: true }
      },
      // 열려 있던 파일을 닫는다(저장은 하지 않음). 문제 폴더가 바뀌었을 때 옛 파일이 새 폴더에 저장되지 않게 한다.
      discard() {
        openSerial++
        saver.reset()
        current = null
        conflict = false
        lastError = ''
        hideBanner()
        if (model) {
          if (editor) editor.setModel(null)
          model = null
        }
        models.clear() // 다른 폴더의 같은 번호 문제와 섞이지 않게 한다
      },
      copyAll,
      reindent,
      generate,
      extractVariable,
      restore,
      get isOpen() {
        return current !== null
      },
      dispose() {
        clearInterval(pollTimer)
      },
    }
  }

  window.createEditorPane = createEditorPane
})()
