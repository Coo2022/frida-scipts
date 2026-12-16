// 中国电信 11.1.0 frida 检测绕过

// frida -U -f com.ct.client -l bypass_frida.js

// hook android_dlopen_ext
function hook_dlopen(){
    var addr = Module.findExportByName("libdl.so", "android_dlopen_ext");
    console.log(Process.getModuleByAddress(addr).name)
    Interceptor.attach(Module.findExportByName(null, "android_dlopen_ext"),
        {
            onEnter: function (args){
                var pathptr = args[0];
                if (pathptr !== null && pathptr !== undefined){
                    var path = ptr(pathptr).readCString();
                    console.log(`log so path:\t` + path);
                }
        }
    });
}

// hook pthread_create
function hook_pthread_create(){
    Interceptor.attach(Module.findExportByName("libc.so", "pthread_create"), {
        onEnter: function (args){
            var so_name = Process.getModuleByAddress(args[2]).name;
            var so_base = Process.getModuleByAddress(args[2]).base;
            var offset = args[2].sub(so_base);

            console.log(`${so_name} thread_func addr\t` + args[2]  + "\toffset:\t" + offset);

            // 依次patch，找到检测frida的线程函数
            // if (so_name.indexOf("l68d84f84.so") != -1 && offset.toString() === "0x252f60"){
            //     Interceptor.attach(args[2], new NativeCallback(function ()
            //     {
            //         console.log("0x252f60 replace Suceess!");
            //     }, "void", []));
            // }
        }
    })
}

function replace_pthread(){
    var pthread_create_addr = Module.findExportByName(null, 'pthread_create')
    var pthread_create = new NativeFunction(pthread_create_addr, "int", ["pointer", "pointer", "pointer", "pointer"]);

    Interceptor.replace(pthread_create_addr, new NativeCallback((parg0, parg1, parg2, parg3) => {
        var so_name = Process.findModuleByAddress(parg2).name;
        var so_base = Module.getBaseAddress(so_name);
        var offset = parg2.sub(so_base);

        if ((so_name.indexOf("libexec.so") > -1)) {
            console.log("find thread func offset", so_name, offset);

            // if(offset === 0x31f10){
            //     console.log('success');
            //     return 0;
            // }
            // if(offset === 0x320ac){
            //     console.log('success');
            //     return 0;
            // }

            // frida检测函数
            if(offset.toString() === "0x45d24"){
                console.log('0x45d24 replace Success');
                return 0;
            }
        }
        return pthread_create(parg0, parg1, parg2, parg3);
    }, "int", ["pointer", "pointer", "pointer", "pointer"]));
}

function main(){
    // hook_dlopen();
    hook_pthread_create();
    // replace_pthread();
}

setImmediate(main);



