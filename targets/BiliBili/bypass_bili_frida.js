var ishook = false;
function hook_dlopen(soName = '') {
    Interceptor.attach(Module.findExportByName(null, "android_dlopen_ext"),
        {
            onEnter: function (args) {
                var pathptr = args[0];
                if (pathptr !== undefined && pathptr != null) {
                    var path = ptr(pathptr).readCString();
                    console.log(path);
                    if (path.indexOf(soName) >= 0) {
                        hook_constrcutor()
                    }
                }
            }
        }
    );
}
 
function hook_constrcutor(){
    // 枚举linker64的符号表，找到call_constructor函数，然后替换libmsaoaidsec.so中的两个检测函数
    var symbols = Process.findModuleByName("linker").enumerateSymbols();
    var call_constructors = null;
    for (let i = 0; i < symbols.length; i++) {
        var symbol = symbols[i];
        if (symbol.name.indexOf("_dl__ZN6soinfo17call_constructorsEv") != -1){
            call_constructors = symbol.address;
        }
    }
    console.log("_dl__ZN6soinfo17call_constructorsEv", call_constructors);
    Interceptor.attach(call_constructors,
        {
            onEnter:function (args){
                if(!ishook){
                    ishook = true
                    console.log("call_constructs onEnter:");
                    var target_soAddr = Module.findBaseAddress("libmsaoaidsec.so");
                    console.log("target_soAddr:",target_soAddr);
                    // 两个检测函数地址
                    var func1_Addr = target_soAddr.add(0x11129);
                    var func2_Addr = target_soAddr.add(0x10975);
                    Interceptor.replace(func1_Addr,new NativeCallback(function (){
                        console.log("init func1 is replaced!");
                    },"void", []));
                    Interceptor.replace(func2_Addr,new NativeCallback(function (){
                        console.log("init func2 is replaced!");
                    },"void", []));
                }
        }
    });
}
 
setImmediate(hook_dlopen, "libmsaoaidsec.so")



// function hook_dlopen(soName = '') {
//     Interceptor.attach(Module.findExportByName(null, "android_dlopen_ext"),
//         {
//             onEnter: function (args) {
//                 var pathptr = args[0];
//                 if (pathptr !== undefined && pathptr != null) {
//                     var path = ptr(pathptr).readCString();
//                     if (path.indexOf(soName) >= 0) {
//                         locate_init()
//                     }
//                 }
//             }
//         }
//     );
// }
 
// function locate_init() {
//     let secmodule = null
//     Interceptor.attach(Module.findExportByName(null, "__system_property_get"),
//         {
//             // _system_property_get("ro.build.version.sdk", v1);
//             onEnter: function (args) {
//                 secmodule = Process.findModuleByName("libmsaoaidsec.so")
//                 var name = args[0];
//                 if (name !== undefined && name != null) {
//                     name = ptr(name).readCString();
//                     if (name.indexOf("ro.build.version.sdk") >= 0) {
//                         hook_pthread_create()
//                     }
//                 }
//             }
//         }
//     );
// }
 
// function hook_pthread_create() {
//     console.log("libmsaoaidsec.so --- " + Process.findModuleByName("libmsaoaidsec.so").base)
//     Interceptor.attach(Module.findExportByName("libc.so", "pthread_create"), {
//         onEnter(args) {
//             let func_addr = args[2]
//             console.log("The thread function address is " + func_addr)
//         }
//     })
// }
 

// setImmediate(hook_dlopen, "libmsaoaidsec.so")