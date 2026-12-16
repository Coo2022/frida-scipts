/*
 * 目标应用：com.aurora.xiaohe.aidoctor
 * 版本：1.5.0
 *
 * 脚本用途：
 * 1. Hook AppBizIM.sendTextMessage，抓取发送提问
 * 2. Hook MessageManager 相关方法，抓取小荷 AI 医生回复内容和渲染完成消息 ID。
 * 3. 主动调用 AppBizIM.sendTextMessage 批量发送提问
 *
 * 启动命令：
 * frida -U -f com.aurora.xiaohe.aidoctor -l xiaohe_im_hook.js
 */

function hook_send() {
    console.log("--- hook_send ---");

    Java.perform(function () {
        const HashMap = Java.use("java.util.HashMap");
        const AppBizIM = Java.use("com.aurora.xiaohe.biz.core.im.AppBizIM");

        AppBizIM.sendTextMessage.implementation = function (str, str2, map, map2, eVar) {
            console.log("AppBizIM.sendTextMessage is called !");
            console.log(`str=${str}, str2=${str2}, map=${map}, map2=${map2}, eVar=${eVar}`);

            const arg_map1 = Java.cast(map, HashMap);
            const arg_map2 = Java.cast(map2, HashMap);

            console.log("arg_map1:\n" + arg_map1.toString());
            console.log("arg_map2:\n" + arg_map2.toString());

            // showStacks();

            const result = this.sendTextMessage(str, str2, map, map2, null);
            console.log(`AppBizIM.sendTextMessage result=${result}`);
            return result;
        };
    });
}

function getServerMsgId() {
    Java.perform(function () {
        const BIMMessage = Java.use("com.bytedance.im.core.api.model.BIMMessage");

        BIMMessage.getServerMsgId.implementation = function () {
            const result = this.getServerMsgId();
            ServerMsgId = result;
            console.log(`\n已获取ServerMsgId: ${ServerMsgId}`);
            return result;
        };
    });
}

function hook_answer() {
    console.log("--- start hook_answer ---");

    Java.perform(function () {
        const MessageManager = Java.use(
            "com.aurora.xiaohe.feature.logic.chatlist.message.MessageManager"
        );

        MessageManager.i.implementation = function (messageManager, chatMessage) {
            console.log("\n已获取完成小荷AI医生回复内容:\n" + chatMessage);
            return this.i(messageManager, chatMessage);
        };

        MessageManager.A.implementation = function (arg) {
            renderFinishedMsgId = arg;
            console.log(`\n已获取renderFinishedMsgId: ${renderFinishedMsgId}`);
            return this.A(arg);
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

function call_sendTextMessage() {
    let chatId = null;
    let HashMap = null;
    let arg_map = null;
    let count = 0;

    Java.perform(function () {
        HashMap = Java.use("java.util.HashMap");
        arg_map = HashMap.$new();
        arg_map.put("a", "order_method=input");

        let AiChatViewModel = null;
        Java.choose("com.aurora.xiaohe.feature.logic.chatlist.AiChatViewModel", {
            onMatch: function (instance) {
                AiChatViewModel = instance;
            },
            onComplete: function () {}
        });

        chatId = AiChatViewModel.q0();
    });

    Java.perform(function () {
        let AppBizIM = null;

        Java.choose("com.aurora.xiaohe.biz.core.im.AppBizIM", {
            onMatch: function (instance) {
                AppBizIM = instance;
                console.log("find d AppBizI: " + AppBizIM);
            },
            onComplete: function () {}
        });

        if (AppBizIM) {
            const file_path = File.readAllText("/data/local/tmp/queries.json");
            const queries = JSON.parse(file_path);

            queries.forEach(function (query, index) {
                setTimeout(function () {
                    Java.scheduleOnMainThread(function () {
                        try {
                            count += 1;
                            AppBizIM.sendTextMessage(chatId, query, arg_map, arg_map, null);
                            console.log(
                                "sendTextMessage called: query=" + query + "\tcount: " + count
                            );
                        } catch (e) {
                            console.log("Error calling sendQuery: " + e);
                        }
                    });
                }, index * 30000);
            });
        }
    });
}

hook_send();
hook_answer();
getServerMsgId();
// 延迟5S执行发送
setTimeout(call_sendTextMessage, 5000);
