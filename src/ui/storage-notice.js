// Copyright (c) dendr000. MIT License.
// 저장 파일을 못 읽었거나 깨졌을 때 화면 위쪽에 띄우는 안내 줄. 문제가 없으면 숨긴다.
(function () {
  function createStorageNotice(api, element) {
    function show(messages) {
      element.replaceChildren()
      for (const text of messages) {
        const line = document.createElement('p')
        line.textContent = text
        element.appendChild(line)
      }
      element.hidden = messages.length === 0
    }

    return {
      show,
      async refresh() {
        show(await api.getStorageNotices())
      },
    }
  }

  window.createStorageNotice = createStorageNotice
})()
