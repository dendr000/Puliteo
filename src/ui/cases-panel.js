// Copyright (c) dendr000. MIT License.
// 실행 패널의 "케이스" 탭: 문제별 시험 케이스(입력, 기대 출력)를 만들고 고치고, 전부 실행해 통과/실패를 본다.
// 글자는 textContent 로만 넣는다.
(function () {
  const SAVE_DELAY_MS = 800
  const STATUS_TEXT = {
    pass: '통과',
    fail: '실패',
    'no-expected': '기대값 없음',
    timeout: '시간 초과',
    error: '오류',
    truncated: '출력 초과',
    stopped: '중지',
    skipped: '건너뜀',
  }

  const ERROR_TEXT = {
    TEXT_TOO_LONG: '입력과 기대 출력은 각각 100KB 까지',
    NAME_TOO_LONG: '이름은 80자까지',
    NOT_FOUND: '이미 지워진 케이스',
  }

  function el(tag, className, text) {
    const node = document.createElement(tag)
    if (className) node.className = className
    if (text !== undefined) node.textContent = text
    return node
  }

  // api: window.runnerApi, hooks: { currentFile(), prepareRun(), onStatus(text, kind) }
  function createCasesPanel(api, hooks) {
    const root = el('div', 'cases-panel')
    const side = el('div', 'cases-side')
    const toolbar = el('div', 'cases-toolbar')
    const addButton = el('button', 'text-button', '케이스 추가')
    const runAllButton = el('button', 'text-button primary', '전부 실행')
    const runAllHint = el('span', 'hint')
    runAllButton.appendChild(runAllHint)
    const refreshRunAllHint = () => {
      const chord = window.keymap.get('runCases')
      const text = chord ? '(' + window.keymapLib.displayChord(chord) + ')' : ''
      runAllHint.textContent = text ? ' ' + text : ''
      runAllButton.title = text ? '전부 실행 ' + text : '전부 실행'
    }
    refreshRunAllHint()
    window.keymap.onChange(refreshRunAllHint)
    for (const b of [addButton, runAllButton]) b.type = 'button'
    const summary = el('span', 'cases-summary')
    toolbar.append(addButton, runAllButton, summary)
    const listEl = el('ul', 'cases-list')
    side.append(toolbar, listEl)

    const form = el('div', 'cases-form')
    const nameInput = el('input', 'cases-name')
    nameInput.type = 'text'
    nameInput.maxLength = 80
    nameInput.placeholder = '케이스 이름'
    nameInput.setAttribute('aria-label', '케이스 이름')
    const inputArea = el('textarea', 'cases-text')
    inputArea.placeholder = '입력'
    inputArea.spellcheck = false
    inputArea.setAttribute('aria-label', '케이스 입력')
    const expectedArea = el('textarea', 'cases-text')
    expectedArea.placeholder = '기대 출력 (줄 끝 공백과 끝의 빈 줄은 무시하고 비교)'
    expectedArea.spellcheck = false
    expectedArea.setAttribute('aria-label', '기대 출력')
    const formBar = el('div', 'cases-form-bar')
    const saveButton = el('button', 'text-button', '저장')
    const deleteButton = el('button', 'text-button', '삭제')
    for (const b of [saveButton, deleteButton]) b.type = 'button'
    const formStatus = el('span', 'cases-form-status')
    formBar.append(saveButton, deleteButton, formStatus)
    const resultBox = el('pre', 'cases-result')
    resultBox.hidden = true
    form.append(nameInput, inputArea, expectedArea, formBar, resultBox)
    form.hidden = true

    root.append(side, form)

    let problemId = null
    let isFunction = false
    let cases = []
    let selectedId = null
    let results = new Map() // 케이스 id -> 결과
    let activeRunId = null
    let running = false
    let notice = '' // 케이스 파일을 못 읽었을 때의 안내
    let unsubscribe = null

    let lastError = ''
    let saving = false
    let runCode = null // 케이스를 실행한 코드의 사본(컴파일 오류의 줄 번호를 맞추는 데 쓴다)
    let runProblem = null // 케이스를 실행 중인 문제. 실행 중에 다른 문제로 옮길 수 있다
    const editedDuringRun = new Set() // 실행 중에 고친 케이스: 돌아온 결과는 고치기 전 것이다

    // 칸을 고치면 자동으로 저장한다. 저장한 뒤에도 칸은 다시 채우지 않는다(커서가 튀지 않게).
    const saver = window.autosaver.createAutosaver({
      delay: SAVE_DELAY_MS,
      async save() {
        const target = problemId
        const id = selectedId
        if (!target || !id) return true
        lastError = '케이스를 저장하지 못했습니다'
        const r = await api.saveCase(target, { id, name: nameInput.value, input: inputArea.value, expected: expectedArea.value })
        if (!r.ok) {
          lastError = r.message || '케이스를 저장하지 못했습니다 (' + (ERROR_TEXT[r.error] || r.error) + ')'
          return false
        }
        if (target === problemId) applySaved(r.case)
        return true
      },
      onState(state) {
        if (state === 'dirty') setFormStatus('저장 대기 중...')
        else if (state === 'error') setFormStatus(lastError)
        else if (state === 'clean' && saving) setFormStatus('저장됨')
        saving = state === 'saving'
      },
    })

    // 저장된 내용을 목록에 반영한다. 이전 결과는 내용이 바뀌었으니 '고치기 전 결과'로만 남긴다.
    function applySaved(saved) {
      const index = cases.findIndex((c) => c.id === saved.id)
      if (index < 0) return
      const renamed = cases[index].name !== saved.name
      cases[index] = saved
      if (running) editedDuringRun.add(saved.id)
      const old = results.get(saved.id)
      const outdated = Boolean(old) && !old.stale
      if (outdated) {
        results.set(saved.id, { ...old, stale: true })
        if (saved.id === selectedId) renderResult()
        renderSummary()
      }
      if (renamed || outdated) renderList()
    }

    function setRunning(value) {
      running = value
      runAllButton.disabled = value
      hooks.onRunningChange()
    }

    function addResult(id, result) {
      results.set(id, editedDuringRun.has(id) ? { ...result, stale: true } : result)
    }

    // 칸의 내용을 다른 것으로 바꾸기 전에 부른다. false 면 사용자가 남기로 한 것이다.
    async function leaveForm() {
      await saver.flush()
      if (saver.state !== 'error') return true
      if (window.confirmDialog.isOpen()) return false
      return window.confirmDialog.askDiscard(lastError, '저장하지 않고 옮기기')
    }

    function setFormStatus(text) {
      formStatus.textContent = text
    }

    function renderList() {
      listEl.replaceChildren()
      if (cases.length === 0) {
        listEl.appendChild(el('li', 'cases-empty', notice || (problemId ? '저장된 케이스가 없습니다. "케이스 추가" 또는 실행 뒤 "케이스로 저장" 을 누르세요.' : '문제를 먼저 고르세요.')))
        return
      }
      for (const c of cases) {
        const li = el('li', 'cases-item' + (c.id === selectedId ? ' selected' : ''))
        const btn = el('button', 'cases-item-button')
        btn.type = 'button'
        btn.appendChild(el('span', 'cases-item-name', c.name))
        const r = results.get(c.id)
        if (r && !r.stale) {
          const badge = el('span', 'cases-badge', STATUS_TEXT[r.status] || r.status)
          badge.dataset.status = r.status
          btn.appendChild(badge)
        }
        btn.addEventListener('click', () => select(c.id))
        li.appendChild(btn)
        listEl.appendChild(li)
      }
    }

    function renderResult() {
      const r = selectedId ? results.get(selectedId) : null
      resultBox.replaceChildren()
      if (!r) {
        resultBox.hidden = true
        return
      }
      resultBox.hidden = false
      if (r.stale) resultBox.appendChild(el('span', 'out-note', '고치기 전 결과: '))
      const head = el('span', r.status === 'pass' ? 'out-note-ok' : r.status === 'no-expected' ? 'out-note' : 'out-note-fail', `${STATUS_TEXT[r.status] || r.status}`)
      resultBox.appendChild(head)
      if (typeof r.durationMs === 'number') resultBox.appendChild(el('span', 'out-note', `  ${window.runSummary.formatMs(r.durationMs)}\n`))
      else resultBox.appendChild(document.createTextNode('\n'))
      if (r.status === 'fail' && r.diff && r.diff.value) {
        if (r.diff.error === 'BAD_EXPECTED') resultBox.appendChild(el('span', 'out-err', '기대 반환값이 올바른 JSON 이 아닙니다 (예: 55, "abc", [1,2], true)\n'))
        else if (r.diff.error === 'BAD_ACTUAL') resultBox.appendChild(el('span', 'out-err', '실제 반환값을 읽지 못했습니다: ' + r.diff.actual + '\n'))
        else resultBox.appendChild(el('span', 'out-note', '반환값이 다릅니다\n'))
        if (r.diff.error !== 'BAD_EXPECTED') resultBox.appendChild(el('span', 'out-std', '기대: ' + r.diff.expected + '\n'))
        resultBox.appendChild(el('span', 'out-err', '실제: ' + r.diff.actual + '\n'))
      } else if (r.status === 'fail' && r.diff) {
        resultBox.appendChild(el('span', 'out-note', `${r.diff.line}번째 줄이 다릅니다\n`))
        resultBox.appendChild(el('span', 'out-std', '기대: ' + (r.diff.expected === null ? '(줄 없음)' : r.diff.expected) + '\n'))
        resultBox.appendChild(el('span', 'out-err', '실제: ' + (r.diff.actual === null ? '(줄 없음)' : r.diff.actual) + '\n'))
      }
      if (r.message) resultBox.appendChild(el('span', 'out-err', r.message + '\n'))
      if (r.stdout && r.status !== 'pass' && !(r.diff && r.diff.value)) resultBox.appendChild(el('span', 'out-note', '\n--- 실제 출력 ---\n' + r.stdout))
      if (r.stderr) resultBox.appendChild(el('span', 'out-err', '\n--- 오류 출력 ---\n' + r.stderr))
    }

    function fillForm(c) {
      saver.reset()
      nameInput.value = c ? c.name : ''
      inputArea.value = c ? c.input : ''
      expectedArea.value = c ? c.expected : ''
      form.hidden = !c
      setFormStatus('')
      renderResult()
    }

    async function select(id) {
      if (id === selectedId || !(await leaveForm())) return
      selectedId = id
      fillForm(cases.find((c) => c.id === id) || null)
      renderList()
    }

    function renderSummary() {
      const done = [...results.values()].filter((r) => r.status !== 'skipped' && !r.stale)
      if (done.length === 0) {
        summary.textContent = cases.length > 0 ? `${cases.length}개` : ''
        delete summary.dataset.kind
        return
      }
      const passed = done.filter((r) => r.status === 'pass').length
      const times = window.runSummary.describeTimes(done)
      summary.textContent = `${passed} / ${cases.length} 통과` + (times ? `, 가장 느린 ${window.runSummary.formatMs(times.slowestMs)}` : '')
      summary.dataset.kind = passed === cases.length ? 'ok' : 'fail'
    }

    async function reload(keepSelection) {
      cases = problemId ? await api.listCases(problemId) : []
      // 비어 보이는 것이 정말 없는 것인지, 파일에 문제가 있는 것인지 구분해 보여 준다.
      notice = cases.length === 0 ? (await api.getStorageNotices()).find((t) => t.startsWith('시험 케이스 파일')) || '' : ''
      if (!keepSelection || !cases.some((c) => c.id === selectedId)) selectedId = cases.length > 0 ? cases[0].id : null
      fillForm(cases.find((c) => c.id === selectedId) || null)
      renderList()
      renderSummary()
    }

    // "저장" 버튼: 자동 저장을 기다리지 않고 지금 저장한다.
    async function saveNow() {
      await saver.flush()
      if (saver.state !== 'clean') return
      const c = cases.find((x) => x.id === selectedId)
      if (c && nameInput.value.trim() === '') nameInput.value = c.name // 이름을 비우면 이전 이름을 쓴다
      setFormStatus('저장됨')
    }

    // 다른 곳에서 케이스가 늘었을 때: 저장하지 못한 글이 칸에 있으면 칸은 두고 목록만 새로 읽는다.
    async function reloadFromOutside() {
      await saver.flush()
      if (saver.state !== 'error') return reload(true)
      cases = await api.listCases(problemId)
      renderList()
      renderSummary()
    }

    async function add(initial) {
      if (!problemId) {
        hooks.onStatus('먼저 왼쪽에서 문제를 고르세요', 'fail')
        return null
      }
      const target = problemId
      if (!(await leaveForm()) || target !== problemId) return null
      const r = await api.saveCase(target, { name: '', input: initial ? initial.input : '', expected: initial ? initial.expected : '' })
      if (!r.ok) {
        hooks.onStatus(r.message || '케이스를 추가하지 못했습니다 (' + r.error + ')', 'fail')
        return null
      }
      if (target !== problemId) return null
      selectedId = r.case.id
      await reload(true)
      return r.case
    }

    async function removeCurrent() {
      if (!problemId || !selectedId) return
      const target = problemId
      const id = selectedId
      const agreed = await window.confirmDialog.open({
        title: '이 케이스를 삭제할까요?',
        message: `"${cases.find((c) => c.id === id).name}"의 입력과 기대 출력이 지워지고 되돌릴 수 없습니다.`,
        confirmLabel: '삭제',
        cancelLabel: '취소',
        enterConfirms: true,
      })
      if (!agreed || target !== problemId || id !== selectedId) return
      saver.reset() // 지울 케이스를 다시 저장하지 않게
      const r = await api.removeCase(target, id)
      if (!r.ok) {
        saver.changed() // 못 지웠으면 칸의 내용은 계속 저장 대상이다
        setFormStatus(r.message || '삭제 실패 (' + r.error + ')')
        return
      }
      results.delete(selectedId)
      selectedId = null
      await reload(false)
    }

    function onEvent(event) {
      if (event.runId !== activeRunId) return
      const moved = runProblem.id !== problemId // 옮겼으면 이 결과를 지금 문제의 목록에 섞지 않는다
      if (event.type === 'case-done') {
        if (moved) return
        addResult(event.id, event.result)
        renderList()
        if (event.id === selectedId) renderResult()
        renderSummary()
        return
      }
      if (event.type === 'phase') {
        hooks.onStatus(event.phase === 'compile' ? '컴파일 중...' : '케이스 실행 중...', 'busy')
        return
      }
      if (event.type === 'done') {
        activeRunId = null
        setRunning(false)
        const r = event.result
        const prefix = moved ? `앞 문제(${runProblem.title}): ` : ''
        if (r.phase === 'cases') {
          if (!moved) {
            for (const cr of r.caseResults) addResult(cr.id, cr)
            renderList()
            renderResult()
            renderSummary()
          }
          hooks.onStatus(
            prefix + (r.stopped ? '중지했습니다' : `케이스 ${r.passed} / ${r.total} 통과`),
            r.stopped ? 'fail' : r.ok ? 'ok' : 'fail',
          )
        } else {
          const text = window.runSummary.describeResult(r, 10).text
          const detail = r.compileOutput ? '\n' + r.compileOutput : ''
          hooks.onStatus(prefix + text, 'fail')
          if (r.phase === 'compile') hooks.showMessage(prefix + text + detail)
        }
        if (r.phase === 'compile' || r.phase === 'cases') hooks.onResult(runCode, r)
      }
    }

    async function runAll() {
      if (running) return
      if (!problemId || cases.length === 0) {
        hooks.onStatus('실행할 케이스가 없습니다', 'fail')
        return
      }
      const target = hooks.currentFile()
      if (!target) return
      const prep = await hooks.prepareRun()
      if (!prep.ok) {
        hooks.onStatus(prep.reason, 'fail')
        return
      }
      // 칸에 쓴 내용으로 실행되도록 먼저 저장한다.
      const saved = await saveBeforeLeave()
      if (!saved.ok) {
        hooks.onStatus(saved.reason, 'fail')
        return
      }
      if (problemId !== target.problem.id) return // 준비하는 사이 다른 문제로 옮김
      runProblem = target.problem
      runCode = hooks.snapshot()
      results = new Map()
      editedDuringRun.clear()
      renderList()
      renderResult()
      renderSummary()
      setRunning(true)
      hooks.onStatus('케이스 실행 중...', 'busy')
      const started = await api.startRun({ problemId: target.problem.id, fileName: target.file.name, mode: 'run', useCases: true })
      if (!started.ok) {
        setRunning(false)
        hooks.onStatus(started.error === 'BUSY' ? '이미 실행 중입니다' : '실행을 시작하지 못했습니다 (' + started.error + ')', 'fail')
        return
      }
      activeRunId = started.runId
    }

    function applyKind() {
      inputArea.placeholder = isFunction ? '인수 (JSON 배열, 예: [10] 또는 [[1,2,3], "abc"])' : '입력'
      expectedArea.placeholder = isFunction ? '기대 반환값 (JSON, 예: 55 또는 "abc" 또는 [1,2])' : '기대 출력 (줄 끝 공백과 끝의 빈 줄은 무시하고 비교)'
    }

    // 떠나기 전 저장: 저장하지 못한 케이스가 있으면 ok 가 false 이고 reason 에 이유가 있다.
    async function saveBeforeLeave() {
      await saver.flush()
      return saver.state === 'error' ? { ok: false, reason: lastError } : { ok: true }
    }

    function onOpened(problem) {
      isFunction = problem.kind === 'function'
      applyKind()
      if (problemId === problem.id) return
      problemId = problem.id
      results = new Map()
      selectedId = null
      reload(false)
    }

    addButton.addEventListener('click', async () => {
      if (await add(null)) nameInput.focus()
    })
    runAllButton.addEventListener('click', runAll)
    saveButton.addEventListener('click', saveNow)
    for (const field of [nameInput, inputArea, expectedArea]) {
      field.addEventListener('input', () => {
        if (selectedId) saver.changed()
      })
    }
    deleteButton.addEventListener('click', removeCurrent)
    unsubscribe = api.onRunEvent(onEvent)

    return {
      element: root,
      onOpened,
      runAll,
      // 다른 곳(지문 탭)에서 케이스를 추가한 뒤 목록을 다시 읽는다.
      reload: reloadFromOutside,
      saveBeforeLeave,
      // 실행 결과를 그대로 새 케이스로 저장한다(기대 출력은 나중에 고칠 수 있다).
      async addFromRun(input, expected) {
        const c = await add({ input, expected })
        return c
      },
      get running() {
        return running
      },
      dispose() {
        if (unsubscribe) unsubscribe()
      },
    }
  }

  window.createCasesPanel = createCasesPanel
})()
