// 五菱 8.2.25，ARM64 隐藏 ELF 专用，其他版本不能直接套偏移。
// 保留 v2 的三处补丁，只简化写法；尚未实机验证。
var patched = false;

// 跳过整个无返回值函数：在函数入口写 RET。
// RET 跳回 X30 保存的返回地址，不会自动把返回值变成 0。
function nopFunc(addr) {
    Memory.patchCode(addr, 4, function (code) {
        // code 是用于写入的地址，pc 是指令实际运行的地址。
        var writer = new Arm64Writer(code, { pc: addr });
        writer.putRet();
        writer.flush();    // 提交 writer 中尚未完成的指令写入。
        writer.dispose();  // 释放 writer 资源。
    });
    console.log("[ret] " + addr);
}

// 检测函数需要返回 0：先清零 X0，再 RET。
// 两条 ARM64 指令，每条 4 字节，共 8 字节。
function returnZero(addr) {
    Memory.patchCode(addr, 8, function (code) {
        var writer = new Arm64Writer(code, { pc: addr });
        writer.putMovRegReg("x0", "xzr");
        writer.putRet();
        writer.flush();
        writer.dispose();
    });
    console.log("[return 0] " + addr);
}

// 函数内部不能随便 RET，因为栈还没恢复。
// 这里写 B 指令，从 addr 跳到该函数原有的后续位置 target。
function jumpTo(addr, target) {
    Memory.patchCode(addr, 4, function (code) {
        var writer = new Arm64Writer(code, { pc: addr });
        writer.putBImm(target);
        writer.flush();
        writer.dispose();
    });
    console.log("[jump] " + addr + " -> " + target);
}

// 找解密后的隐藏 ELF，不能使用外层 libDexHelper.so 的基址。
function findHiddenElf() {
    var ranges = Process.enumerateRanges("r-x");
    var hidden_base = null;

    for (var i = 0; i < ranges.length; i++) {
        var base = ranges[i].base;

        try {
            // 候选映射要能包含下面检查的代码位置。
            if (ranges[i].size < 0x4a4cc + 8) {
                continue;
            }

            // ELF 文件头前四字节：7F 45 4C 46。
            if (base.readU32() != 0x464c457f) {
                continue;
            }

            // 核对两处函数的前两条指令，避免只凭 ELF 魔数误认。
            // 这些数值来自本次解密文件，按小端整数读取。
            if (base.add(0x2e1fc).readU32() != 0xf81c0ffc ||
                base.add(0x2e200).readU32() != 0xa90157f6) {
                continue;
            }
            if (base.add(0x4a4cc).readU32() != 0xa9ba6ffc ||
                base.add(0x4a4d0).readU32() != 0xa90167fa) {
                continue;
            }

            // 核对新增跳转补丁处的原始指令。
            if (base.add(0x1db68).readU32() != 0xb940afe8) {
                continue;
            }

            if (hidden_base != null) {
                console.log("匹配到多个隐藏 ELF，停止 patch");
                return null;
            }
            hidden_base = base;
        } catch (e) {
            // 某个映射读不了，就继续检查下一个。
            continue;
        }
    }
    return hidden_base;
}

function hook_dlopen() {
    var dlopen = Module.findExportByName(null, "android_dlopen_ext");
    if (dlopen == null) {
        console.log("找不到 android_dlopen_ext");
        return;
    }

    Interceptor.attach(dlopen, {
        onEnter: function (args) {
            this.match = false;
            var pathptr = args[0];
            if (pathptr.isNull()) {
                return;
            }

            var path = pathptr.readCString();
            if (path != null && path.indexOf("libDexHelper.so") != -1) {
                this.match = true;
            }
        },
        onLeave: function (retval) {
            if (!this.match || patched || retval.isNull()) {
                return;
            }

            console.log("libDexHelper.so 加载成功");
            var base = findHiddenElf();
            if (base == null) {
                console.log("没有找到符合本次样本特征的隐藏 ELF");
                return;
            }
            console.log("[hidden ELF] " + base);

            // 1. linker 回调检测：返回 0，表示未命中。
            returnZero(base.add(0x2e1fc));

            // 2. 后台 Frida 检测：跳过整个函数。
            nopFunc(base.add(0x4a4cc));

            // 3. 本次日志命中的另一条检查失败处理路径。
            // 跳过 kill 和清零 SP/LR 后跳到 0x79C 的主动崩溃块。
            jumpTo(base.add(0x1db68), base.add(0x1dc94));

            patched = true;
            console.log("[patch 完成]");
        }
    });
}

// 传函数本身，不要写 setImmediate(hook_dlopen())。
setImmediate(hook_dlopen);
