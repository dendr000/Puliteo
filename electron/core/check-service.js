// Copyright (c) dendr000. MIT License.
// 자동 컴파일 점검: 편집기의 지금 코드를 임시 폴더에서 컴파일(문법) 확인만 한다. 풀이는 절대 실행하지 않는다.
// 실행(run:start)과 따로 돌아 점검 중에도 실행할 수 있다. 한 번에 하나만 돌고, 새 점검이 오면 앞 점검을 멈춘다.
// deps: { runService, isRunning(): 풀이가 실행 중인가 }
function createCheckService(deps) {
  let active = null

  function stop() {
    if (active) active.stop()
    active = null
  }

  // request: { root, problemId, fileName, source, input(SQL 의 준비 문) }. 반환: run-service 의 result, 실행 중이면 { ok: false, error: 'BUSY' }
  async function check(request) {
    if (typeof request.source !== 'string') return { ok: false, phase: 'prepare', error: 'BAD_ARGUMENT' }
    if (deps.isRunning()) return { ok: false, error: 'BUSY' }
    stop()
    // mode 는 여기서 정한다. 화면이 무엇을 보내도 실행으로 바뀌지 않는다.
    const job = deps.runService.start({
      root: request.root,
      problemId: request.problemId,
      fileName: request.fileName,
      source: request.source,
      mode: 'compile',
      input: typeof request.input === 'string' ? request.input : '',
    })
    active = job
    try {
      return await job.done
    } catch (e) {
      return { ok: false, phase: 'prepare', error: 'INTERNAL', message: String((e && e.message) || e) }
    } finally {
      if (active === job) active = null
    }
  }

  return { check, stop }
}

module.exports = { createCheckService }
