// Copyright (c) dendr000. MIT License.
import java.util.*;

interface Shape {
    double area();
    default String label() { return "shape " + area(); }
}

abstract class Base implements Shape {
    protected int id;
    static int count = 0;
    Base(int id) { this.id = id; count++; }
    abstract String tag();
    int next() { return id + 1; }
}

class Box extends Base {
    private final double w, h;
    int[] sizes = {1, 2, 3}, extra[] = {{4}, {5}};
    Box(int id, double w, double h) {
        super(id);
        this.w = w;
        this.h = h;
    }
    public double area() { return w * h; }
    String tag() { return "box" + id + sizes.length + extra[1][0]; }
    static Box square(int id, double w) { return new Box(id, w, w); }
}

class Ring extends Base {
    double r;
    Ring(int id, double r) { super(id); this.r = r; }
    public double area() { return r * r * 3; }
    String tag() { int id = 7; return "ring" + id + this.id + super.next(); }
}

enum Level {
    LOW(1), MID(5) { int bonus() { return 50; } }, HIGH(9);
    final int point;
    Level(int point) { this.point = point; }
    int bonus() { return point * 2; }
}

public class Main {
    static int total;
    int value = 3;
    static final int LIMIT = 4;

    static int grade(Level level) {
        switch (level) {
            case LOW: return level.point;
            case MID:
                int half = level.bonus() / 2;
                return half;
            default:
                half = 2;
                return half + Level.HIGH.point;
        }
    }

    static String name(Level level) {
        return switch (level) {
            case LOW -> "low";
            case MID, HIGH -> {
                String text = "up";
                yield text + level.point;
            }
        };
    }

    int value(int value) {
        this.value += value;
        return this.value + value;
    }

    public static void main(String[] args) {
        List<Base> list = new ArrayList<>();
        list.add(new Box(1, 2, 3));
        list.add(Box.square(2, 4));
        list.add(new Ring(3, 2));
        for (Base item : list) {
            System.out.println(item.tag() + " " + item.area() + " " + item.label() + " " + item.next() + " " + item.id);
            total += item.id;
        }
        for (int i = 0; i < LIMIT; i++) total += i;
        for (int i = 0, j = 5; i < j; i++, j--) total += i * j;
        // total 은 주석이라 그대로: list, item
        System.out.println("total " + total + " list " + list.size() + Base.count);
        for (Level level : Level.values()) System.out.println(grade(level) + name(level) + level.bonus() + level.ordinal());
        Main main = new Main();
        System.out.println(main.value(2) + main.value);
        Object thing = list.get(0);
        if (thing instanceof Box box && box.id == 1) System.out.println(box.area());
        System.out.println(((Box) thing).sizes[1] + ((Base) thing).id);
        outer:
        for (int a = 0; a < 3; a++) {
            for (int b = 0; b < 3; b++) {
                if (b == 1) continue outer;
                System.out.println(a + "" + b);
            }
        }
        try {
            int zero = 0;
            System.out.println(1 / zero);
        } catch (ArithmeticException | NullPointerException error) {
            System.out.println(error.getMessage());
        } finally {
            int zero = 1;
            System.out.println(zero);
        }
    }
}
