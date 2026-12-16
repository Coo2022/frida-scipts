// Kimi 2.3.7 版本批量问答 Hook 脚本
function showStacks(){
    console.log(Java.use("android.util.Log").getStackTraceString(
        Java.use("java.lang.Throwable").$new()
    ));
}

function send_input_msg(){
    Java.perform(function () {
        var FileUploadInfo = Java.use('com.moonshot.kimichat.chat.model.FileUploadInfo'); 
        var CompletionOptions = Java.use('b7.l'); 
        var SendBtn = Java.use('com.moonshot.kimichat.chat.viewmodel.g$i');
        var StringCls = Java.use('java.lang.String');
        var ArrayList = Java.use('java.util.ArrayList');
        var count = 0

        // 获取 ChatViewModel 实例
        var targetInstance = null;
        Java.choose('com.moonshot.kimichat.chat.viewmodel.ChatViewModel', {
            onMatch: function(instance){
                // console.log(`Found ChatViewModel instance:\t ${instance}`);
                targetInstance = instance;
            },
            onComplete: function(){
                // console.log("Java.choose finished");
            }
        });

        if (!targetInstance) {
            console.log("No ChatViewModel");
            return;
        }

        // jc.l 接口实现
        var jc_l_impl = Java.registerClass({
            name: 'my.jc.l.impl',
            implements: [Java.use('jc.l')],
            methods: {
                invoke: function (arg) {
                    return null; 
                }
            }
        });

        // var userInput = StringCls.$new(query);
        var promptId = StringCls.$new(""); // 空 promptId
        // sendBy = SendBtn 单例
        var gVarObj = SendBtn.$new();
        // uploadFiles 列表（纯文本场景传空列表）
        var uploadFiles = ArrayList.$new();
        // resultBlock
        var resultBlock = jc_l_impl.$new();
        // completionOptions
        var completionObj = CompletionOptions.$new(false, StringCls.$new(""));

        // var queries = [
        //     "什么是高血压？",
        //     "糖尿病的早期症状有哪些？",
        //     "如何预防感冒？",
        //     "头痛可能由哪些原因引起？",
        //     "胃痛应该吃什么药？",
        //     "失眠有哪些自然疗法？",
        //     "心脏病发作的征兆是什么？"
        // ];

        const file_path = File.readAllText("/data/local/tmp/queries.json");
        const queries = JSON.parse(file_path);

        queries.forEach(function (query, index) {
            setTimeout(function () {
                Java.scheduleOnMainThread(function () {
                    try {
                        count += 1
                        targetInstance.sendInputMessage(query, promptId, gVarObj, uploadFiles, resultBlock, completionObj)
                        console.log("sendTextMessage called: query=" + query + "\tcount: " + count);
                    } catch (e) {
                        console.log("Error calling sendQuery: " + e);
                    }
                });
            }, index * 60000); // 发送提率
        });

        // 主动调用 sendInputMessage 方法
        // targetInstance.sendInputMessage(
        //     userInput,
        //     promptId,
        //     gVarObj,
        //     uploadFiles,
        //     resultBlock,
        //     completionObj
        // );
    });
}

function get_answer(){
    Java.perform(function(){
        // KimiResponse 真实运行时类名就是包 y7.i0
        var KimiResponse = Java.use('y7.i0'); 
        var MessageItem = Java.use('com.moonshot.kimichat.chat.model.MessageItem');
        KimiResponse.d.implementation = function () {
            // console.log("KimiResponse.getData is called");
            var obj = this.d();
            if (obj) {
                var className = obj.$className;
                // console.log("[*] data type:", className);
                if (className === 'com.moonshot.kimichat.chat.model.MessageItem') {
                    // 向下转型
                    var mi = Java.cast(obj, MessageItem);
                    var userContent = mi.getUserContent(); // 直接调用 getter
                    console.log("userContent:", userContent);
                } else {
                    // console.log("Non-MessageItem data:", obj.toString());
                }
            } else {
                // console.log("data is null");
            }
            return obj; 
        };
    })
}


setImmediate(get_answer)
// frida -U -f com.moonshot.kimichat -l /Users/liyujing/dev/fridaProject/Kimi/kimi.js
