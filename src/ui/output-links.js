// Copyright (c) dendr000. MIT License.
// 출력 탭의 오류 글자에서 위치 표시(Main.java:3 등)를 누를 수 있게 바꾼다. 글자는 textContent 로만 넣는다.
(function () {
  // output: 출력 요소, context: compile-errors.js 의 context, onOpen({ line, column }): 눌렀을 때
  function linkErrors(output, context, onOpen) {
    // 출력은 조금씩 나뉘어 오므로 이어진 같은 종류의 조각을 먼저 합친다(위치 표시가 중간에 끊기지 않게).
    const parts = []
    for (const node of output.children) {
      const last = parts[parts.length - 1]
      if (last && last.className === node.className) last.nodes.push(node)
      else parts.push({ className: node.className, nodes: [node] })
    }
    for (const part of parts) {
      if (part.className !== 'out-compile' && part.className !== 'out-err') continue
      const text = part.nodes.map((n) => n.textContent).join('')
      const places = window.compileErrors.findLocations(text, context)
      if (places.length === 0) continue
      const merged = document.createElement('span')
      merged.className = part.className
      let at = 0
      for (const place of places) {
        merged.append(text.slice(at, place.start), makeLink(text.slice(place.start, place.end), place, onOpen))
        at = place.end
      }
      merged.append(text.slice(at))
      part.nodes[0].before(merged)
      part.nodes.forEach((n) => n.remove())
    }
  }

  // 단추(button)로 만들면 출력 글자를 끌어서 복사할 때 빠지므로 span 을 쓴다.
  function makeLink(text, place, onOpen) {
    const link = document.createElement('span')
    link.className = 'out-link'
    link.textContent = text
    link.tabIndex = 0
    link.setAttribute('role', 'link')
    link.title = `${place.line}번째 줄로 가기`
    link.addEventListener('click', () => {
      if (window.getSelection().isCollapsed) onOpen(place) // 글자를 끌어서 고르는 중이면 이동하지 않는다
    })
    link.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.ctrlKey || e.altKey || e.shiftKey) return
      e.preventDefault()
      onOpen(place)
    })
    return link
  }

  window.outputLinks = { linkErrors }
})()
