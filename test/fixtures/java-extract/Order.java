// Copyright (c) dendr000. MIT License.
// 지어낸 코드. 계산 순서가 바뀌면 출력이 달라지는 식을 모았다.
import java.util.*;

public class Main {
    static int seq = 0, calls = 0;
    static int[] memo = new int[30];
    static StringBuilder log = new StringBuilder();
    static List<Integer> picked = new ArrayList<>();
    int own = 1;

    static int next() { return ++seq; }
    static int peek() { return seq; }
    static int fib(int n) {
        calls++;
        if (n < 2) { return n; }
        if (memo[n] != 0) { return memo[n]; }
        memo[n] = fib(n - 1) + fib(n - 2);
        return memo[n];
    }
    static String mark(String s) { log.append(s); return s.toUpperCase(); }
    static int put(int v) { picked.add(v); return picked.size(); }
    int bump(int by) { own += by; return own; }
    static double half(int n) { return n / 2; }

    public static void main(String[] args) {
        System.out.println(next() * 10 + next());
        System.out.println(seq + next() + seq);
        System.out.println(peek() - next() + peek());
        int i = 0;
        int[] arr = {5, 6, 7, 8};
        arr[i++] = i;
        arr[i] = i++ + arr[i];
        System.out.println(i + " " + arr[i++] + " " + arr[i--] + " " + ++i + Arrays.toString(arr));
        System.out.println(memo[5] + fib(5) + memo[5] + calls);
        System.out.println(mark("a") + log.length() + mark("b") + log);
        System.out.println(picked.size() + put(3) + picked.size() + put(4) * picked.get(0));
        Main m = new Main();
        System.out.println(m.own + m.bump(2) + m.own + m.bump(m.own));
        seq += next();
        seq = next() + seq;
        int a = next(), b = a + next(), c = (a = 9) + a;
        System.out.println(a + b * c - (a + b) / 2 % 3 + "" + a + b);
        StringTokenizer st = new StringTokenizer("4 5 6 7");
        int[][] grid = new int[2][2];
        for (int r = 0; r < 2; r++) {
            for (int k = 0, size = grid[r].length; k < size; k++) {
                grid[r][k] = Integer.parseInt(st.nextToken());
            }
        }
        System.out.println(Arrays.deepToString(grid) + grid[1][0] * 2);
        String s = null;
        System.out.println(s != null && s.length() > 0 || i > 100 ? s.length() : -1);
        long big = 1 << 3;
        double d = i / 2 + half(5) * 1.5;
        byte small = 3;
        char letter = 'a' + 1;
        byte[] raw = {1, 2};
        raw[0] = 7;
        float f = 2;
        System.out.println(big + d + small + letter + raw[0] + f + (char) (letter + 1) + (int) d * 2 + -i + (letter + 1));
        System.out.println(big >> 1 | 1 & i ^ 3);
        System.out.println(!(i > 2) == true ? "yes" : "no");
        Map<String, List<Integer>> map = new HashMap<>();
        map.put("x", new ArrayList<>(List.of(3, 1, 2)));
        for (int v : map.get("x")) {
            log.append(v).append(log.length()).append(v * 2);
        }
        for (Map.Entry<String, List<Integer>> e : map.entrySet()) { System.out.println(e.getKey() + e.getValue()); }
        while (next() < 20) { log.append(peek()); }
        do { i--; } while (i > 0);
        switch (i + 1) {
            case 1: System.out.println("one" + (i + 1)); break;
            default: System.out.println("other" + i);
        }
        Runnable job = () -> { int z = next() + 1; log.append(z * 2); };
        job.run();
        Object o = log.toString();
        if (o instanceof String text && text.length() > 3) { System.out.println(text.substring(1, 4) + text.length()); }
        else if (o == null) { System.out.println("null" + o); }
        next();
        new Main().bump(3);
        System.out.println(log + " " + seq + " " + calls + " " + picked);
    }
}
