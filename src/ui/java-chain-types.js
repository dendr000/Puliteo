// Copyright (c) dendr000. MIT License.
// 표준 클래스의 메서드가 돌려주는 타입 표. list.get(0).trim(). 처럼 이어 쓴 식을 왼쪽부터 따라갈 때 쓴다. 순수 함수.
// E, K, V 는 선언에 적힌 꺾쇠 안의 타입(List<String> 의 String), ? 는 모르는 타입이다. 표에 없으면 추측하지 않는다.
(function (root) {
  const LIST = 'get:E set:E remove:E size:int isEmpty:boolean contains:boolean indexOf:int add:boolean subList:List<E> stream:Stream<E> iterator:Iterator<E> toArray:?[] getFirst:E getLast:E removeFirst:E removeLast:E'
  const QUEUE = 'poll:E peek:E remove:E element:E offer:boolean add:boolean size:int isEmpty:boolean contains:boolean stream:Stream<E> iterator:Iterator<E> toArray:?[]'
  const DEQUE = QUEUE + ' pop:E pollFirst:E pollLast:E peekFirst:E peekLast:E getFirst:E getLast:E removeFirst:E removeLast:E'
  const SET = 'size:int isEmpty:boolean contains:boolean add:boolean remove:boolean stream:Stream<E> iterator:Iterator<E> toArray:?[]'
  const TREE_SET = SET + ' first:E last:E pollFirst:E pollLast:E floor:E ceiling:E lower:E higher:E'
  const MAP = 'get:V getOrDefault:V put:V putIfAbsent:V remove:V merge:V computeIfAbsent:V computeIfPresent:V size:int isEmpty:boolean containsKey:boolean containsValue:boolean keySet:Set<K> values:Collection<V> entrySet:Set<Entry<K,V>>'
  const TREE_MAP = MAP + ' firstKey:K lastKey:K floorKey:K ceilingKey:K lowerKey:K higherKey:K firstEntry:Entry<K,V> lastEntry:Entry<K,V> floorEntry:Entry<K,V> ceilingEntry:Entry<K,V> pollFirstEntry:Entry<K,V> pollLastEntry:Entry<K,V>'
  const COMPARATOR = 'reversed:Comparator<E> thenComparing:Comparator<E> thenComparingInt:Comparator<E> compare:int'
  const BUILDER = (own) => `append:${own} insert:${own} reverse:${own} deleteCharAt:${own} delete:${own} replace:${own} toString:String substring:String length:int charAt:char indexOf:int lastIndexOf:int`
  const NUMBER = 'intValue:int longValue:long doubleValue:double compareTo:int toString:String'
  // 숫자 스트림: 자기 이름, 값의 타입, 객체 타입, Optional 이름
  const NUMBERS = (own, value, boxed, optional, sum) =>
    `filter:${own} map:${own} sorted:${own} distinct:${own} limit:${own} skip:${own} peek:${own} mapToObj:Stream<?> boxed:Stream<${boxed}> sum:${sum || value} count:long max:${optional} min:${optional} average:OptionalDouble findFirst:${optional} findAny:${optional} toArray:${value}[] anyMatch:boolean allMatch:boolean noneMatch:boolean`

  const RETURNS = {
    String: 'length:int charAt:char substring:String indexOf:int lastIndexOf:int equals:boolean equalsIgnoreCase:boolean compareTo:int contains:boolean startsWith:boolean endsWith:boolean isEmpty:boolean isBlank:boolean toUpperCase:String toLowerCase:String trim:String strip:String split:String[] replace:String replaceAll:String toCharArray:char[] repeat:String concat:String chars:IntStream lines:Stream<String> format:String formatted:String valueOf:String join:String matches:boolean',
    StringBuilder: BUILDER('StringBuilder'),
    StringBuffer: BUILDER('StringBuffer'),
    Scanner: 'nextInt:int nextLong:long nextDouble:double nextBoolean:boolean next:String nextLine:String hasNext:boolean hasNextInt:boolean hasNextLine:boolean',
    BufferedReader: 'readLine:String read:int ready:boolean lines:Stream<String>',
    StringTokenizer: 'nextToken:String hasMoreTokens:boolean countTokens:int',
    Random: 'nextInt:int nextDouble:double nextBoolean:boolean nextLong:long',
    List: LIST + ' of:List<?> copyOf:List<?>', ArrayList: LIST, Vector: LIST,
    LinkedList: LIST + ' ' + DEQUE,
    Stack: LIST + ' push:E pop:E peek:E',
    Collection: SET,
    Set: SET + ' of:Set<?> copyOf:Set<?>', HashSet: SET, LinkedHashSet: SET, TreeSet: TREE_SET,
    Queue: QUEUE, PriorityQueue: QUEUE, Deque: DEQUE, ArrayDeque: DEQUE,
    Map: MAP + ' of:Map<?,?> entry:Entry<?,?> copyOf:Map<?,?>', HashMap: MAP, LinkedHashMap: MAP, TreeMap: TREE_MAP,
    Entry: 'getKey:K getValue:V setValue:V',
    Comparator: COMPARATOR,
    Consumer: 'accept:void', Supplier: 'get:E', Predicate: 'test:boolean', Function: 'apply:V', UnaryOperator: 'apply:E', BinaryOperator: 'apply:E',
    Iterator: 'hasNext:boolean next:E',
    Optional: 'get:E orElse:E orElseThrow:E isPresent:boolean isEmpty:boolean filter:Optional<E> map:Optional<?>',
    OptionalInt: 'getAsInt:int orElse:int isPresent:boolean',
    OptionalLong: 'getAsLong:long orElse:long isPresent:boolean',
    OptionalDouble: 'getAsDouble:double orElse:double isPresent:boolean',
    Stream: 'filter:Stream<E> sorted:Stream<E> distinct:Stream<E> limit:Stream<E> skip:Stream<E> peek:Stream<E> map:Stream<?> flatMap:Stream<?> mapToInt:IntStream mapToLong:LongStream mapToDouble:DoubleStream count:long toList:List<E> max:Optional<E> min:Optional<E> findFirst:Optional<E> findAny:Optional<E> toArray:?[] anyMatch:boolean allMatch:boolean noneMatch:boolean of:Stream<?> iterate:Stream<?> generate:Stream<?> concat:Stream<?>',
    IntStream: NUMBERS('IntStream', 'int', 'Integer', 'OptionalInt') + ' range:IntStream rangeClosed:IntStream of:IntStream iterate:IntStream',
    LongStream: NUMBERS('LongStream', 'long', 'Long', 'OptionalLong') + ' range:LongStream rangeClosed:LongStream of:LongStream iterate:LongStream',
    DoubleStream: NUMBERS('DoubleStream', 'double', 'Double', 'OptionalDouble'),
    Integer: NUMBER + ' parseInt:int valueOf:Integer toBinaryString:String toHexString:String max:int min:int compare:int bitCount:int sum:int',
    Long: NUMBER + ' parseLong:long valueOf:Long toBinaryString:String max:long min:long compare:int',
    Double: NUMBER + ' parseDouble:double valueOf:Double max:double min:double compare:int',
    Character: 'isDigit:boolean isLetter:boolean isUpperCase:boolean isLowerCase:boolean isWhitespace:boolean isLetterOrDigit:boolean getNumericValue:int charValue:char',
    Math: 'pow:double sqrt:double floor:double ceil:double random:double log:double',
    System: 'currentTimeMillis:long nanoTime:long lineSeparator:String',
    Objects: 'equals:boolean hash:int isNull:boolean toString:String',
  }
  // 점 뒤에 괄호 없이 쓰는 것
  const FIELDS = { System: { out: 'PrintStream', err: 'PrintStream', in: 'InputStream' }, Integer: { MAX_VALUE: 'int', MIN_VALUE: 'int' }, Long: { MAX_VALUE: 'long', MIN_VALUE: 'long' } }
  // 무엇에 붙어도 결과가 같다고 볼 수 있는 이름
  const EVERY = { toString: 'String', hashCode: 'int' }

  const TABLE = new Map()
  for (const [type, text] of Object.entries(RETURNS)) TABLE.set(type, new Map(text.split(' ').map((item) => item.split(':'))))

  const VARIABLES = { E: 0, K: 0, V: 1 }

  // 'Set<Entry<K,V>>' 같은 글을 { name, args, dims, cls: null } 로 바꾼다. args: K, V 자리에 넣을 실제 타입. 모르면 null.
  function build(text, args) {
    let at = 0
    function read() {
      const name = /^[\w?]+/.exec(text.slice(at))[0]
      at += name.length
      const inner = []
      if (text[at] === '<') {
        while (text[at] !== '>') {
          at++
          inner.push(read())
        }
        at++
      }
      let dims = 0
      while (text[at] === '[') {
        dims++
        at += 2
      }
      if (Object.hasOwn(VARIABLES, name)) return args[VARIABLES[name]] || null
      if (name === '?' && dims === 0) return null
      return { name, args: inner, dims, cls: null }
    }
    return read()
  }

  // type.name(...) 이 돌려주는 타입. 표에 없으면 undefined, 표에는 있지만 꺾쇠 안을 모르면 null.
  function returnType(type, name) {
    const own = TABLE.get(type.name)
    const text = (own && own.get(name)) || (Object.hasOwn(EVERY, name) ? EVERY[name] : undefined)
    return text === undefined ? undefined : build(text, type.args)
  }

  function fieldType(type, name) {
    const own = Object.hasOwn(FIELDS, type.name) ? FIELDS[type.name] : {}
    return Object.hasOwn(own, name) ? build(own[name], []) : null
  }

  const api = { returnType, fieldType, TABLE }
  if (typeof module !== 'undefined' && module.exports) module.exports = api
  else root.javaChainTypes = api
})(typeof window !== 'undefined' ? window : globalThis)
