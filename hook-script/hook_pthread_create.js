function hook_dlopen_ext() {
    Interceptor.attach(Module.findExportByName(null, "android_dlopen_ext"),
        {
            onEnter: function (args) {
                // android_dlopen_ext 的第一个参数是so的路径指针
                var pathptr = args[0];
                var path = ptr(pathptr).readCString();
                if (pathptr !== undefined && pathptr != null) {
                    // 打印加载so的路径
                    console.log("load so path:\t" + path);
                }
            }
        }
    );
}

function hook_pthread_create(){
    Interceptor.attach(Module.findExportByName("libc.so", "pthread_create"), {
        onEnter: function (args){
            var so_name = Process.getModuleByAddress(args[2]).name;
            var so_base = Process.getModuleByAddress(args[2]).base;
            var offset = args[2].sub(so_base);
            console.log(`${so_name} thread_func addr\t` + args[2]  + "\toffset:\t" + offset);
        }
    })
}

function hook_pthread_create(){

    var pthread_create = Module.findExportByName("libc.so", "pthread_create");
    Interceptor.attach(pthread_create, {
            onEnter: function(args){
                var func_addr = args[2];
                var module_addr = Process.findModuleByAddress(func_addr).base;
                var module_name = Process.findModuleByAddress(func_addr).name;
                var offset = func_addr.sub(module_addr);
                console.log(`${module_name} thread func addr:\t` + func_addr);
                
                // 按位对比
                // if (func_addr.toString().charAt("b") == "b" && func_addr.toString().charAt("9") == "9" && func_addr.toString().charAt("11") == "0"){
                //     Interceptor.replace(func_addr, new NativeCallback(function(){
                //         console.log(`${func_addr} replace Success`);
                //     }, "void", []))
                // }
   
            }
        });
}

function replace_pthread_create(){
    var pthread_create_addr = Module.findExportByName(null, 'pthread_create')
    var pthread_create = new NativeFunction(pthread_create_addr, "int", ["pointer", "pointer", "pointer", "pointer"]);

    Interceptor.replace(pthread_create_addr, new NativeCallback((parg0, parg1, parg2, parg3) => {
        var so_name = Process.findModuleByAddress(parg2).name;
        var so_base = Module.getBaseAddress(so_name);
        var offset = parg2.sub(so_base);

        if ((so_name.indexOf("xx.so") > -1)) {
            console.log("find thread func offset", so_name, offset);

            if(offset.toString() === "0x52698"){
                console.log('0x52698 replace Success');
                return 0;
            }
        }
        return pthread_create(parg0, parg1, parg2, parg3);
    }, "int", ["pointer", "pointer", "pointer", "pointer"]));
}



function main(){
    replace_pthread_create();
}

setImmediate(main)