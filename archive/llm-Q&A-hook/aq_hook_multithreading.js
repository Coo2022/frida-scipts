// 阿福 1.0.68 多线程问答 Hook 脚本
// ===== 全局变量 =====
let queryChatId = null;
let answer = null;
let answerChatId = null;
var viewModel = null;

// ===== 拦截查询和答案 =====
function sendQuery() {
    Java.perform(function () {

        // 拦截查询 chatId
        console.log("---- Hook onQuery ----");
        let GrpcClient = Java.use("com.antgroup.aijk.android.ijkchat.biz.conversation.grpc.GrpcClient");
        GrpcClient["onQuery"].implementation = function (chatId) {
            queryChatId = chatId;
            console.log("Captured QuerychatId: " + queryChatId);
            return this["onQuery"](chatId);
        };

        // 拦截答案构造
        console.log("---- Hook CardResponseModel ----");
        let CardResponseModel = Java.use("com.antgroup.aijk.android.ijkchat.biz.conversation.data.ChatLocalModel$CardResponseModel");
        CardResponseModel["$init"].overload(
            'java.lang.String', 'java.lang.String', 'java.lang.String',
            'com.antgroup.aijk.android.ijkchat.biz.conversation.data.FeedbackDataModel',
            'boolean', 'java.lang.String', 'java.lang.String',
            'com.alibaba.fastjson.JSONObject',
            'java.lang.String', 'boolean', 'boolean', 'java.lang.String',
            'java.util.Map', 'boolean', 'boolean'
        ).implementation = function (
            itemId, sessionId, chatId, feedbackDataModel, z, resultType, str, jSONObject,
            str2, z2, z3, actionType, map, z4, z5
        ) {
            if (z3) {
                let json_data = JSON.parse(str2);
                if (json_data[0].data.content && json_data[0].data.content.children) {
                    var children = json_data[0].data.content.children;
                    for (var i = 0; i < children.length; i++) {
                        var child = children[i];
                        if (child.name == "xui-card-markdown") {
                            answer = child.params.text;
                            answerChatId = chatId;
                            console.log("AQ 回复内容:\n" + answer);
                            console.log("answerChatId: " + answerChatId);
                        }
                    }
                }
            }
            return this["$init"](itemId, sessionId, chatId, feedbackDataModel, z, resultType, str, jSONObject, str2, z2, z3, actionType, map, z4, z5);
        };

        // 获取 ViewModel
        let IJKChatFragment = Java.use("com.antgroup.aijk.android.ijkchat.biz.fragment.IJKChatFragment");
        var fragment = null;

        Java.choose(IJKChatFragment.$className, {
            onMatch: function (instance) {
                fragment = instance;
                console.log("find IJKChatFragment:\t" + instance);
            },
            onComplete: function () {}
        });

        if (fragment == null) {
            console.error("Error: IJKChatFragment not found");
            return;
        }

        viewModel = fragment.getMViewModel();
        console.log("find viewModel: ", viewModel);

        if (viewModel == null) {
            console.error("Error: ViewModel not found");
            return;
        }
    });
}

// ===== 多线程并发发送 =====
// 1.0.6.8 版本，sendQuery 参数发生变化
function multiThreadQueries_1_0_6_8(viewModel, queries) {
    Java.perform(function () {
        var Thread = Java.use("java.lang.Thread");

        queries.forEach(function (question, idx) {
            var Runnable = Java.registerClass({
                name: "com.frida.QueryTask" + idx,
                implements: [Java.use("java.lang.Runnable")],
                methods: {
                    run: function () {
                        try {
                            console.log("[线程 " + idx + "] 发送: " + question);
                            viewModel.sendQuery(question, "edit_text", null, null);
                        } catch (e) {
                            console.error("线程 " + idx + " 发送失败: " + e);
                        }
                    }
                }
            });

            var t = Thread.$new(Runnable.$new());
            t.start();
        });
    });
}

// 1.0.1.8 版本
function multiThreadQueries(viewModel, queries) {
    Java.perform(function () {
        var Thread = Java.use("java.lang.Thread");

        queries.forEach(function (question, idx) {
            var Runnable = Java.registerClass({
                name: "com.frida.QueryTask" + idx,
                implements: [Java.use("java.lang.Runnable")],
                methods: {
                    run: function () {
                        try {
                            console.log("[线程 " + idx + "] 发送: " + question);
                            // viewModel.sendQuery(question, "edit_text", false, null, null);
                            setTimeout(viewModel.sendQuery(question, "edit_text", false, null, null), 100)
                        } catch (e) {
                            console.error("线程 " + idx + " 发送失败: " + e);
                        }
                    }
                }
            });

            var t = Thread.$new(Runnable.$new());
            t.start();
        });
    });
}

// ===== 主流程 =====
function main() {
    Java.perform(function () {
        const file_path = File.readAllText("/data/local/tmp/queries.json");
        const queries = JSON.parse(file_path);
        const results = [];

        // 并发批量发送
        // multiThreadQueries(viewModel, queries);
        multiThreadQueries_1_0_6_8(viewModel, queries);
    });
}

// ===== 启动 =====
setTimeout(sendQuery, 6000);
setTimeout(main, 8000);

// frida -U -f com.antgroup.aijk.android -l /Users/liyujing/dev/fridaProject/multithread/aq_hook_multithreading_new.js