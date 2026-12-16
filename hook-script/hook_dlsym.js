// hook dlsym 定位 JNI 函数
function hook_dlsym(){
    console.log("Start Hook dlsym");
    
    var soAddr = Module.findExportByName("libdl.so","dlsym"); //系统so一开始就会加载
    
    Interceptor.attach(soAddr,{
        onEnter: function (args){
            this.arg1 = args[1];
        },onLeave:function (retval){
            console.log("onLeave");
            var moudle = Process.findModuleByAddress(retval);
            if (moudle == null) return; //如果模块为空直接返回
            console.log("symbol:",this.arg1.readCString(), "moudle Name:",moudle.name,"funcAddr:",retval,"function offset：",retval.sub(moudle.base));
        }
    })
}
setImmediate(hook_dlsym)