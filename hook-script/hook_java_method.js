// 主动抛出异常，打印调用栈
function showStacks(){
    console.log(
        Java.use("android.util.Log").getStackTraceString(
            Java.use("java.lang.Throwable").$new())
    );
}

function printStacks(){
    console.log("=================================\r\n" +
        Java.use(`java.lang.Exception`).$new().getStackTrace().toString().replaceAll(",", "\r\n")
    + "\r\n================================="
    );
}

// 主动调用 Context.startActivity() 启动目标 Activity
function call_startActivity(){
    Java.perform(function (){
        // 获取 Application 和 Context
        let ActivityThread = Java.use(`android.app.ActivityThread`);
        let application = ActivityThread.currentApplication();
        let context = application.getApplicationContext();

        // 获取目标 Activity 和 Intent 类
        let FridaActivity7 = Java.use(`com.github.lastingyang.androiddemo.Activity.FridaActivity7`);
        let Intent = Java.use(`android.content.Intent`);

        // 在主线程中创建并配置 Intent
        Java.scheduleOnMainThread(function (){
            let intent = Intent.$new(context, FridaActivity7.$new().getClass());
            // 设置 Intent 标志，0x10000000 对应 Intent.FLAG_ACTIVITY_NEW_TAS
            intent.setFlags(0x10000000);
            console.log(`intent:\t${intent}`);
            // 调用 context 启动目标 Activity
            context.startActivity(intent);
        })
    })
}

// hook hashmap put
function hook_hashMap() {
    var HashMap = Java.use("java.util.HashMap")
    HashMap.put.implementation = function (a, b) {
        if (a != null && a.toString().indexOf("xx") != -1) {
            console.log("HashMap.put(a,b) : ", a, b)
        }
        var value = this.put(a, b)
        return value
    }
}


// 加固方法的 Hook：枚举 Classloader 找到目标类后替换默认的类加载器
function find_class(targetClassName) {
    Java.perform(function () {
        Java.enumerateClassLoaders({
            onMatch: function (ClassLoader) {
                // console.log(`ClassLoader:\t${ClassLoader}`);
                try {
                    // 如果包含目标类则替换默认类加载器
                    if (ClassLoader.findClass(targetClassName)) {
                        console.log(`find: ${targetClassName}`);
                        Java.classFactory.loader = ClassLoader;
                        // hook_java();
                    }
                }
                catch (error) {

                }
            }, onComplete: function () {
                console.log("Search done");
            }
        })
    });
}

// 枚举类
function find_class(targetClassName){
    Java.perform(function () {
        Java.enumerateLoadedClasses({
            onMatch: function (className) {
                if (className.indexOf(targetClassName) !== -1) {
                    console.log("find: ", targetClassName);
                }
            },
            onComplete: function () {
                console.log("Search done");
            }
        });
    });
}

// 获取私有字段值
function get_filed_value(){
    Java.perform(function() {
        Java.choose("com.appsflyer.internal.AFj1vSDK", {
            onMatch: function(instance) {
                try {
                    var clazz = Java.use("com.appsflyer.internal.AFj1vSDK").class;
                    var field = clazz.getDeclaredField("d");
                    field.setAccessible(true); // 使私有字段可访问
                    var dValue = field.get(instance); // 获取字段的值
                    console.log("d: " + dValue);
                } catch (e) {
                    console.log("Error: " + e);
                }
            },
            onComplete: function() {
                console.log("搜索完成");
            }
        });
    });
}

// 列表类型遍历
for (let i = 0; i < list.size(); i++) {
    console.log(list.get(i))
}