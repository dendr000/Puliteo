// Copyright (c) dendr000. MIT License.
// 표 이름으로 조회문을 만든다. 감싸지 않으면 오류가 나는 이름만 ` 로 감싼다(MySQL 과 SQLite 둘 다 읽는다.
// 큰따옴표는 MySQL 기본 설정에서 글자 값으로 읽혀 오류가 난다). 화면(DOM)을 몰라서 Node 시험에서도 쓴다.
(function (root) {
  // MySQL 8 또는 SQLite 에서 그대로는 표 이름으로 쓸 수 없는 낱말
  const RESERVED = new Set(
    `accessible add all alter analyze and as asc asensitive autoincrement before between bigint binary blob both by call cascade case
    change char character check collate column commit condition constraint continue convert create cross cube cume_dist current_date
    current_time current_timestamp current_user cursor database databases day_hour day_microsecond day_minute day_second dec
    decimal declare default deferrable delayed delete dense_rank desc describe deterministic distinct distinctrow div double drop dual
    each else elseif empty enclosed escape escaped except exists exit explain false fetch first_value float float4 float8 for force
    foreign from fulltext function generated get grant group grouping groups having high_priority hour_microsecond hour_minute
    hour_second if ignore in index infile inner inout insensitive insert int int1 int2 int3 int4 int8 integer intersect interval
    into io_after_gtids io_before_gtids is isnull iterate join json_table key keys kill lag last_value lateral lead leading leave
    left like limit linear lines load localtime localtimestamp lock long longblob longtext loop low_priority master_bind
    master_ssl_verify_server_cert match maxvalue mediumblob mediumint mediumtext middleint minute_microsecond minute_second mod
    modifies natural not no_write_to_binlog notnull nth_value nothing ntile null numeric of on optimize optimizer_costs option optionally or
    order out outer outfile over partition percent_rank precision primary procedure purge range rank read reads read_write real
    recursive references regexp release rename repeat replace require resignal restrict return returning revoke right rlike row
    row_number rows schema schemas second_microsecond select sensitive separator set show signal smallint spatial specific sql
    sqlexception sqlstate sqlwarning sql_big_result sql_calc_found_rows sql_small_result ssl starting stored straight_join system
    table terminated then tinyblob tinyint tinytext to trailing transaction trigger true undo union unique unlock unsigned update usage
    use using utc_date utc_time utc_timestamp values varbinary varchar varcharacter varying virtual when where while window with
    write xor year_month zerofill`.split(/\s+/),
  )

  function sqlName(name) {
    const text = String(name)
    // 영문자·밑줄·한글로 시작하고 영문자·숫자·밑줄·한글만 있으면 감싸지 않아도 된다.
    if (/^[A-Za-z_가-힣][A-Za-z0-9_가-힣]*$/.test(text) && !RESERVED.has(text.toLowerCase())) return text
    return '`' + text.replace(/`/g, '``') + '`'
  }

  const selectAll = (name) => 'SELECT * FROM ' + sqlName(name) + ';'

  const api = { sqlName, selectAll }
  if (typeof module !== 'undefined' && module.exports) module.exports = api
  else root.sqlNameLib = api
})(typeof window !== 'undefined' ? window : globalThis)
