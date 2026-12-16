function hook_linker_constrcut(){
    // 枚举linker64的符号表，找到 call_constructor 函数
    var symbols = Process.findModuleByName("linker64").enumerateSymbols();
    var call_constructors = null;
    for (let i = 0; i < symbols.length; i++) {
        var symbol = symbols[i];
        if (symbol.name.indexOf("_dl__ZN6soinfo17call_constructorsEv") != -1){
            call_constructors = symbol.address;
        }
    }
    // 打印 call_construct 函数地址
    console.log("_dl__ZN6soinfo17call_constructorsEv",call_constructors);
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