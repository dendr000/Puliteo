// Copyright (c) dendr000. MIT License.
import java.util.*;
import java.util.function.*;
import java.util.stream.*;

public class Main {
    static class Node implements Comparable<Node> {
        int to, cost;
        String name;
        Node(int to, int cost) { this(to, cost, "n" + to); }
        Node(int to, int cost, String name) {
            this.to = to;
            this.cost = cost;
            this.name = name;
        }
        int getCost() { return cost; }
        @Override
        public int compareTo(Node other) { return Integer.compare(cost, other.cost); }
    }

    class Inner {
        int seen = base;
        int sum() { return seen + base + Main.this.base; }
    }

    interface Rule { boolean test(Node node, int limit); }

    record Point(int x, int y) {
        int dist() { return Math.abs(x) + Math.abs(y()); }
    }

    int base = 10;
    static List<List<Node>> graph = new ArrayList<>();
    static int[][] board = new int[3][3];
    static final Comparator<Node> BY_COST = (a, b) -> a.cost - b.cost;

    static int[] search(int start, int size) {
        int[] dist = new int[size];
        Arrays.fill(dist, Integer.MAX_VALUE);
        PriorityQueue<Node> queue = new PriorityQueue<>((a, b) -> a.cost - b.cost);
        queue.add(new Node(start, 0));
        dist[start] = 0;
        while (!queue.isEmpty()) {
            Node now = queue.poll();
            if (dist[now.to] < now.cost) continue;
            for (Node next : graph.get(now.to)) {
                int cost = now.cost + next.cost;
                if (cost < dist[next.to]) {
                    dist[next.to] = cost;
                    queue.offer(new Node(next.to, cost));
                }
            }
        }
        return dist;
    }

    static <T extends Comparable<T>> T best(List<T> items) {
        T top = items.get(0);
        for (T item : items) if (item.compareTo(top) > 0) top = item;
        return top;
    }

    static int count(List<Node> nodes, Rule rule) {
        int found = 0;
        for (var node : nodes) if (rule.test(node, 3)) found++;
        return found;
    }

    static int fact(int n) { return n <= 1 ? 1 : n * fact(n - 1); }

    static long sum(int... numbers) {
        long sum = 0;
        for (int number : numbers) sum += number;
        return sum;
    }

    public static void main(String[] args) throws Exception {
        for (int i = 0; i < 4; i++) graph.add(new ArrayList<>());
        graph.get(0).add(new Node(1, 4));
        graph.get(0).add(new Node(2, 1));
        graph.get(2).add(new Node(1, 2));
        graph.get(1).add(new Node(3, 5));
        System.out.println(Arrays.toString(search(0, 4)));
        List<Node> nodes = graph.stream().flatMap(List::stream).collect(Collectors.toList());
        nodes.sort((p, q) -> q.cost - p.cost);
        nodes.forEach(node -> System.out.print(node.name + node.cost + " "));
        Collections.sort(nodes, (p, q) -> p.to - q.to);
        Collections.sort(nodes, Comparator.comparingInt(node -> node.cost));
        nodes.sort(Comparator.comparing(Node::getCost).reversed());
        nodes.sort(Comparator.comparingInt((Node node) -> node.to).thenComparing(node -> node.cost));
        System.out.println(nodes.get(0).name + nodes.stream().filter(node -> node.cost > 1).mapToInt(node -> node.to).sum());
        Map<String, Node> map = new TreeMap<>();
        for (Node node : nodes) map.put(node.name, node);
        map.forEach((key, node) -> System.out.print(key + node.cost));
        for (Map.Entry<String, Node> entry : map.entrySet()) System.out.print(entry.getKey() + entry.getValue().cost);
        Node top = best(nodes);
        System.out.println(map.get("n1").cost + top.cost + best(Arrays.asList(3, 9, 4)));
        System.out.println(count(nodes, (node, limit) -> node.cost < limit) + " " + fact(5) + " " + sum(1, 2, 3) + BY_COST.compare(nodes.get(0), nodes.get(1)));
        Main main = new Main();
        Main.Inner inner = main.new Inner();
        System.out.println(inner.sum() + inner.seen);
        Point point = new Point(-3, 4);
        System.out.println(point.dist() + point.x());
        BiFunction<Integer, Integer, Integer> add = (a, b) -> a + b;
        Function<Node, Integer> pick = node -> node.cost;
        Supplier<Node> make = () -> new Node(9, 9);
        System.out.println(add.apply(2, 3) + pick.apply(make.get()));
        Runnable task = new Runnable() {
            int count = 2;
            public void run() {
                int size = count;
                System.out.println("count " + size + this.count + graph.size());
            }
        };
        task.run();
        class Local {
            int count;
            void up() { count++; }
        }
        Local local = new Local();
        local.up();
        board[1][2] = local.count;
        for (int[] row : board) for (int cell : row) System.out.print(cell);
        Node[] array = {new Node(5, 2), new Node(4, 1)};
        Arrays.sort(array, (a, b) -> a.to - b.to);
        int index = array[0].to < array[1].to ? array[0].cost : -1, last = index << 2;
        String text = """
            index "last" { %d
            """.formatted(last);
        System.out.print(text + index);
        char c = '"'; int 합계 = c > 'a' ? 1 : 2;
        do { 합계--; } while (합계 > 0);
        System.out.println(합계);
    }
}
