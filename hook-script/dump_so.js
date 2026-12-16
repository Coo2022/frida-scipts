function hook_dlopen_ext(soName) {
    Interceptor.attach(Module.findExportByName(null, "android_dlopen_ext"),
        {
            onEnter: function (args) {
                var pathptr = args[0];
                if (pathptr !== undefined && pathptr != null) {
                    var path = ptr(pathptr).readCString();
                    console.log("load so path:\t" + path);
                    // 查找目标 so
                    if (path.indexOf(soName) >= 0) {
                        this.ishook = true;
                    }
                }
            },
            onLeave: function (retval) {
                if (this.ishook) {
                    this.ishook = false;
                    dump_so(soName);
                }
            }
        }
    );
}


function get_self_process_name() {
    // 通过读取 cmdline 获取进程名
    var openPtr = Module.getExportByName('libc.so', 'open');
    var open = new NativeFunction(openPtr, 'int', ['pointer', 'int']);

    var readPtr = Module.getExportByName("libc.so", "read");
    var read = new NativeFunction(readPtr, "int", ["int", "pointer", "int"]);

    var closePtr = Module.getExportByName('libc.so', 'close');
    var close = new NativeFunction(closePtr, 'int', ['int']);

    var path = Memory.allocUtf8String("/proc/self/cmdline");
    var fd = open(path, 0);
    if (fd != -1) {
        var buffer = Memory.alloc(0x1000);
        var result = read(fd, buffer, 0x1000);
        close(fd);
        result = ptr(buffer).readCString();
        return result;
    }
    return "-1";
}

function dump_so(so_name) {
    var libso = Process.getModuleByName(so_name);
    console.log("[name]:", libso.name);
    console.log("[base]:", libso.base);
    console.log("[size]:", ptr(libso.size));
    console.log("[path]:", libso.path);

    var file_path = "/data/data/" + get_self_process_name() + "/" + libso.name + "_" + libso.base + "_" + ptr(libso.size) + ".so";
    var file_handle = new File(file_path, "wb");
    if (file_handle && file_handle != null) {
        Memory.protect(ptr(libso.base), libso.size, 'rwx');
        var libso_buffer = ptr(libso.base).readByteArray(libso.size);
        file_handle.write(libso_buffer);
        file_handle.flush();
        file_handle.close();
        console.log("[dump]:", file_path);
    }
}


function main() {
    // hook_dlopen_ext("libDexHelper.so");
    // hook_dlopen_ext("libexec.so");
    hook_constrcutor()
}

setImmediate(main);

// frida -U -f com.ct.client -l /Users/yujing/Projects/frida-scripts/hook-script/dump_so.js



// function dump_so(so_name) {  
//     Java.perform(function () {
//         // 获取应用私有目录下 files 路径 
//         var currentApplication = Java.use("android.app.ActivityThread").currentApplication();  
//         var dir = currentApplication.getApplicationContext().getFilesDir().getPath();  
//         var libso = Process.getModuleByName(so_name);  
//         // 利用frida 提供的API Process.getModuleByName 通过so名获取模块，模块中主要包含四个信息，so名，so基址，so大小，so路径  
//         // 根据so基址和大小可以确认so所在内存地址，将指定内存地址保存下来即可
//         console.log("[name]:", libso.name);  
//         console.log("[base]:", libso.base);  
//         console.log("[size]:", ptr(libso.size));  
//         console.log("[path]:", libso.path);  
//         var file_path = dir + "/" + libso.name + "_" + libso.base + "_" + ptr(libso.size) + ".so";  
//         var file_handle = new File(file_path, "wb");  
//         //  通过frida API: Memory.protect 把从so基址开始，size结束的这段内存权限改为可读可写可执行（代码只读可执行不可写，数据可读可写不可执行，字符串数据只读）
//         // 从so基址开始读取so内存大小的字节数组，即整个so中的数据。利用frida API写字节数据，刷新，关闭，选择文件保存路径，即完成了so dump  
//          if (file_handle && file_handle != null) {  
//             Memory.protect(ptr(libso.base), libso.size, 'rwx');  
//             var libso_buffer = ptr(libso.base).readByteArray(libso.size);  
//             file_handle.write(libso_buffer);  
//             file_handle.flush();  
//             file_handle.close();  
//             console.log("[dump]:", file_path);  
//         }  
//     });  
// }
// dump_so("liblogin_encrypt.so")

function dump_memory(base,size) {
    Java.perform(function () {
        var currentApplication = Java.use("android.app.ActivityThread").currentApplication();
        var dir = currentApplication.getApplicationContext().getFilesDir().getPath();
        var file_path = dir + "/dumpmemory.bin";
        var file_handle = new File(file_path, "wb");
        if (file_handle && file_handle != null) {
            Memory.protect(ptr(base),size, 'rwx');
            var libso_buffer = ptr(base).readByteArray(size);
            file_handle.write(libso_buffer);
            file_handle.flush();
            file_handle.close();
            console.log("[dump]:", file_path);
        }
    });
}
// dump_memory(0xbb25a208-2048,4096);