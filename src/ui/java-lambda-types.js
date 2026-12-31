// Copyright (c) dendr000. MIT License.
// 표준 메서드에 넣는 람다의 매개변수가 어떤 타입인지 정한다. list.stream().map(p -> p.x) 의 p 등. 순수 함수.
// 타입 값의 모양은 java-symbols.js 의 { name, args, dims, cls } 와 같다. 모르면 null 이고 추측하지 않는다.
(function (root) {
  const BOXES = { int: 'Integer', long: 'Long', double: 'Double', float: 'Float', short: 'Short', byte: 'Byte', char: 'Character', boolean: 'Boolean', void: null }
  const plain = (name, args) => ({ name, args, dims: 0, cls: null })

  // Collectors 의 메서드 중 첫 인수가 스트림의 원소를 받는 것
  const FROM_ELEMENT = new Set('groupingBy partitioningBy toMap summingInt summingLong summingDouble averagingInt averagingLong averagingDouble mapping flatMapping filtering minBy maxBy collectingAndThen'.split(' '))
  // 뒤 인수로 다른 Collector 를 받아, 같은 원소를 넘겨주는 것
  const PASSES_ON = new Set(['groupingBy', 'partitioningBy', 'filtering'])

  // 꺾쇠 안에 들어갈 수 있는 타입으로: int -> Integer. 모르면 null
  function boxed(type) {
    if (!type || type.name === '?') return null
    if (type.dims === 0 && !type.cls && Object.hasOwn(BOXES, type.name)) return BOXES[type.name] && plain(BOXES[type.name], [])
    return { name: type.name, args: type.args, dims: type.dims, cls: type.cls }
  }

  // 람다의 매개변수 타입들을 "그 인수가 들어갈 자리의 타입"으로 묶는다.
  //   element: collect( ) 안의 Collector 가 받을 원소의 타입
  function place(types, element) {
    return types.some(Boolean) ? { ...plain('Comparator', [types[0]]), lambda: types, element: element || null } : null
  }

  // Comparator.comparing(f, 비교), Map.Entry.comparingByKey(비교) 의 n번째 인수. item: 비교할 원소의 타입
  function comparing(owner, name, item, n, bodyOf) {
    if (owner === 'Entry') return place([item && item.name === 'Entry' ? item.args[name === 'comparingByKey' ? 0 : 1] : null])
    return place([n === 0 ? item : bodyOf(0)])
  }

  // Collectors.name(...) 의 n번째 인수. item: 스트림 원소의 타입
  function collecting(name, item, n, bodyOf) {
    if (n === 0) return FROM_ELEMENT.has(name) ? place([item], item) : null
    if (name === 'toMap') return n === 1 ? place([item]) : n === 2 ? place([bodyOf(1)]) : null
    if (name === 'mapping') return place([bodyOf(0)], bodyOf(0))
    if (name === 'flatMapping') return place([inner(bodyOf(0))], inner(bodyOf(0)))
    return PASSES_ON.has(name) ? place([item], item) : null
  }
  const inner = (stream) => (stream && stream.name === 'Stream' && stream.dims === 0 ? stream.args[0] || null : null)

  const MAP_CALLS = { forEach: [0, 1], computeIfAbsent: [0], computeIfPresent: [0, 1], compute: [0, 1], replaceAll: [0, 1], merge: [1, 1] }

  // type.name(...) 의 n번째 인수. count: 인수 개수, bodyOf(k): k번째 인수인 람다가 돌려주는 타입
  function argument(type, name, count, n, bodyOf) {
    if (type.args.length === 2) return Object.hasOwn(MAP_CALLS, name) && type.name !== 'Entry' ? place(MAP_CALLS[name].map((k) => type.args[k])) : null
    if (type.args.length !== 1 || name === 'toArray') return null // toArray(n -> ...) 의 n 은 원소가 아니라 개수
    const item = type.args[0]
    if (type.name === 'Comparator') return comparing('Comparator', name, item, n, bodyOf)
    // reduce(처음 값, (누적, 원소) -> ..., 합치기), collect(만들기, (통, 원소) -> ..., 합치기): 누적 값의 타입은 모른다.
    if ((name === 'reduce' || name === 'collect') && count === 3) return n === 1 ? place([null, item]) : null
    if (name === 'mapMulti') return place([item, null])
    return place([item], name === 'collect' ? item : null)
  }

  // 람다가 돌려주는 타입으로 정해지는 결과. 해당 없으면 undefined
  function result(type, name, bodyOf) {
    if ((name === 'map' && (type.name === 'Stream' || type.name === 'Optional')) || (name === 'mapToObj' && /^(Int|Long|Double)Stream$/.test(type.name))) return plain(name === 'map' ? type.name : 'Stream', [bodyOf(0)])
    if (name === 'flatMap' && type.name === 'Stream') return plain('Stream', [inner(bodyOf(0))])
    return undefined
  }

  const api = { boxed, place, comparing, collecting, argument, result }
  if (typeof module !== 'undefined' && module.exports) module.exports = api
  else root.javaLambdaTypes = api
})(typeof window !== 'undefined' ? window : globalThis)
