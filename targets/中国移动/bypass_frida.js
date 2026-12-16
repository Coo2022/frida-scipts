// 中国移动 9.9.5 frida 检测绕过

// hook android_dlopen_ext
function hook_dlopen() {
    Interceptor.attach(Module.findExportByName(null, "android_dlopen_ext"),
        {
            onEnter: function (args) {
                var pathptr = args[0];
                if (pathptr !== undefined && pathptr != null) {
                    var path = ptr(pathptr).readCString();
                    console.log("load so:\t" + path);
                }
            }
        }
    );
}

// hook_pthread_create 打印线程函数
function hook_pthread_create() {
    Interceptor.attach(Module.findExportByName("libc.so", "pthread_create"), {
        onEnter(args) {
            var so_name = Process.findModuleByAddress(args[2]).name;
            var so_base = Process.findModuleByAddress(args[2]).base;
            var offset = args[2].sub(so_base);

            console.log(`${so_name} thread_func addr\t` + args[2]  + "\toffset:\t" + offset);

            // 依次 patch libexec.so 中的函数
            if(args[2].toString().charAt(7) === "2" && args[2].toString().charAt(8) === "5" && args[2].toString().charAt(9) === "d"){
                Interceptor.replace(args[2], new NativeCallback(function (){
                    console.log(`0x3025d replace Success`)
                },"void", []))
            }

            // 依次 patch libmsaoaidsec.so 中的函数
            if(args[2].toString().charAt(7) === "4" && args[2].toString().charAt(8) === "6" && args[2].toString().charAt(9) === "d"){
                Interceptor.replace(args[2], new NativeCallback(function (){
                    console.log(`0xf46d replcace Success`)
                },"void", []))
            }
        }
    });
}

// 替换 pthread_create 函数
function replace_pthread_create(){
    // 获取 pthread_create 函数地址，新建 NativeFunction 用于后续调用原函数
    var pthread_create_addr = Module.findExportByName("libc.so", "pthread_create");
    var pthread_create_func = new NativeFunction(pthread_create_addr, "int", ["pointer", "pointer", "pointer", "pointer"]);

    Interceptor.replace(pthread_create_addr, new NativeCallback(function (arg0, arg1, arg2, arg3){

        // 依次 patch libexec.so 中的函数
        if (arg2.toString().charAt(7) === "2" && arg2.toString().charAt(8) === "5" && arg2.toString().charAt(9) === "d"){
            Interceptor.attach(arg2, new NativeCallback(function (){
                console.log(`0x3025d replace Sucess`);
            }, "void", []));
            return 0;
        }

        // 依次 patch libmsaoaidsec.so 中的函数
        if(arg2.toString().charAt(7) === "4" && arg2.toString().charAt(8) === "6" && arg2.toString().charAt(9) === "d"){
            Interceptor.replace(args[2], new NativeCallback(function (){
                console.log(`0xf46d replcace Success`)
            },"void", []))
            return 0;
        }
        // 调用原函数
        return pthread_create_func(arg0, arg1, arg2, arg3);
    }, "int",["pointer", "pointer", "pointer", "pointer"]));
}

function main(){
    // hook_dlopen();
    // hook_pthread_create();
    patch_pthread_create();
}

// Start hooking
// adb forward tcp:37042 tcp:37042
// frida -H 127.0.0.1:37042 -f com.greenpoint.android.mc10086.activity -l bypass_frida.js
// frida -U -f com.greenpoint.android.mc10086.activity -l bypass_frida.js
setImmediate(main);