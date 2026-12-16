// Java 常用定位 Hook 方法

// ArrayList 常见于参数收集、排序前处理等场景。
Java.perform(function () {
    var arrayList = Java.use("java.util.ArrayList");

    arrayList.add.overload("java.lang.Object").implementation = function (a) {
        console.log("arrayList.add(Object): ", a);
        return this.add(a);
    };

    arrayList.add.overload("int", "java.lang.Object").implementation = function (a, b) {
        console.log("arrayList.add(int, Object): ", a, b);
        return this.add(a, b);
    };
});

// hook Toast.show
Java.perform(function () {
    var textUtils = Java.use("android.text.TextUtils");
    textUtils.isEmpty.implementation = function (a) {
        console.log("textUtils.isEmpty", a);
        return this.isEmpty(a);
    };
});


// Toast.show
function hookToast() {
    Java.perform(function () {
        var Toast = Java.use("android.widget.Toast");

        Toast.show.implementation = function () {
            showStacks();
            console.log("toast.show:");
            return this.show();
        };
    });
}

function showStacks() {
    console.log(
        Java.use("android.util.Log").getStackTraceString(
            Java.use("java.lang.Throwable").$new()
        )
    );
}

// hook 排序方法 Collections.sort
Java.perform(function () {
    var collections = Java.use("java.util.Collections");

    collections.sort.overload("java.util.List").implementation = function (a) {
        try {
            var result = Java.cast(a, Java.use("java.util.ArrayList"));
            console.log("collections sort list:", result.toString());
        } catch (e) { }
        return this.sort(a);
    };

    collections.sort.overload("java.util.List", "java.util.Comparator").implementation = function (a, b) {
        try {
            var result = Java.cast(a, Java.use("java.util.ArrayList"));
            console.log("collections sort Comparator:", result.toString());
        } catch (e) { }
        return this.sort(a, b);
    };
});


// JSONObject.put、getString
Java.perform(function () {
    var jSONObject = Java.use("org.json.JSONObject");

    jSONObject.put.overload("java.lang.String", "java.lang.Object").implementation = function (a, b) {
        console.log("jSONObject.put:", a, b);
        return this.put(a, b);
    };
});


// hook getBytes
Java.perform(function () {
    function showStacks() {
        console.log(
            Java.use("android.util.Log").getStackTraceString(
                Java.use("java.lang.Throwable").$new()
            )
        );
    }

    var str = Java.use("java.lang.String");

    str.getBytes.overload().implementation = function () {
        showStacks();
        var result = this.getBytes();
        var newStr = str.$new(result);
        console.log("str.getBytes() result:", newStr);
        return result;
    };

    str.getBytes.overload("java.lang.String").implementation = function (a) {
        showStacks();
        var result = this.getBytes(a);
        var newStr = str.$new(result);
        console.log("str.getBytes(String) result:", newStr);
        return result;
    };
});


/*
    Hook 字符串构建方法: 
        构建空字符串时会调用 newEmptyString()
        由字符串构建字符串时会调用 newStringFromString()
        由字符数组构建字符串时会调用 newStringFromChars()
    */
Java.perform(function () {
    function showStacks() {
        console.log(
            Java.use("android.util.Log").getStackTraceString(
                Java.use("java.lang.Throwable").$new()
            )
        );
    }

    var stringFactory = Java.use("java.lang.StringFactory");

    stringFactory.newStringFromString.implementation = function (a) {
        showStacks();
        var retval = this.newStringFromString(a);
        console.log("stringFactory.newStringFromString:", retval);
        return retval;
    };

    stringFactory.newStringFromChars.overload("[C").implementation = function (a) {
        showStacks();
        var retval = this.newStringFromChars(a);
        console.log("stringFactory.newStringFromChars:", retval);
        return retval;
    };
});


// hook StringBuilder / StringBuffer，字符串拼接场景经常会走这里。
Java.perform(function () {
    var sb1 = Java.use("java.lang.StringBuilder");
    sb1.toString.implementation = function () {
        var retval = this.toString();
        if (retval.indexOf("Encrypt") != -1) {
            showStacks();
        }
        console.log("StringBuilder.toString:", retval);
        return retval;
    };

    var sb2 = Java.use("java.lang.StringBuffer");
    sb2.toString.implementation = function () {
        var retval = this.toString();
        if (retval.indexOf("username") != -1) {
            showStacks();
        }
        console.log("StringBuffer.toString:", retval);
        return retval;
    };
});


// hook okhttp3
function hookOkhttp3() {
    Java.perform(function () {
        var Request$Builder = Java.use("okhttp3.Request$Builder");
        Request$Builder.addHeader.implementation = function (a, b) {
            showStacks();
            return this.addHeader(a, b);
        };
    });
}

// hook setOnClickListener。获取目标控件 id 后，跟踪点击事件绑定。
function hooksetOnclickById() {
    Java.perform(function () {
        var btn_login_id = Java.use("com.dodonew.online.R$id").btn_login.value;
        console.log("btn_login_id", btn_login_id);

        var view = Java.use("android.view.View");
        view.setOnClickListener.implementation = function (a) {
            if (this.getId() == btn_login_id) {
                showStacks();
                console.log("view.id: " + this.getId());
                console.log("view.setOnClickListener is called");
            }
            return this.setOnClickListener(a);
        };
    });
}

function showStacks() {
    console.log(
        Java.use("android.util.Log").getStackTraceString(
            Java.use("java.lang.Throwable").$new()
        )
    );
}