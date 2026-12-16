var targetClassName = "com.coolapk.market.util.AuthUtils"

// 加固方法的 Hook：枚举 Classloader 找到目标类后替换默认的类加载器
function find_class() {
    Java.perform(function () {
        Java.enumerateClassLoaders({
            onMatch: function (ClassLoader) {
                // console.log(`ClassLoader:\t${ClassLoader}`);
                try {
                    // 如果包含目标类则替换默认类加载器
                    if (ClassLoader.findClass(targetClassName)) {
                        console.log(`find ${targetClassName}`);
                        Java.classFactory.loader = ClassLoader;
                        hook_java();
                    }
                }
                catch (error) {

                }
            }, onComplete: function () {
                // console.log("Search done");
            }
        })
    });
}

function hook_java() {
    Java.perform(function () {
        console.log("--------- Start hook ---------");
        var AuthUtils = Java.use(targetClassName);
        AuthUtils["getToken"].implementation = function (context, deviceId) {
            console.log(`AuthUtils.getToken is called: context=${context}, deviceId=${deviceId}`);
            let result = this["getToken"](context, deviceId);
            console.log(`AuthUtils.getToken result=${result}`);
            return result;
        };
    })
}

// function hook_native(){

// }

// setTimeout(find_class, 500)






function get_oaid() {
    Java.perform(function () {
        var C1632 = Java.use("com.blankj.utilcode.util.\u052A");
        var result = C1632["\u037F"]()
        console.log(`C1632.m17983 result=${result}`);
    })
}


function get_deviceid() {
    Java.perform(function () {
        Java.choose("\u091E", {
            onMatch: function (instance) {
                console.log(instance);
                var result = instance["\u058F"]()
                console.log(`C10980.m73012 result=${result}`);
            }, onComplete() {

            }
        })
    })
}

function hook_oaid() {
    Java.perform(function () {
        var OaidManager = Java.use("com.coolapk.market.manager.OaidManager");
        OaidManager["\u0780"].implementation = function () {
            console.log(`OaidManager.m19592 is called`);
            let result = this["\u0780"]();
            console.log(`OaidManager.m19592 result=${result}`);
            return result;
        };
    })
}

hook_oaid();



