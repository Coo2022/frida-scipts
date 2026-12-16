// Frida 检测绕过一些方法


// hook TracerPid: 通过替换 libc.so 中的 fgets，将 /proc/self/status 里的 TracerPid 改为 0，用于绕过部分调试检测。
var ByPassTracerPid = function () {
    var fgetsPtr = Module.findExportByName("libc.so", "fgets");
    var fgets = new NativeFunction(fgetsPtr, "pointer", ["pointer", "int", "pointer"]);

    Interceptor.replace(
        fgetsPtr,
        new NativeCallback(function (buffer, size, fp) {
            var retval = fgets(buffer, size, fp);
            var bufstr = Memory.readUtf8String(buffer);
            if (bufstr.indexOf("TracerPid:") > -1) {
                Memory.writeUtf8String(buffer, "TracerPid:\t0");
                console.log("tracerpid replaced: " + Memory.readUtf8String(buffer));
            }
            return retval;
        }, "pointer", ["pointer", "int", "pointer"])
    );
};

// 替换字符串
function replace_Fridastr() {
    var pt_strstr = Module.findExportByName("libc.so", "strstr");
    var pt_strcmp = Module.findExportByName("libc.so", "strcmp");

    Interceptor.attach(pt_strstr, {
        onEnter: function (args) {
            var str2 = args[1].readCString();
            if (
                str2.indexOf("tmp") !== -1 ||
                str2.indexOf("frida") !== -1 ||
                str2.indexOf("gum-js-loop") !== -1 ||
                str2.indexOf("gmain") !== -1 ||
                str2.indexOf("gdbus") !== -1 ||
                str2.indexOf("pool-frida") !== -1 ||
                str2.indexOf("linjector") !== -1
            ) {
                this.hook = true;
            }
        },
        onLeave: function (retval) {
            if (this.hook) {
                retval.replace(0);
            }
        }
    });

    Interceptor.attach(pt_strcmp, {
        onEnter: function (args) {
            var str2 = args[1].readCString();
            if (
                str2.indexOf("tmp") !== -1 ||
                str2.indexOf("frida") !== -1 ||
                str2.indexOf("gum-js-loop") !== -1 ||
                str2.indexOf("gmain") !== -1 ||
                str2.indexOf("gdbus") !== -1 ||
                str2.indexOf("pool-frida") !== -1 ||
                str2.indexOf("linjector") !== -1
            ) {
                this.hook = true;
            }
        },
        onLeave: function (retval) {
            if (this.hook) {
                retval.replace(0);
            }
        }
    });
}


// 定位检测线程函数
var isHook = false;

function hook_dlopen() {
    Interceptor.attach(Module.findExportByName(null, "android_dlopen_ext"),
        {
            onEnter: function (args) {
                var pathptr = args[0];
                if (pathptr !== undefined && pathptr != null) {
                    var path = ptr(pathptr).readCString();
                    console.log("load so:\t" + path);
                    if (path.indexOf("libil2cpp.so") > -1){
                        isHook = true;
                    }
                }
            },onLeave: function (retval){
                if (isHook){
                    // hook_xx();
                }
            }
        }
    );
}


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
                    // if (path.indexOf("l68d84f84.so") != -1){
                    //     hook_pthread_create()
                    // }
                }
        }
    });
}

function hook_pthread_create(){
    Interceptor.attach(Module.findExportByName("libc.so", "pthread_create"), {
        onEnter: function (args){
            var so_name = Process.getModuleByAddress(args[2]).name;
            var so_base = Process.getModuleByAddress(args[2]).base;
            var offset = args[2].sub(so_base);

            console.log(`${so_name} thread_func addr\t` + args[2]  + "\toffset:\t" + offset);

            // 依次patch，找到检测frida的线程函数
            if (so_name.indexOf("l68d84f84.so") != -1 && offset.toString() === "0x252f60"){
                Interceptor.attach(args[2], new NativeCallback(function ()
                {
                    console.log("0x252f60 replace Suceess!");
                }, "void", []));
            }
        }
    })
}

function replace_pthread(){
    var pthread_create_addr = Module.findExportByName(null, 'pthread_create');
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
