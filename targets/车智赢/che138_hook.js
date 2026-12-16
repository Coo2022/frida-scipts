function hook_java() {
    Java.perform(function () {
        // var SignManager = Java.use("com.che168.atclibrary.base.SignManager");
        // SignManager["signByType"].implementation = function (signType, paramMap) {
        //     console.log("\n" + "=".repeat(50) + "\n");
        //     console.log(`SignManager.signByType is called: signType=${signType}, paramMap=${paramMap}`);
        //     let result = this["signByType"](signType, paramMap);
        //     console.log(`SignManager.signByType result=${result}`);
        //     console.log("\n" + "=".repeat(50) + "\n");
        //     return result;
        // };


        // var SecurityUtil = Java.use("com.autohome.ahkit.utils.SecurityUtil");
        // SecurityUtil["encodeMD5"].implementation = function (str) {
        //     console.log("\n" + "=".repeat(50) + "\n");
        //     console.log(`SecurityUtil.encodeMD5 is called: str=${str}`);
        //     let result = this["encodeMD5"](str);
        //     console.log(`SecurityUtil.encodeMD5 result=${result}`);
        //     return result;
        // };

        var CheckSignUtil = Java.use("com.autohome.ahkit.jni.CheckSignUtil");
        CheckSignUtil["checkSign"].implementation = function (context) {
            console.log(`CheckSignUtil.checkSign is called: context=${context}`);
            let result = this["checkSign"](context);
            console.log(`CheckSignUtil.checkSign result=${result}`);
            return result;
        };

        var AHAPIHelper = Java.use("com.autohome.ahkit.AHAPIHelper");
        AHAPIHelper["getDesKey"].implementation = function (context) {
            console.log(`AHAPIHelper.getDesKey is called: context=${context}`);
            let result = this["getDesKey"](context);
            console.log(`AHAPIHelper.getDesKey result=${result}`);
            return result;
        };

        var SecurityUtil = Java.use("com.autohome.ahkit.utils.SecurityUtil");
        SecurityUtil["encode"].implementation = function (bArr) {
            console.log(`SecurityUtil.encode is called: bArr=${bArr}`);
            console.log("bArr Hex：" + tohex(bArr)); // 打印字节数组hex形式

            let result = this["encode"](bArr);
            console.log(`SecurityUtil.encode result=${result}`);
            return result;
        };
    })
}

function tohex(bArr){
    var hex = [];
    for (var i = 0; i < bArr.length; i++) {
        var value = bArr[i] & 0xff;
        hex.push(("0" + value.toString(16)).slice(-2));
    }
    return hex.join(" ")
}

function call_checkSign(){
    Java.perform(function(){
        var CheckSignUtil = Java.use("com.autohome.ahkit.jni.CheckSignUtil");
        var currentApplication = Java.use("android.app.ActivityThread").currentApplication();
        var currentContext = currentApplication.getApplicationContext()
        CheckSignUtil["checkSign"](currentContext)
    })
}

setTimeout(hook_java, 500)

// frida -U -f com.che168.autotradercloud -l /Users/yujing/Projects/frida-scripts/che138/che138_hook.js
