/*
    Java 中，反射机制允许在程序运行和检查类、方法、字段的行为，包括私有成员。
    在使用 frida、XP hook 私有方法时开发者不需要做额外的处理，hook 框架会自动处理私有方法的访问权限。但在调用私有方法和查看/修改私有字段时需要调用 .setAccessible(true) 修改可访问属性。
    */


// 字节六神定位
var free_addr = Module.findExportByName("libc.so", "free");
var metasec_base_addr = Process.findModuleByName("libmetasec_ml.so").base;

Interceptor.attach(metasec_base_addr.add(0x1CD8C4), {
    onEnter: function (args) {
        var free_str = Memory.readCString(args[0]);
        if (free_str != null && free_str.indexOf("X-Argus") >= 0) {
            console.log("0x1CD900 [LR]", this.context.lr - metasec_base_addr);
            console.log("0x1CD900: ", free_str);
        }
    }
});



// 可通过 ActivityThread.currentApplication() 获取当前应用的 Application 对象，再进一步拿到 Context。
function get_context() {
    Java.perform(function () {
        var currentApplication = Java.use("android.app.ActivityThread").currentApplication();
        var context = currentApplication.getApplicationContext();
        console.log("currentApplication:\t", currentApplication);
        console.log("context:\t", context);
        console.log(context.getPackageName());
        console.log(currentApplication.getPackageName());
    });
}

// 主动调用 Log.getStackTraceString()抛出异常，打印 Java 调用堆栈
function showStacks() {
    console.log(
        Java.use("android.util.Log").getStackTraceString(
            Java.use("java.lang.Throwable").$new()
        )
    );
}


// Hex 打印
function hexDump(buffer) {
    var hex = [];
    for (var i = 0; i < buffer.length; i++) {
        var val = buffer[i] & 0xff;
        hex.push((val < 16 ? '0' : '') + val.toString(16));
    }
    return hex.join(' ');
}

// 读取目标文件内容
function read_file(destPath) {
    var File = Java.use("java.io.File");
    var file = File.$new(destPath);
    var fileSize = file.length();
    console.log("[*] File size: " + fileSize + " bytes");

    // 读取文件内容（前 100 字节，避免过大文件）
    var fis = Java.use("java.io.FileInputStream").$new(file);
    var buffer = Java.array('byte', Array(100).fill(0));

    try {
        var bytesRead = fis.read(buffer);
        console.log("[*] bytesRead: " + bytesRead);

        if (bytesRead > 0) {
            var content = Java.use("java.lang.String").$new(buffer, 0, bytesRead, "UTF-8");
            console.log("[*] content: " + content);
        }
    } finally {
        fis.close();
    }
}

// 读取指定地址内容
function read_addr(addr, size) {
    var address = ptr(addr); // 替换为目标地址
    var size = size; // 假设脚本大小约为4KB

    var buffer = Memory.readByteArray(address, size); // 读取二进制数据
    console.log(hexdump(buffer, {
        offset: 0,
        length: size,
        header: true, // 显示头信息
        ansi: true    // 使用 ANSI 高亮
    }));
}

// hexdump 打印字符串地址内容
function print_hex(so_name, addr) {
    var module_addr = Module.findBaseAddress(so_name);
    console.log(`module_addr:\t` + module_addr);
    console.log(hexdump(module_addr.add(addr)));
}


