
// 查找接口实现类。当类实现某个接口时，必须提供接口中所有方法的实现，最终调用也会走到实现类的方法。
function findInterfaceClass() {
    Java.perform(function () {
        var classes = Java.enumerateLoadedClassesSync();
        for (const index in classes) {
            let className = classes[index];
            if (className.indexOf("com.xiaojianbang") === -1) continue;
            try {
                let clazz = Java.use(className);
                let interfaceArr = clazz.class.getInterfaces();
                if (interfaceArr.length === 0) continue;

                for (let i = 0; i < interfaceArr.length; i++) {
                    if (interfaceArr[i].toString().indexOf("TestRegisterClass") !== -1) {
                        console.log(`[+] Found Class ${className} => ${interfaceArr}`);
                    }
                }
            } catch (e) {
                console.log(`${className} Error: ${e}`);
            }
        }
    });
}

findInterfaceClass();


// 查找抽象类实现类。抽象类不能直接实例化，只能被继承。子类实现抽象方法后，最终调用会落到具体子类中。
function findAbstractClass() {
    Java.perform(function () {
        let classes = Java.enumerateLoadedClassesSync();
        for (const index in classes) {
            let className = classes[index];
            if (className.indexOf("com.xiaojianbang") === -1) continue;

            try {
                let clazz = Java.use(className);
                let superClass = clazz.class.getSuperclass();
                if (superClass == null) continue;

                console.log(`${className} => ${superClass}`);

                if (superClass.toString().indexOf("com.xiaojianbang.app.TestAbstract") !== -1) {
                    console.log(`[+] Found implementation: ${className} => ${superClass}`);
                }
            } catch (e) {
                console.log("Error: ", e);
            }
        }
    });
}

findAbstractClass();