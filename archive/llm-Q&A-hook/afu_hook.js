// 阿福 1.0.68 问答 Hook 脚本
let queryChatId = null;
let answer = null;
let answerChatId = null;
var viewModel = null


function sendQuery(){
    Java.perform(function () {
       console.log(`---- 通过RPC开始拦截queryChatId ----`);
       Java.perform(function() {
           let GrpcClient = Java.use("com.antgroup.aijk.android.ijkchat.biz.conversation.grpc.GrpcClient");
           GrpcClient["onQuery"].implementation = function (chatId) {
               queryChatId = chatId;
               console.log("Captured QuerychatId: " + queryChatId);
               return this["onQuery"](chatId)
           };
       });

       console.log(`---- 通过RPC开始拦截回复 ----`);
       Java.perform(function() {
           let CardResponseModel = Java.use("com.antgroup.aijk.android.ijkchat.biz.conversation.data.ChatLocalModel$CardResponseModel");
           CardResponseModel["$init"].overload('java.lang.String', 'java.lang.String', 'java.lang.String', 'com.antgroup.aijk.android.ijkchat.biz.conversation.data.FeedbackDataModel', 'boolean', 'java.lang.String', 'java.lang.String', 'com.alibaba.fastjson.JSONObject', 'java.lang.String', 'boolean', 'boolean', 'java.lang.String', 'java.util.Map', 'boolean', 'boolean').implementation = function (itemId, sessionId, chatId, feedbackDataModel, z, resultType, str, jSONObject, str2, z2, z3, actionType, map, z4, z5) {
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
       });


        // 获取 IJKChatFragment 以访问 ViewModel
        var IJKChatFragment = Java.use("com.antgroup.aijk.android.ijkchat.biz.fragment.IJKChatFragment");
        var fragment = null;

        Java.choose(IJKChatFragment.$className, {
            onMatch: function (instance) {
                fragment = instance;
                console.log('find IJKChatFragment:\t' + IJKChatFragment);
            },
            onComplete: function () {}
        });

        if (fragment == null) {
            console.log("Error: IJKChatFragment not found");
            return;
        }

        // 获取 ViewModel 实例对象
        viewModel = fragment.getMViewModel(); 
        console.log('find viewModel: ', viewModel);

        if (viewModel == null) {
            console.log("Error: ViewModel not found");
            return;
        }
    });

}


function main(){
        Java.perform(function () {
        // const queries = ['你好AQ', "今天是多少号", "感冒如何治疗"];
        const file_path = File.readAllText("/data/local/tmp/queries.json");
        const queries = JSON.parse(file_path);
        const results = [];
        let activeQuery = null;

        // 1. 定义响应监控器
        const watchAnswer = setInterval(() => {
            if (answer && activeQuery && (queryChatId === answerChatId)) {
                const result = {
                    ChatId: queryChatId,
                    query: activeQuery,
                    answer: answer
                };
                
                // 立即追加写入
                const file = new File('/data/data/com.antgroup.aijk.android/answer_jshook.jsonl', 'a');
                file.write(JSON.stringify(result) + '\n');
                file.flush();
                file.close();
                console.log('实时写入:', result.query);

                // 备份
                results.push(result);

                // 重置状态
                answer = null;
                queryChatId = null;
                answerChatId = null;
            }
        }, 500);

        // 2. 按间隔发送请求
        queries.forEach((question, index) => {
            setTimeout(() => {
                Java.scheduleOnMainThread(() => {
                    activeQuery = question;
                    console.log('[发送]', question);
                    try {
                        viewModel.sendQuery(question, "edit_text", null, null); // 1.0.68 版本去掉布尔类型参数
                    } catch (e) {
                        console.error('发送失败:', e);
                    }
                });
            }, index * 40000); // 40秒间隔
        });

       setTimeout(() => {
            clearInterval(watchAnswer);
            console.log(`所有操作完成，共捕获 ${results.length} 条结果`);
        }, queries.length * 40000 + 10000);

    });
}

// setTimeout(sendQuery, 4000)
// setTimeout(main, 6000)