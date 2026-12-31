// Copyright (c) dendr000. MIT License.
// 시험용: 폴더 안의 v0, v1 ... 의 Main.java 를 메모리에서 한꺼번에 컴파일하고, 하나씩 실행한 출력을 한 줄(Base64)씩 내보낸다.
// class 파일을 쓰지 않아 여러 벌을 빨리 확인할 수 있다. 실행: java RunAll.java 폴더 벌수
import java.io.*;
import java.net.URI;
import java.nio.file.*;
import java.util.*;
import javax.tools.*;

public class RunAll {
    static final Map<String, ByteArrayOutputStream> CLASSES = new HashMap<>();

    static class Output extends SimpleJavaFileObject {
        final String name;
        Output(String name) { super(URI.create("mem:///" + UUID.randomUUID() + ".class"), Kind.CLASS); this.name = name; }
        @Override public OutputStream openOutputStream() {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            synchronized (CLASSES) { CLASSES.put(name, out); }
            return out;
        }
    }

    static class Loader extends ClassLoader {
        @Override protected Class<?> findClass(String name) throws ClassNotFoundException {
            ByteArrayOutputStream out = CLASSES.get(name);
            if (out == null) throw new ClassNotFoundException(name);
            return defineClass(name, out.toByteArray(), 0, out.size());
        }
    }

    public static void main(String[] args) throws Exception {
        int count = Integer.parseInt(args[1]);
        List<File> files = new ArrayList<>();
        for (int i = 0; i < count; i++) files.add(Path.of(args[0], "v" + i, "Main.java").toFile());
        JavaCompiler javac = ToolProvider.getSystemJavaCompiler();
        StandardJavaFileManager standard = javac.getStandardFileManager(null, null, java.nio.charset.StandardCharsets.UTF_8);
        JavaFileManager memory = new ForwardingJavaFileManager<JavaFileManager>(standard) {
            @Override public JavaFileObject getJavaFileForOutput(Location where, String name, JavaFileObject.Kind kind, FileObject sibling) { return new Output(name); }
        };
        if (!javac.getTask(null, memory, null, List.of("-nowarn", "-proc:none", "-Xmaxerrs", "30"), null, standard.getJavaFileObjectsFromFiles(files)).call()) System.exit(1);
        PrintStream real = System.out;
        Loader loader = new Loader();
        for (int i = 0; i < count; i++) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            System.setOut(new PrintStream(out, true, "UTF-8"));
            String error = "";
            try {
                loader.loadClass("v" + i + ".Main").getMethod("main", String[].class).invoke(null, (Object) new String[0]);
            } catch (Throwable t) {
                error = "ERR" + t + t.getCause();
            }
            real.println(Base64.getEncoder().encodeToString((out.toString("UTF-8") + error).getBytes("UTF-8")));
        }
    }
}
