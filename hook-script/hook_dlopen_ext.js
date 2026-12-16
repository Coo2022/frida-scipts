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
// android_dlopen_ext onEnter 和 onLeave 有一个非常重要的区别：onEnter 阶段 So 没有加载，onLeave 阶段目标 So 已经加载，且 .init_array 已经执行， JNI_OnLoad 未执行。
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
                    // hook_xx()
                }
            }
        }
    );
}

setImmediate(hook_dlopen_ext);
setImmediate(function(){hook_dlopen_ext("libDexHelper.so")});