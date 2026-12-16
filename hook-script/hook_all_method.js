Java.perform(function () {
    // 获取当前加载的所有类
    var classes = Java.enumerateLoadedClassesSync();

    var execludePrefixes = ["java.", "sun.", "jdk."]
    
    if(classes.index)
    // 遍历所有类
    classes.forEach(function(className) {
        // 过滤系统类
        var isExcluded = execludePrefixes.some(function(prefix){
            return className.startsWith(prefix)
        })

        if (isExcluded){
            return
        }
        try {
            // 获取当前类的 Java 类对象
            var clazz = Java.use(className);

            // 获取该类的所有方法
            var methods = clazz.class.getDeclaredMethods();

            // 遍历每个方法
            methods.forEach(function(method) {
                try {
                    var methodName = method.getName();


                    console.log('Hooking method: ' + className + '.' + methodName);

                    // Hook 方法，捕捉方法调用
                    var overloads = clazz[methodName];
                    overloads.implementation = function () {
                        // 输出被调用的方法名和参数
                        console.log('Called: ' + className + '.' + methodName + ' with arguments:');
                        for (var i = 0; i < arguments.length; i++) {
                            console.log('  arg' + i + ': ' + arguments[i]);
                        }
                        // 调用原始方法
                        return overloads.apply(this, arguments);
                    };
                } catch (e) {
                    console.log('Error hooking method ' + method.getName() + ': ' + e);
                }
            });
        } catch (e) {
            console.log('Error loading class ' + className + ': ' + e);
        }
    });
});
