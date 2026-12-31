// Copyright (c) dendr000. MIT License.
// 지어낸 코드. 제네릭 클래스, 스트림, 이름이 같은 메서드, Comparable 을 쓴 클래스를 섞었다.
import java.io.*;
import java.util.*;
import java.util.function.*;
import java.util.stream.*;
import static java.lang.Math.max;

public class Main {
    static int n, m;
    static int[] dx = {0, 1, 0, -1}, dy = {1, 0, -1, 0};
    static boolean[][] visited;
    static StringBuilder sb = new StringBuilder();
    static Map<String, List<Integer>> groups = new HashMap<>();

    static class Point implements Comparable<Point> {
        final int x, y;
        int dist;
        Point(int x, int y, int dist) { this.x = x; this.y = y; this.dist = dist; }
        public int compareTo(Point o) { return this.dist - o.dist; }
        Point moved(int d) { return new Point(x + dx[d], y + dy[d], dist + 1); }
        @Override public String toString() { return "(" + x + "," + y + ")"; }
    }

    static class Pair<A, B> {
        A first; B second;
        Pair(A first, B second) { this.first = first; this.second = second; }
        A left() { return first; }
        Pair<B, A> swapped() { return new Pair<>(second, first); }
    }

    static class Chain<T> {
        T value; Chain<T> rest; T[] extra;
        Chain(T value, Chain<T> rest) { this.value = value; this.rest = rest; }
        void each(Consumer<T> job) { for (Chain<T> c = this; c != null; c = c.rest) job.accept(c.value); }
    }

    interface Scorer<T> { int score(T item); }

    static class Tree {
        Tree left, right; int value;
        Tree(int value) { this.value = value; }
        void insert(int v) {
            if (v < value) { if (left == null) left = new Tree(v); else left.insert(v); }
            else { if (right == null) right = new Tree(v); else right.insert(v); }
        }
        int height() { return 1 + max(left == null ? 0 : left.height(), right == null ? 0 : right.height()); }
    }

    static int walk(int sx, int sy) {
        Queue<Point> q = new LinkedList<>();
        q.offer(new Point(sx, sy, 0));
        visited[sx][sy] = true;
        int best = 0;
        while (!q.isEmpty()) {
            Point cur = q.poll();
            best = Math.max(best, cur.dist);
            for (int d = 0; d < 4; d++) {
                Point next = cur.moved(d);
                if (next.x < 0 || next.y < 0 || next.x >= n || next.y >= m || visited[next.x][next.y]) continue;
                visited[next.x][next.y] = true;
                q.offer(next);
            }
        }
        return best;
    }

    static int area(int w) { return w * w; }
    static int area(int w, int h) { return area(w) == 0 ? 0 : w * h; }

    public static void main(String[] args) throws IOException {
        BufferedReader br = new BufferedReader(new StringReader("3 4\nb a c a\n"));
        StringTokenizer st = new StringTokenizer(br.readLine());
        n = Integer.parseInt(st.nextToken());
        m = Integer.parseInt(st.nextToken());
        visited = new boolean[n][m];
        sb.append(walk(0, 0)).append("\n");
        String[] words = br.readLine().split(" ");
        for (int i = 0; i < words.length; i++) {
            groups.computeIfAbsent(words[i], k -> new ArrayList<>()).add(i);
        }
        List<String> keys = new ArrayList<>(groups.keySet());
        Collections.sort(keys);
        for (String key : keys) sb.append(key).append(groups.get(key).size()).append(groups.get(key).get(0));
        List<Map.Entry<String, List<Integer>>> entries = new ArrayList<>(groups.entrySet());
        entries.sort((e1, e2) -> e2.getValue().size() - e1.getValue().size());
        sb.append(entries.get(0).getKey().toUpperCase().charAt(0));
        List<Point> points = new ArrayList<>(List.of(new Point(2, 1, 5), new Point(1, 1, 3)));
        points.sort((a, b) -> a.x == b.x ? a.y - b.y : a.x - b.x);
        points.sort(Comparator.comparing(p -> p.dist));
        sb.append(points.stream().map(p -> p.toString().trim()).collect(Collectors.joining("-")));
        sb.append(points.stream().map(p -> p.moved(1)).mapToInt(p -> p.dist).sum());
        Map<Integer, List<Point>> byX = points.stream().collect(Collectors.groupingBy(p -> p.x));
        for (int k : byX.keySet()) sb.append(byX.get(k).get(0).dist);
        Map<Integer, Integer> total = points.stream().collect(Collectors.toMap(p -> p.x, p -> p.dist, (a, b) -> a + b));
        sb.append(total);
        Map<Integer, Integer> byY = points.stream().collect(Collectors.groupingBy(p -> p.y, Collectors.mapping(p -> p.moved(0), Collectors.summingInt(p -> p.dist))));
        sb.append(byY);
        sb.append(points.stream().reduce(0, (acc, p) -> acc + p.dist, (a, b) -> a + b));
        sb.append(points.stream().sorted(Comparator.comparing((Point p) -> p.dist).reversed().thenComparing(p -> p.x)).toList());
        Pair<String, Point> pair = new Pair<>("z", points.get(0));
        sb.append(pair.first.length()).append(pair.second.dist).append(pair.left().length()).append(pair.swapped().first.x);
        Chain<Point> chain = new Chain<>(points.get(0), new Chain<>(points.get(1), null));
        chain.each(p -> sb.append(p.y));
        sb.append(chain.rest.value.dist);
        Scorer<Point> scorer = p -> p.x * p.dist;
        sb.append(scorer.score(points.get(1)));
        Tree root = new Tree(5);
        for (int v : new int[]{3, 8, 1}) root.insert(v);
        sb.append(root.left.left.value).append(root.height()).append(area(2)).append(area(2, 3));
        PriorityQueue<int[]> pq = new PriorityQueue<>((o1, o2) -> o1[1] - o2[1]);
        pq.add(new int[]{1, 9}); pq.add(new int[]{2, 4});
        sb.append(pq.peek()[0]);
        TreeMap<Integer, Point> tree = new TreeMap<>();
        for (Point p : points) tree.put(p.x, p);
        sb.append(tree.firstEntry().getValue().dist).append(tree.floorKey(9).toString().length());
        sb.append(IntStream.range(0, 2).mapToObj(i -> points.get(i)).map(p -> p.moved(1)).filter(p -> p.dist > 0).count());
        int[][] intervals = {{3, 4}, {1, 2}};
        Arrays.sort(intervals, (a, b) -> a[0] - b[0]);
        int sum = Arrays.stream(intervals).mapToInt(iv -> iv[1]).sum();
        int cnt = 0;
        for (char c : "hello".toCharArray()) if (c == 'l') cnt++;
        System.out.println(sb.toString() + sum + cnt);
    }
}
