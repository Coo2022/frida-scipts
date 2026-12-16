// frida -U -f com.sdu.didi.psnger -l com.sdu.didi.psnger.js

// adb forward tcp:37042 tcp:37042
// frida -H 127.0.0.1:37042 -f com.sdu.didi.psnger -l com.sdu.didi.psnger.js

// function hook_dlopen() {
//     Interceptor.attach(Module.findExportByName(null, "android_dlopen_ext"),
//         {
//             onEnter: function (args) {
//                 // android_dlopen_ext 的第一个参数是so的路径指针
//                 var pathptr = args[0];
//                 var path = ptr(pathptr).readCString();
//                 if (pathptr !== undefined && pathptr != null) {
//                     // 打印加载so的路径
//                     console.log("load so:\t" + path);
//                 }
//             }
//         }
//     );
// }

function hook_pthread(){
    var pthread_create_addr = Module.findExportByName(null, 'pthread_create')


    Interceptor.attach(pthread_create_addr,{
        onEnter:function (args){
            // pthread_create 的第二个参数是线程函数的地址
            var so_name = Process.findModuleByAddress(args[2]).name;
            var so_base = Process.findModuleByAddress(args[2]).base;
            var offset = args[2].sub(so_base);

            console.log('find thread_func:' + args[2] + '\toffset:\t' + offset);

            // 替换偏移地址为 0x127f1 的函数实现
            if (args[2].toString().charAt(7) === "7" && args[2].toString().charAt(8) === "f" && args[2].toString().charAt(9) === "1"){
                Interceptor.replace(args[2], new NativeCallback(function (){
                    console.log("0x127f1 is replace");
                }, "void", []));
            }
            // 替换偏移地址为 0x11e1d 的函数实现
            if (args[2].toString().charAt(7) === "e" && args[2].toString().charAt(8) === "1" && args[2].toString().charAt(9) === "d"){
                Interceptor.replace(args[2], new NativeCallback(function (){
                    console.log("0x11e1d is replace");
                }, "void", []));
            }
        }
    })
}

function hook_dlopen(){
    Interceptor.attach(Module.findExportByName(null, "android_dlopen_ext"),
        {
            onEnter: function (args) {
                // android_dlopen_ext 的第一个参数是so的路径指针
                var pathptr = args[0];
                var path = ptr(pathptr).readCString();

                if(path.indexOf("libmsaoaidsec") > -1){
                    hook_constrcutor();
                }
            }
        }
    );
}

// 标志位，防止多次替换
var isHooked = false;
function hook_constrcutor(){
    // 枚举linker64的符号表，找到 call_constructor 函数
    var symbols = Process.findModuleByName("linker").enumerateSymbols();
    var call_constructors = null;
    for (let i = 0; i < symbols.length; i++) {
        var symbol = symbols[i];
        if (symbol.name.indexOf("_dl__ZN6soinfo17call_constructorsEv") > -1){
            call_constructors = symbol.address;
        }
    }
    console.log("find call_constructors func arr:\t", call_constructors);

    Interceptor.attach(call_constructors,{
        onEnter:function (args){

            var target_soAddr = Module.findBaseAddress("libmsaoaidsec.so");
            if(target_soAddr != null){
                if (!isHooked){
                    isHooked = true;
                    Interceptor.replace(target_soAddr.add(0x127F0 + 1), new NativeCallback(function (){
                        console.log(`0x127F0 replace Success！`)
                    },"void",[]))
                }
            }
        }
    });
}

function main(){
    hook_dlopen();
}

setImmediate(main)




// function hook_pthread(){
//     var pthread_create_addr = Module.findExportByName(null, 'pthread_create')
//     var pthread_create = new NativeFunction(pthread_create_addr, "int", ["pointer", "pointer", "pointer", "pointer"]);
//
//     Interceptor.replace(pthread_create_addr, new NativeCallback(function (parg0, parg1, parg2, parg3) {
//         var so_name = Process.findModuleByAddress(parg2).name;
//         var so_path = Process.findModuleByAddress(parg2).path;
//         var so_base = Module.getBaseAddress(so_name);
//         var offset = parg2 - so_base;
//         // var PC = 0;
//         if ((so_name.indexOf("libmsaoaidsec.so") > -1)) {
//             console.log("find thread func offset", so_name, parg2);
//             return 0;
//         }
//         return pthread_create(parg0, parg1, parg2, parg3);
//     }, "int", ["pointer", "pointer", "pointer", "pointer"]))
// }
//
// function dump_so(so_name) {
//     Java.perform(function () {
//         var currentApplication = Java.use("android.app.ActivityThread").currentApplication();
//         var dir = currentApplication.getApplicationContext().getFilesDir().getPath();
//         /*
//         获取私有目录下的files目录
//          */
//         var libso = Process.getModuleByName(so_name);
//         /*
//         利用frida 提供的API Process.getModuleByName 通过so名字得到模块，模块中主要包含四个信息，so名字，so基址，so大小，so路径
//         根据so基址和大小可以目标so所在内存地址，将指定内存地址保存下来即可
//          */
//         console.log("[name]:", libso.name);
//         console.log("[base]:", libso.base);
//         console.log("[size]:", ptr(libso.size));
//         console.log("[path]:", libso.path);
//         var file_path = dir + "/" + libso.name + "_" + libso.base + "_" + ptr(libso.size) + ".so";
//         /*
//         构建文件路径，用于后面so保存
//          */
//         var file_handle = new File(file_path, "wb");
//         /*
//         首先通过frida API: Memory.protect 把从so基址开始，size结束的这段内存权限改为可读可写可执行（代码只读可执行不可写，数据可读可写不可执行，字符串数据只读）
//         从so基址开始读取so内存大小的字节数组，即整个so中的数据
//         利用frida API写字节数据，刷新，关闭，选择文件保存路径，即完成了so dump
//          */
//         if (file_handle && file_handle != null) {
//             Memory.protect(ptr(libso.base), libso.size, 'rwx');
//             var libso_buffer = ptr(libso.base).readByteArray(libso.size);
//             file_handle.write(libso_buffer);
//             file_handle.flush();
//             file_handle.close();
//             console.log("[dump]:", file_path);
//         }
//     });
// }
//
// function patch_frida(){
//     var add_module = Process.findModuleByName("libmsaoaidsec.so");
//     console.log(`addr_module:\t` + add_module.name)
//     if (add_module != null){
//         Interceptor.replace(addr_module.add(0x127F0 + 1), new NativeFunction(function (){
//             console.log("replace Success!");
//         },"void",[]))
//     }
// }
//
//
//
//
//
