// 加固 So init_proc 方法 IDA 动态调试脚本
var linker_module = Module.getBaseAddress("linker64");
// hook call_constructors
Interceptor.attach(linker_module.add(0x4EDE0), {
    onEnter:function(args){
        var readpath
        var flag = args[0].add(416).readU8()
        if(flag & 1){
            readpath = args[0].add(432).readPointer()
        }
        else{
            readpath = args[0].add(417)
        }
    
        if(readpath.readCString().indexOf("libil2cpp.so") != -1){
            // patch .init_array 的第一个函数头部
            Memory.protect(Module.findBaseAddress("libil2cpp.so").add(0x56BB808), 4, 'rwx')
            // 00 00 00 14 对应汇编指令：B .  无条件跳转自身
            Module.findBaseAddress("libil2cpp.so").add(0x56BB808).writeU32(0x14000000);
            console.log("write ok")
        }
    },onLeave:function(){}
})