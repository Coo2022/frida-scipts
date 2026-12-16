// 新版梆梆加固 bypass 检测脚本 v8

var hidden_base = null;
var patched = false;
var callbacks = [];

var termination_offsets = [
    // 0x17558,
    // 0x17614,
    // 0x176ec,
    // 0x17a7c,
    // 0x17af0,
    0x190a0,
    // 0x1925c,
    // 0x19420,
    // 0x25fb0,
    // 0x4f3a0,
    // 0x4f5d4,
    // 0x4febc,
    // 0x55368,
    // 0x56588
];

function patch_mov_x0_zero(addr) {
    Memory.patchCode(addr, 4, function (code) {
        var writer = new Arm64Writer(code, { pc: addr });
        writer.putMovRegReg("x0", "xzr");
        writer.flush();
    });
}

function patch_hidden_elf() {
    if (patched || hidden_base == null) {
        return;
    }

    var cb = new NativeCallback(function (a0, a1, a2) {
        return 0;
    }, "int64", ["int64", "uint32", "int"]);

    callbacks.push(cb);
    Interceptor.replace(hidden_base.add(0x1304c), cb);

    termination_offsets.forEach(function (offset) {
        patch_mov_x0_zero(hidden_base.add(offset));
    });

    patched = true;
    console.log("[patch ok]:", hidden_base);
}

function find_hidden_elf() {
    Process.enumerateRanges("r-x").forEach(function (range) {
        if (patched || Process.findModuleByAddress(range.base) != null) {
            return;
        }

        try {
            if (range.base.readU32() == 0x464c457f) {
                hidden_base = range.base;
                patch_hidden_elf();
            }
        } catch (e) {
        }
    });
}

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

// frida -H 127.0.0.1:1234 -f com.moutai.mall -l /Users/yujing/Projects/frida-scripts/targets/bangbang/bangbang_bypass_v8.js
// frida -U -f com.moutai.mall -l /Users/yujing/Projects/frida-scripts/targets/bangbang/bangbang_bypass_v8.js

setImmediate(function () {
    hook_dlopen("libDexHelper.so");
});
