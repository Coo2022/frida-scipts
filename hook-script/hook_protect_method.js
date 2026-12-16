// hook 加固应用方法/动态加载方法

// 枚举 ClassLoader 找到目标类，替换 ClassLoader
var TargetClassName = "com.autoapp.autoapp.StaticClass.RSAUtils"

Java.perform(function(){
    Java.enumerateClassLoaders({
        onMatch: function(ClassLoader){
            console.log(`ClassLoader:\t${ClassLoader}`);
            try {
                // 如果包含目标类则替换默认类加载器
                if(ClassLoader.findClass(TargetClassName)){
                    console.log(`find RSAUtils is Success!`);
                    Java.classFactory.loader = ClassLoader;
                    // ... hook 逻辑
                }
            } catch (error) {

            }
        }, onComplete: function () {
            console.log("查找完成！");
        }
    })
});

// 直接替换为壳 Application 的 getClassLoader
var TargetClassName = "com.autoapp.autoapp.StaticClass.RSAUtils"

Java.perform(function () {
    var application = Java.use("android.app.Application");
    var java_class = null;
    
    application.attachBaseContext.overload("android.content.Context").implementation = function (context) {
        var result = this.attachBaseContext(context);
        var classloader = context.getClassLoader();
        Java.classFactory.loader = classloader;
        java_class = Java.classFactory.use(TargetClassName);
        console.log("find " + TargetClassName + ": " + java_class);
        return result;
    };
});


// Hook DexClassLoader.loadClass
Java.perform(function () {
    const DexClassLoader = Java.use("dalvik.system.DexClassLoader");
    DexClassLoader.loadClass.overload("java.lang.String").implementation = function (name) {
        if (name.includes("y0wfg.glkb_.gnlpx.MainActivity")) {
            console.log(" loaded by:", this);
            Java.classFactory.loader = this;
        }
        return this.loadClass(name);
    };
});