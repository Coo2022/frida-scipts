# 新版梆梆加固隐藏 ELF Dump 与 Frida 检测绕过分析
本文记录一次从壳 so 分析、运行时 dump 隐藏 ELF、IDA 定位检测点，到 Frida patch 绕过的完整过程。

样本场景：

+ App 包名：`com.moutai.mall`
+ 壳 so：`libDexHelper.so`
+ Frida：`16.4.2`
+ dump 脚本：`/Users/yujing/Projects/frida-scripts/targets/bangbang/bangbang_new.js`
+ bypass 脚本：`/Users/yujing/Projects/frida-scripts/targets/bangbang/bangbang_bypass_v8.js`
+ 隐藏 ELF IDA 库：`/Users/yujing/Desktop/bangbang_anon_0x721e3f9000_size_106000.bin.i64`

## 0x00 现象
旧版本绕过思路主要集中在 `clone` / `pthread_create` 线程入口上。新版中直接套老脚本会出现两个问题：

1. `Process.findModuleByAddress(thread_func)` 可能返回 `null`。
2. 即使拦掉部分线程入口，进程仍然会被杀掉。

示例日志：

```latex
TypeError: cannot read property 'name' of null
...
[_exit]: -1
0x72271ad320 libopenjdk.so!0x2c320
0x72271acb04 libopenjdk.so!UNIXProcess_forkAndExec+0x474
...
Process terminated
```

这里第一个异常已经暴露了关键信号：线程函数地址不属于 Frida 已识别的普通 so 模块。也就是说，新版不是简单在 `libDexHelper.so` 的正常映射段里执行检测，而是运行时加载了一个匿名映射的隐藏 ELF。

## 0x01 壳 so 的主加载流程
IDA 打开外层壳 so 后，入口函数会先找自身基址，再进入主加载函数。

文章中的入口逻辑可以简化成：

```c
__int64 sub_4780()
{
    _DWORD *p;
    void *libc_handle;

    for (p = (_DWORD *)((unsigned __int64)sub_4780 & 0xfffffffffffff000);
         *p != 0x464c457f;
         p -= 1024) {
    }

    shell_base = (__int64)p;

    libc_handle = dlopen("libc.so", 2);
    g_scanf = dlsym(libc_handle, "sscanf");

    dword_15040 = 0x8000;
    dword_15064 = 0x1608;
    dword_15078 = 0x877;
    dword_15030 = 0x159000;
    dword_15088 = 0x15b000;
    dword_15084 = 0x15c000;
    dword_1507C = 0x1181dd;

    return sub_33F8();
}
```

关键点：

+ `0x464c457f` 是 ELF magic，也就是内存里 `7f 45 4c 46` 按小端读取后的值。
+ 入口函数从自身所在页向低地址扫描，直到找到 ELF 头，得到外层壳 so 的基址。
+ `sub_33F8` 是核心加载函数，作用相当于一个 mini linker。

### sub_33F8 的职责
`sub_33F8` 主要做几件事：

1. 读取 `/proc/self/maps`。
2. 根据 `shell_base` 找到当前壳 so 对应的 maps 行。
3. 从 maps 行取出 `libDexHelper.so` 在磁盘上的真实路径。
4. 从外层 so 文件固定偏移读取密钥和加密数据。
5. 解密出隐藏 ELF 的 ELF header。
6. 解析 Program Header。
7. 对每个 `PT_LOAD` 段执行 `mmap`、读取、XOR 解密。
8. 执行重定位、处理依赖库、恢复段权限。
9. 最终进入隐藏 ELF 的初始化和检测逻辑。

获取壳 so 路径的逻辑类似：

```c
FILE *fp = fopen("/proc/self/maps", "r");

while (fgets(line, 1024, fp)) {
    sscanf(line, "%lx-%lx %s %s %s %s %s",
           &start, &end, perm, tmp1, tmp2, tmp3, so_path);

    if (start <= shell_base && shell_base < end) {
        break;
    }
}

close(fp);
fd = open(so_path, 0x80000);
```

这样做的原因是 Android 上 app 安装路径带随机目录，壳代码不能写死完整路径，只能从 maps 里反查当前 so 的真实文件路径。

### 隐藏 ELF 的解密
壳 so 先从固定偏移读取一段数据作为密钥，再读取加密的 ELF header：

```c
pread(fd, &key_buf, 0x14, 0x1181dd);
pread(fd, elf_header_buf, 0x40, 0x8000);
sub_3184(elf_header_buf, 0x8000);  // 变种 RC4
```

解密后能看到标准 ELF header：

```latex
7F454C460201010000000000000000000300B700...
```

后续 `PT_LOAD` 段内容使用简单 XOR：

```c
char *sub_2B1C(char *buf, int start, int size)
{
    char *p = buf + start;

    for (int i = 0; i < size; i++) {
        p[i] ^= 0x41;
    }

    return p;
}
```

这说明隐藏 ELF 不是普通 `dlopen` 出来的 so，而是壳自己把加密内容解出来后，映射到匿名内存里执行。

## 0x02 如何判断存在隐藏 ELF
运行时如果只看模块列表，隐藏 ELF 不会出现在普通 module 列表里。原因是它不是系统 linker 通过常规 `dlopen` 注册出来的 so，而是壳自己 `mmap` 出来的匿名可执行内存。

判断隐藏 ELF 的核心条件：

1. 内存段权限是可执行：`r-x`。
2. 该地址不属于 Frida 识别出来的任何普通模块：`Process.findModuleByAddress(range.base) == null`。
3. 段开头是 ELF magic：`range.base.readU32() == 0x464c457f`。

对应 Frida 代码：

```javascript
Process.enumerateRanges("r-x").forEach(function (range) {
    var mod = Process.findModuleByAddress(range.base);
    if (mod != null) {
        return;
    }

    try {
        var magic = range.base.readU32();
        if (magic == 0x464c457f) {
            console.log("[find anon elf]:", range.base, ptr(range.size));
        }
    } catch (e) {
    }
});
```

实际运行结果：

```latex
libDexHelper.so 加载成功
libDexHelper.so base: 0x71a3699000
[find anon elf]: 0x721e3f9000 0x106000
[dump]: /data/data/com.moutai.mall/files/bangbang_anon_0x721e3f9000_size_106000.bin
```

这里的 `0x721e3f9000` 是隐藏 ELF 的运行时基址，`0x106000` 是映射大小。

## 0x03 为什么选择 dlopen onLeave 后 dump
壳 so 是通过 `android_dlopen_ext` 被系统加载的。隐藏 ELF 的释放和初始化发生在壳 so 加载之后的 constructor / `JNI_OnLoad` 流程里。

因此 dump 时机选择：

+ `onEnter`：只能知道即将加载 `libDexHelper.so`，隐藏 ELF 未必已经释放。
+ `onLeave`：`libDexHelper.so` 已经加载完成，可以开始扫描匿名可执行 ELF。

hook 逻辑：

```javascript
function hook_dlopen(so_name) {
    Interceptor.attach(Module.findExportByName(null, "android_dlopen_ext"), {
        onEnter: function (args) {
            var pathptr = args[0];
            if (pathptr !== undefined && pathptr != null) {
                var path = ptr(pathptr).readCString();
                if (path.indexOf(so_name) !== -1) {
                    this.match = true;
                }
            }
        },
        onLeave: function (retval) {
            if (this.match) {
                dump_anon_elf();
            }
        }
    });
}
```

`this.match` 是为了只在目标 so 加载完成后执行 dump，避免每次系统加载其他 so 时都扫描。

## 0x04 Dump 脚本逐段解释
完整 dump 脚本路径：

```latex
/Users/yujing/Projects/frida-scripts/targets/bangbang/bangbang_new.js
```

下面是带注释版。

```javascript
// 记录已经 dump 过的匿名 ELF，避免同一个 range 重复写文件
var dumped = {};

function get_process_name() {
    // 通过 libc 的 open/read/close 读取 /proc/self/cmdline
    // 这样可以拿到当前 app 包名，例如 com.moutai.mall
    var openPtr = Module.findExportByName("libc.so", "open");
    var readPtr = Module.findExportByName("libc.so", "read");
    var closePtr = Module.findExportByName("libc.so", "close");

    var open = new NativeFunction(openPtr, "int", ["pointer", "int"]);
    var read = new NativeFunction(readPtr, "int", ["int", "pointer", "int"]);
    var close = new NativeFunction(closePtr, "int", ["int"]);

    var path = Memory.allocUtf8String("/proc/self/cmdline");
    var fd = open(path, 0);
    if (fd == -1) {
        return "-1";
    }

    var buffer = Memory.alloc(0x100);
    var size = read(fd, buffer, 0x100);
    close(fd);

    if (size > 0) {
        return buffer.readCString();
    }

    return "-1";
}
```

这里不直接写死 `/data/data/com.moutai.mall/files`，而是从 `/proc/self/cmdline` 读取当前进程名，再拼接 app 私有目录。这样换包名时脚本也能复用。

```javascript
function dump_range(base, size) {
    var process_name = get_process_name();
    if (process_name == "-1") {
        console.log("get process name failed");
        return;
    }

    // dump 到 app 自己的 files 目录，权限更稳定
    // /data/local/tmp 在部分环境下可能没有写权限
    var file_path = "/data/data/" + process_name + "/files/bangbang_anon_" + base + "_size_" + size.toString(16) + ".bin";
    var file_handle = new File(file_path, "wb");

    if (file_handle && file_handle != null) {
        // 从目标进程内存直接读取匿名 ELF 的完整 range
        var buffer = ptr(base).readByteArray(size);
        file_handle.write(buffer);
        file_handle.flush();
        file_handle.close();
        console.log("[dump]:", file_path);
    }
}
```

文件名里保留了 `base` 和 `size`，后续能直接对应运行日志和 IDA 分析。

```javascript
function dump_anon_elf() {
    Process.enumerateRanges("r-x").forEach(function (range) {
        // 如果 Frida 能把该地址归属到普通 module，说明它不是隐藏 ELF
        var mod = Process.findModuleByAddress(range.base);
        if (mod != null) {
            return;
        }

        // 避免重复 dump
        if (dumped[range.base] !== undefined) {
            return;
        }

        try {
            // ELF magic: 7f 45 4c 46，小端读取为 0x464c457f
            var magic = range.base.readU32();
            if (magic == 0x464c457f) {
                dumped[range.base] = range.size;
                console.log("[find anon elf]:", range.base, ptr(range.size));
                dump_range(range.base, range.size);
            }
        } catch (e) {
        }
    });
}
```

这一段就是 dump 的核心：扫描可执行匿名内存，找 ELF 头。

```javascript
function hook_dlopen(so_name) {
    Interceptor.attach(Module.findExportByName(null, "android_dlopen_ext"), {
        onEnter: function (args) {
            var pathptr = args[0];
            if (pathptr !== undefined && pathptr != null) {
                var path = ptr(pathptr).readCString();
                if (path.indexOf(so_name) !== -1) {
                    this.match = true;
                }
            }
        },
        onLeave: function (retval) {
            if (this.match) {
                console.log(so_name, "加载成功");
                var base = Module.findBaseAddress("libDexHelper.so");
                console.log("libDexHelper.so base:", base);
                dump_anon_elf();
            }
        }
    });
}

setImmediate(function () {
    hook_dlopen("libDexHelper.so");
});
```

注意：这里 hook 的是壳 so 加载完成，不是隐藏 ELF 加载完成。隐藏 ELF 不经过系统 linker 的标准模块注册，所以后续只能通过内存 range 扫描发现。

## 0x05 Dump 后如何在 IDA 分析
把 dump 出来的文件拉出来，用 IDA 打开：

```latex
/data/data/com.moutai.mall/files/bangbang_anon_0x721e3f9000_size_106000.bin
```

IDA 当前信息：

```latex
input_file: /Users/yujing/Desktop/bangbang_anon_0x721e3f9000_size_106000.bin
imagebase: 0x0
```

因为 IDA 里 imagebase 是 `0x0`，所以 IDA 地址就是隐藏 ELF 的相对偏移。

运行时地址和 IDA 偏移的换算关系：

```latex
runtime_addr = hidden_base + ida_offset
ida_offset   = runtime_addr - hidden_base
```

例如：

```latex
hidden_base = 0x721e3c1000
sub_1304C runtime = 0x721e3d404c
offset = 0x721e3d404c - 0x721e3c1000 = 0x1304c
```

IDA 里确认到的关键函数：

```latex
0x1304c sub_1304C
0x2c300 位于 sub_2BCD0 内
0x4a4b4 sub_4A4B4
0x4312c sub_4312C
0x553d0 位于 sub_547C8 内
0x55c70 sub_55C70
0x60b68 sub_60B68
0x55368 sub_547C8 内的 SVC 0
0x56588 sub_55C70 内的 SVC 0
0x190a0 sub_14B34 内的 SVC 0
0x19420 sub_14B34 内的 SVC 0
```

## 0x06 隐藏 ELF 内检测逻辑
运行 v7 时记录到隐藏 ELF 创建了多个线程：

```latex
[pthread_create]: 0x721e3ed300 offset: 0x2c300
[pthread_create]: 0x721e40b4b4 offset: 0x4a4b4
[pthread_create]: 0x721e40412c offset: 0x4312c
[pthread_create]: 0x721e4163d0 offset: 0x553d0
[pthread_create]: 0x721e416c70 offset: 0x55c70
[pthread_create]: 0x721e421b68 offset: 0x60b68
```

这些线程入口说明隐藏 ELF 里存在多条检测/初始化路径，但不能简单认为所有线程都是检测线程。

### 不能粗暴跳过所有线程
`0x60b68` 对应 `sub_60B68`，其后进入 `sub_60BA0`。该函数里能看到：

```latex
assets/meta-data/manifest.mf
assets/meta-data/rsa.pub
assets/meta-data/rsa.sig
META-INF/MANIFEST.MF
```

这更像签名、manifest 或壳自身完整性相关初始化。如果像 v1 那样把所有隐藏 ELF 线程都跳过，会把正常初始化也破坏掉。

### sub_1304C：检测判定点
文章中通过 Stalker trace 发现调用链最终落到 `sub_1304C`。这个函数不是单纯的线程入口，而更像检测逻辑的结果判断/分发点。

绕过方式是直接替换该函数，让它返回 `0`：

```javascript
var cb = new NativeCallback(function (a0, a1, a2) {
    return 0;
}, "int64", ["int64", "uint32", "int"]);

Interceptor.replace(hidden_base.add(0x1304c), cb);
```

这里的重点是：

+ patch 位置是隐藏 ELF 基址加偏移：`hidden_base.add(0x1304c)`。
+ 返回值固定为 `0`，让上层认为检测未命中或状态正常。
+ callback 要保存到全局数组，避免 JS 对象被 GC 回收。

### 直接 syscall 终止点
只处理 `sub_1304C` 还不够。新版隐藏 ELF 里还有直接 `svc #0` 调内核 syscall 杀进程的点。

Android arm64 syscall 号放在 `x8` 寄存器中。终止类 syscall 主要包括：

```latex
93  exit
94  exit_group
129 kill
130 tkill
131 tgkill
```

文章里通过内核监控确认过关键点：

```latex
0x190a0
0x19420
```

后续用 IDA 扫描所有 `svc` 并回溯 `x8`，得到完整 patch 列表：

```latex
0x17558
0x17614
0x176ec
0x17a7c
0x17af0
0x190a0
0x1925c
0x19420
0x25fb0
0x4f3a0
0x4f5d4
0x4febc
0x55368
0x56588
```

这些位置的指令都是 `SVC 0`，例如 IDA 确认：

```latex
0x55368 sub_547C8 SVC 0
0x56588 sub_55C70 SVC 0
0x190a0 sub_14B34 SVC 0
0x19420 sub_14B34 SVC 0
```

patch 方式不是直接 `ret`，而是把 `svc #0` 改成：

```z80
mov x0, xzr
```

这样 syscall 不会执行，同时返回值 `x0 = 0`，对调用者来说像是调用成功。

Frida 代码：

```javascript
function patch_mov_x0_zero(addr) {
    Memory.patchCode(addr, 4, function (code) {
        var writer = new Arm64Writer(code, { pc: addr });
        writer.putMovRegReg("x0", "xzr");
        writer.flush();
    });
}
```

## 0x07 为什么前几个版本没有成功
### v1：跳过太多线程
v1 跳过了所有隐藏 ELF 线程：

```latex
0x2c300
0x4a4b4
0x4312c
0x553d0
0x55c70
0x60b68
```

问题是 `0x60b68` 不是应该跳过的检测线程，而是进入 `sub_60BA0` 的初始化路径。跳过它会破坏壳自身逻辑。

### v2：offset key 没匹配上
v2 日志里全是：

```latex
[allow pthread_create]: ...
```

说明目标 offset 没有命中，实际没有替换线程入口。

### v3：只处理线程，不处理 syscall 终止
v3 替换了部分线程入口，但仍然出现：

```latex
[_exit]: -1
0x72271ad320 libopenjdk.so!0x2c320
0x72271acb04 libopenjdk.so!UNIXProcess_forkAndExec+0x474
```

更关键的是，隐藏 ELF 内部存在直接 `svc #0` 调 `kill/tkill/tgkill/exit` 的路径。只拦线程入口挡不住这种直接杀进程。

### v4：方向偏到 Java exec
v4 看到：

```latex
[Runtime.exec]: /system/xbin/which,su
[Runtime.exec]: sh
```

这说明样本确实会走 Java 层命令执行检查，但 v7 成功说明它不是本次 Frida 检测绕过的核心点。v4 中对 `Runtime.exec` 抛异常，反而可能破坏正常流程。

### v7 成功的原因
v7 做对了两个点：

```latex
[replace]: sub_1304C 0x721e3d404c
[patch]: termination syscall #1 0x17558 ...
...
[patch]: termination syscall #14 0x56588 ...
```

也就是：

+ 检测判定点返回正常值。
+ 所有已知终止 syscall 点不再进入内核。

## 0x08 最终精简 bypass 脚本
最终脚本路径：

```latex
/Users/yujing/Projects/frida-scripts/targets/bangbang/bangbang_bypass_v8.js
```

下面是带注释版。

```javascript
// 隐藏 ELF 的运行时基址，找到后赋值
var hidden_base = null;

// 防止重复 patch
var patched = false;

// 保存 NativeCallback，避免被 JS GC 回收
var callbacks = [];

// 隐藏 ELF 内所有需要 patch 的终止 syscall offset
// IDA imagebase 是 0，所以这里直接使用 IDA 里的相对地址
var termination_offsets = [
    0x17558,
    0x17614,
    0x176ec,
    0x17a7c,
    0x17af0,
    0x190a0,
    0x1925c,
    0x19420,
    0x25fb0,
    0x4f3a0,
    0x4f5d4,
    0x4febc,
    0x55368,
    0x56588
];
```

这组 offset 是文档中最重要的固定点。如果 dump 后 IDA imagebase 不是 `0`，或者样本版本变化，需要重新确认 offset。

```javascript
function patch_mov_x0_zero(addr) {
    Memory.patchCode(addr, 4, function (code) {
        var writer = new Arm64Writer(code, { pc: addr });

        // 把当前位置 4 字节 ARM64 指令改成：
        // mov x0, xzr
        //
        // 原位置是 svc #0，负责进入内核执行 syscall。
        // 改完后不再触发 syscall，同时返回值 x0 为 0。
        writer.putMovRegReg("x0", "xzr");
        writer.flush();
    });
}
```

这里 patch 的粒度是 4 字节，因为 ARM64 指令固定 4 字节。

```javascript
function patch_hidden_elf() {
    if (patched || hidden_base == null) {
        return;
    }

    // sub_1304C 是检测判定/分发点。
    // 固定返回 0，让上层认为检测未命中。
    var cb = new NativeCallback(function (a0, a1, a2) {
        return 0;
    }, "int64", ["int64", "uint32", "int"]);

    callbacks.push(cb);
    Interceptor.replace(hidden_base.add(0x1304c), cb);

    // 批量 patch 终止 syscall
    termination_offsets.forEach(function (offset) {
        patch_mov_x0_zero(hidden_base.add(offset));
    });

    patched = true;
    console.log("[patch ok]:", hidden_base);
}
```

`sub_1304C` 和 syscall patch 必须在隐藏 ELF 加载出来之后执行，所以不能在脚本启动时直接 patch 固定地址。

```javascript
function find_hidden_elf() {
    Process.enumerateRanges("r-x").forEach(function (range) {
        // 已经 patch 过就不再扫描
        // 如果地址属于普通 module，也跳过
        if (patched || Process.findModuleByAddress(range.base) != null) {
            return;
        }

        try {
            // 判断匿名可执行段开头是否是 ELF magic
            if (range.base.readU32() == 0x464c457f) {
                hidden_base = range.base;
                patch_hidden_elf();
            }
        } catch (e) {
        }
    });
}
```

这里和 dump 脚本的隐藏 ELF 判断逻辑一致，只是找到后不写文件，而是直接 patch。

```javascript
function hook_dlopen(so_name) {
    Interceptor.attach(Module.findExportByName(null, "android_dlopen_ext"), {
        onEnter: function (args) {
            var pathptr = args[0];
            if (pathptr !== undefined && pathptr != null) {
                var path = ptr(pathptr).readCString();
                if (path.indexOf(so_name) !== -1) {
                    this.match = true;
                }
            }
        },
        onLeave: function (retval) {
            if (this.match) {
                find_hidden_elf();
            }
        }
    });
}

setImmediate(function () {
    hook_dlopen("libDexHelper.so");
});
```

最终执行命令：

```bash
frida -H 127.0.0.1:1234 -f com.moutai.mall -l /Users/yujing/Projects/frida-scripts/targets/bangbang/bangbang_bypass_v8.js
```

## 0x09 验证结果
v7 验证日志：

```latex
libDexHelper.so 加载成功
libDexHelper.so base: 0x71a6884000
[hidden elf]: 0x721e3c1000 0x106000
[replace]: sub_1304C 0x721e3d404c
[patch]: termination syscall #1 0x17558 0x721e3d8558
...
[patch]: termination syscall #14 0x56588 0x721e417588
[pthread_create]: 0x721e3ed300 offset: 0x2c300
[pthread_create]: 0x721e40b4b4 offset: 0x4a4b4
[pthread_create]: 0x721e40412c offset: 0x4312c
[pthread_create]: 0x721e4163d0 offset: 0x553d0
[pthread_create]: 0x721e416c70 offset: 0x55c70
[pthread_create]: 0x721e421b68 offset: 0x60b68
Frida
{
    "version": "16.4.2"
}
```

虽然日志中仍然能看到一次：

```latex
[_exit]: -1
libopenjdk.so!UNIXProcess_forkAndExec
```

但进程没有被杀，Frida 交互仍然可用。这说明该 `_exit` 更像子进程 exec 失败路径，不是主进程被隐藏 ELF 检测杀掉的根因。

## 0x0A 复盘结论
新版梆梆这里的核心变化是：

1. 壳 so 不直接暴露完整逻辑。
2. 外层 `libDexHelper.so` 内置 mini linker。
3. 真正逻辑运行时解密并映射到匿名可执行内存。
4. 检测逻辑和终止逻辑都在隐藏 ELF 中。
5. 老版本单纯 hook `clone` / `pthread_create` 的方案不稳定，因为线程入口里既有检测逻辑，也有正常初始化逻辑。
6. 正确切入点是先 dump 隐藏 ELF，再用 IDA 按隐藏 ELF 的相对 offset 分析。
7. 本样本最终绕过点是：
    - `sub_1304C` 返回 `0`
    - 14 个终止 syscall 的 `svc #0` 改成 `mov x0, xzr`

后续遇到同类变种时，推荐流程：

```latex
1. hook android_dlopen_ext，等壳 so onLeave
2. 扫描匿名 r-x ELF
3. dump 到 app 私有目录
4. IDA imagebase 设为 0 分析
5. 用 pthread_create 日志辅助定位线程入口，但不要直接全跳
6. 用 Stalker 或调用链定位检测判定函数
7. 扫描所有 svc，回溯 x8，过滤 exit/exit_group/kill/tkill/tgkill
8. 生成 Frida patch
9. 运行验证，如果仍退出，再补扫遗漏的 syscall 或 native abort 路径
```
