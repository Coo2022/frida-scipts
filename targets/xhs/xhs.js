//

function hook_dlopen() {
    Interceptor.attach(Module.findExportByName(null, "android_dlopen_ext"),
        {
            onEnter: function (args) {
                // android_dlopen_ext 的第一个参数是so的路径指针
                var pathptr = args[0];
                var path = ptr(pathptr).readCString();
                if (pathptr !== undefined && pathptr != null) {
                    // 打印加载so的路径
                    console.log("load so:\t" + path);
                }
            }
        }
    );
}

// hook pthread_create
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

// 标志位，防止多次替换
var isHooked = false;
function hook_constrcutor(){
    // 枚举linker64的符号表，找到 call_constructor 函数
    var symbols = Process.findModuleByName("linker64").enumerateSymbols();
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
                    Interceptor.replace(target_soAddr.add(0x1C544), new NativeCallback(function (){
                        console.log(`0x1C544 replace Success！`)
                    },"void",[]))
                }
            }
        }
    });
}

function get_self_process_name() {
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


function mkdir(path) {
    var mkdirPtr = Module.getExportByName('libc.so', 'mkdir');
    var mkdir = new NativeFunction(mkdirPtr, 'int', ['pointer', 'int']);



    var opendirPtr = Module.getExportByName('libc.so', 'opendir');
    var opendir = new NativeFunction(opendirPtr, 'pointer', ['pointer']);

    var closedirPtr = Module.getExportByName('libc.so', 'closedir');
    var closedir = new NativeFunction(closedirPtr, 'int', ['pointer']);

    var cPath = Memory.allocUtf8String(path);
    var dir = opendir(cPath);
    if (dir != 0) {
        closedir(dir);
        return 0;
    }
    mkdir(cPath, 755);
    chmod(path);
}

function chmod(path) {
    var chmodPtr = Module.getExportByName('libc.so', 'chmod');
    var chmod = new NativeFunction(chmodPtr, 'int', ['pointer', 'int']);
    var cPath = Memory.allocUtf8String(path);
    chmod(cPath, 755);
}



function dump_dex() {
    var libart = Process.findModuleByName("libart.so");
    var addr_DefineClass = null;
    var symbols = libart.enumerateSymbols();
    for (var index = 0; index < symbols.length; index++) {
        var symbol = symbols[index];
        var symbol_name = symbol.name;
        //这个DefineClass的函数签名是Android9的
        //_ZN3art11ClassLinker11DefineClassEPNS_6ThreadEPKcmNS_6HandleINS_6mirror11ClassLoaderEEERKNS_7DexFileERKNS9_8ClassDefE
        if (symbol_name.indexOf("ClassLinker") >= 0 &&
            symbol_name.indexOf("DefineClass") >= 0 &&
            symbol_name.indexOf("Thread") >= 0 &&
            symbol_name.indexOf("DexFile") >= 0) {
            console.log(symbol_name, symbol.address);
            addr_DefineClass = symbol.address;
        }
    }
    var dex_maps = {};
    var dex_count = 1;

    console.log("[DefineClass:]", addr_DefineClass);
    if (addr_DefineClass) {
        Interceptor.attach(addr_DefineClass, {
            onEnter: function(args) {
                var dex_file = args[5];
                //ptr(dex_file).add(Process.pointerSize) is "const uint8_t* const begin_;"
                //ptr(dex_file).add(Process.pointerSize + Process.pointerSize) is "const size_t size_;"
                var base = ptr(dex_file).add(Process.pointerSize).readPointer();
                var size = ptr(dex_file).add(Process.pointerSize + Process.pointerSize).readUInt();

                if (dex_maps[base] == undefined) {
                    dex_maps[base] = size;
                    var magic = ptr(base).readCString();
                    if (magic.indexOf("dex") == 0) {

                        var process_name = get_self_process_name();
                        if (process_name != "-1") {
                            var dex_dir_path = "/data/data/" + process_name + "/files/dump_dex_" + process_name;
                            mkdir(dex_dir_path);
                            var dex_path = dex_dir_path + "/class" + (dex_count == 1 ? "" : dex_count) + ".dex";
                            console.log("[find dex]:", dex_path);
                            var fd = new File(dex_path, "wb");
                            if (fd && fd != null) {
                                dex_count++;
                                var dex_buffer = ptr(base).readByteArray(size);
                                fd.write(dex_buffer);
                                fd.flush();
                                fd.close();
                                console.log("[dump dex]:", dex_path);

                            }
                        }
                    }
                }
            },
            onLeave: function(retval) {}
        });
    }
}

function main(){
    // hook_dlopen();
    hook_constrcutor();
    dump_dex();
}

// frida -U -f com.sdu.didi.psnger -l com.sdu.didi.psnger.js
// adb forward tcp:37042 tcp:37042
// frida -H 127.0.0.1:37042 -f com.xingin.xhs -l com.xingin.xhs.js
// setImmediate(main)
setImmediate(hook_dlopen)