// hook libart.so 中的 JNI 方法，先枚举所有符号 symbols 筛选出指定 JNI 方法
function hook_art_android13() {
    var module_libart = Process.findModuleByName("libart.so");
    if (!module_libart) {
        console.log("libart.so not found!");
        return;
    }

    // 枚举所有符号
    var symbols = module_libart.enumerateSymbols();
    var FindClass_addrs = [];
    var FindClass_names = [];

    // 遍历过滤
    for (let i = 0; i < symbols.length; i++) {
        var name = symbols[i].name;
        if (name.indexOf("art") >= 0 && name.indexOf("JNI") >= 0 && name.indexOf("CheckJNI") === -1) {
            if (name.indexOf("FindClass") >= 0) {
                FindClass_addrs.push(symbols[i].address);
                FindClass_names.push(name);
            }
        }
    }

    for (let j = 0; j < FindClass_addrs.length; j++) {
        console.log("Hooking FindClass at: " + FindClass_addrs[j] + " with name: " + FindClass_names[j]);
        // 自定义 hook 逻辑
    }
}

setImmediate(hook_RegisterNatives_android13 )


/*
    Android13 上 Hook RegisterNatives, 用于将 Java 类中声明的 native 方法，与 C/C++ 函数地址绑定起来，这就是 JNI 动态注册。
    当前版本 libart.so 存在两个 RegisterNatives 实例化版本：
        _ZN3art3JNIILb0EE15RegisterNativesEP7_JNIEnvP7_jclassPK15JNINativeMethodi
        _ZN3art3JNIILb1EE15RegisterNativesEP7_JNIEnvP7_jclassPK15JNINativeMethodi
*/
function hook_RegisterNatives_android13(){
    // 枚举 libart.so 符号找到 RegisterNatives 函数地址
    var module_libart = Process.findModuleByName("libart.so");
    if (!module_libart) {
        console.log("libart.so not found!");
        return;
    }

    var symbols = module_libart.enumerateSymbols();
    var RegisterNatives_symbols = [];
    var ps = Process.pointerSize;

    for (let i = 0; i < symbols.length; i++) {
        var name = symbols[i].name;
        if (symbols[i].type === "function" &&
            name.indexOf("art") >= 0 &&
            name.indexOf("JNI") >= 0 &&
            name.indexOf("CheckJNI") === -1) {

            if (name.indexOf("RegisterNatives") >= 0) {
                RegisterNatives_symbols.push(symbols[i]);
            }
        }
    }

    // Hook RegisterNatives 打印动态注册方法的信息
    for (let i = 0; i < RegisterNatives_symbols.length; i++) {
        let symbol = RegisterNatives_symbols[i];
        console.log(`Hooking RegisterNatives:\t${symbol.address}\t${symbol.name}`);

        Interceptor.attach(symbol.address, {
            onEnter:function (args){
                console.log(`RegisterNatives name:\t${symbol.name}`);

                // Java.vm.getEnv() 得到 Frida 包装好的 JNI 环境，通过 getClassName 获取类名
                var jClass = Java.vm.getEnv().getClassName(args[1]);
                var methods = args[2];  // arg2 指向 JNINativeMethod 数组，包含方法名、签名、函数地址
                var methodCount = args[3].toInt32(); // 动态注册数量
                console.log(`jClass:\t${jClass}`, `methodCount:\t${methodCount}`);

                for (let j = 0; j < methodCount; j++) {
                    // 每个 JNINativeMethod 结构体占用 3 个指针大小
                    var method = methods.add(ps * 3 * j);
                    var methodName = method.readPointer().readCString(); // 读取 JNINativeMethod 结构体中的方法名
                    var signature = method.add(ps).readPointer().readCString(); // 读取 JNINativeMethod 结构体中方法签名
                    var fnPtr = method.add(ps * 2).readPointer(); // 读取 JNINativeMethod 结构体中函数指针
                    var module = Process.findModuleByAddress(fnPtr);
                    console.log("classname:", classname, "methodCount:", methodCount, "methodName:", methodName, "signature:", signature, "fnPtr:", fnPtr, "module:", module.name, "func offset:", fnPtr.sub(module.base));

                    // console.log("classname:", jClass,
                    //             "methodCount:", methodCount,
                    //             "methodName:", methodName,
                    //             "signature:", signature,
                    //             "fnPtr:", fnPtr,
                    //             "module:", module ? module.name : null,
                    //             "func offset:", module ? fnPtr.sub(module.base) : null);
                }
            }
        });
    }
}

function hook_RegisterNatives_android10(){
    var symbols = Process.getModuleByName("libart.so").enumerateSymbols();
    var registerNative_addr = null;
    for (let i = 0; i < symbols.length; i++) {
        var symbol = symbols[i];
        if (symbol.name.indexOf("CheckJNI") == -1 && symbol.name.indexOf("RegisterNatives") != -1){
            registerNative_addr = symbol.address;
        }
    }
    console.log("registerNative_addr:",registerNative_addr);

    Interceptor.attach(registerNative_addr,{
        onEnter: function (args){
            console.log("onEnter:");
            var env = Java.vm.tryGetEnv();
            var classname = env.getClassName(args[1]);
            var methodCount = args[3].toInt32(); //动态注册的函数数量
            var methodName = args[2].readPointer().readCString(); //读取结构体中的函数名
            var signature = args[2].add(Process.pointerSize).readPointer().readCString() //读取结构体中的函数签名，这里如果加8偏移量是不稳定的，可以使用API:Process.pointersize
            var fnPtr = args[2].add(Process.pointerSize * 2).readPointer() //读取结构体中的函数指针
            var module = Process.findModuleByAddress(fnPtr);
            console.log("classname:",classname,"methodCount:",methodCount,"methodName:",methodName,"signature:",signature,"fnPtr:",fnPtr,"module:",module.name,"func offset:",fnPtr.sub(module.base));
        },onLeave:function (retval){

        }
    });
}


/*
    从 ArtMethod 结构体获取 native 方法所属 so 和偏移
        Frida 获取 Java 方法对象时，方法对象通常带有一个 handle 属性。这个 handle 本质上是该 Java 方法在内存中的原始指针，可理解为 ArtMethod 结构体指针。
        在 ArtMethod 结构体中，entry_point_from_jni_ 字段保存的是 JNI 入口地址。拿到这个入口地址后，就可以进一步定位它属于哪个 so，以及相对于模块基址的偏移。
        需要注意的是：
            ArtMethod 结构体在不同 Android 版本、架构下并不稳定
            entry_point_from_jni_ 字段偏移也可能不同
        因此可以通过一个已知 native 方法，扫描 ArtMethod 结构体字段，动态推测该 JNI 函数偏移地址。
    */
function getJNICodeOffset() {
    // 遍历已知 native 方法的 ArtMethod 字段，
    // 检查哪个字段保存的地址落在 native 实现所属 so 的内存范围内，
    // 该字段大概率就是 entry_point_from_jni_
    const env = Java.vm.getEnv();
    const process = env.findClass("android/os/Process");
    const getElapsedCpuTime = env.getStaticMethodId(process, "getElapsedCpuTime", "()J");
    env.deleteLocalRef(process);

    const runtimeModule = Process.getModuleByName("libandroid_runtime.so");
    const runtimeStart = runtimeModule.base;
    const runtimeEnd = runtimeStart.add(runtimeModule.size);

    let jniCodeOffset = -1;

    // 在 method 结构体前 64 字节扫描
    // 32 位一般步进 4，64 位一般步进 8
    for (let offset = 0; offset !== 64; offset += Process.pointerSize) {
        const field = getElapsedCpuTime.add(offset);
        const address = field.readPointer();

        if (address.compare(runtimeStart) >= 0 && address.compare(runtimeEnd) < 0) {
            jniCodeOffset = offset;
            break;
        }
    }

    console.log(jniCodeOffset);
    return jniCodeOffset;
}

function getMethodModule(method) {
    const handle = method.handle;
    const jni_code_offset = getJNICodeOffset();
    const entry = ptr(handle).add(jni_code_offset).readPointer();
    const module = Process.findModuleByAddress(entry);
    const offset = entry.sub(module?.base || 0);

    console.log(
        `module: ${module?.name}, entry: 0x${entry.toString(16)}, offset: 0x${offset.toString(16)}`
    );

    return [module, entry, offset];
}

Java.perform(() => {
    getMethodModule(Java.use("com.csii.njaesencryption.PEJniLib").getNativeValue);
});


/*
Android13 上 hook GetStringUTFChars、NewStringUTF
    GetStringUTFChars: 将 Java String 转换为 C 字符串
    NewStringUTF: 将 C 字符串转换为 Java String
*/
function hook_jni_string_functions_android13() {
    // 枚举 libart.so 找到 GetStringUTFChars、NewStringUTF 函数地址
    var module_libart = Process.findModuleByName("libart.so");
    if (!module_libart) {
        console.log("libart.so not found!");
        return;
    }

    var symbols = module_libart.enumerateSymbols();
    var GetStringUTFChars_addrs = [];
    var NewStringUTF_addrs = [];

    for (let i = 0; i < symbols.length; i++) {
        var name = symbols[i].name;
        if (name.indexOf("art") >= 0 && name.indexOf("JNI") >= 0 && name.indexOf("CheckJNI") === -1) {
            if (name.indexOf("GetStringUTFChars") >= 0) {
                console.log(`GetStringUTFChars name:\t${name}`);
                GetStringUTFChars_addrs.push(symbols[i].address);
            } else if (name.indexOf("NewStringUTF") >= 0 && name.indexOf("bad_input_time") === -1) {
                console.log(`NewStringUTF name:\t${name}`);
                NewStringUTF_addrs.push(symbols[i].address);
            }
        }
    }

    // 返回值类型 const char*，读取 Java String 转换后的 C 字符串
    for (let i = 0; i < GetStringUTFChars_addrs.length; i++) {
        Interceptor.attach(GetStringUTFChars_addrs[i], {
            onLeave: function (retval) {
                if (retval.isNull()) return;
                // 返回值类型本身是 NativePointer，无需 ptr 包裹
                console.log(`GetStringUTFChars retval:\t${retval.readCString()}`);
            }
        })
    }

    // args[1] 类型是 const char*，读取即将转换为 Java String 的 C 字符串
    for (let i = 0; i < NewStringUTF_addrs.length; i++) {
        Interceptor.attach(NewStringUTF_addrs[i], {
            onEnter: function (args) {
                if (args[1].isNull()) return;
                console.log(`NewStringUTF args[1]:\t${args[1].readCString()}`);
            }
        })
    }
}



function replace_NewStringUTF_result() {
    var module_libart = Process.findModuleByName("libart.so");
    if (!module_libart) {
        console.log("libart.so not found!");
        return;
    }

    var symbols = module_libart.enumerateSymbols();
    var NewStringUTF_addrs = [];
    var NewStringUTF_names = [];

    for (let i = 0; i < symbols.length; i++) {
        var name = symbols[i].name;
        if (name.indexOf("art") >= 0 && name.indexOf("JNI") >= 0 && name.indexOf("CheckJNI") === -1) {
            if (name.indexOf("NewStringUTF") >= 0 && name.indexOf("bad_input_time") === -1) {
                console.log(`NewStringUTF name:\t${name}`);
                NewStringUTF_addrs.push(symbols[i].address);
                NewStringUTF_names.push(symbols[i].name);
            }
        }
    }

    for (let i = 0; i < NewStringUTF_addrs.length; i++) {
        console.log(NewStringUTF_names[i] + "addr: " + NewStringUTF_addrs[i]);

        Interceptor.attach(NewStringUTF_addrs[i], {
            onEnter: function (args) {
                if (args[1].isNull()) return;
                console.log("NewStringUTF args1", args[1].readCString());
            },
            onLeave: function (res) {
                console.log("result: ", Java.cast(res, Java.use("java.lang.String")));
                var env = Java.vm.tryGetEnv();                 // 获取 env
                if (env != null) {
                    var jstring = env.newStringUtf("xx");
                    returnResult.replace(ptr(jstring)); // 替换返回值
                }
            }
        })
    }
}