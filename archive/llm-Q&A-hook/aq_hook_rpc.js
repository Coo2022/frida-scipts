// 阿福 1.0.68 批量问答 frida rpc 脚本
rpc.exports = {
   // 发送查询的RPC方法
   sendQuery: function(query, interval) {
        let queryChatId = null;
        let answer = null;
        let answerChatId = null;

       console.log(`---- 通过RPC开始拦截queryChatId ----`);
       Java.perform(function() {
           let GrpcClient = Java.use("com.antgroup.aijk.android.ijkchat.biz.conversation.grpc.GrpcClient");
           GrpcClient["onQuery"].implementation = function (chatId) {
               queryChatId = chatId;
               console.log("Captured QuerychatId: " + queryChatId);
               return this.onQuery(chatId);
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
                               break;
                           }
                       }
                   }
               }
              return this["$init"](itemId, sessionId, chatId, feedbackDataModel, z, resultType, str, jSONObject, str2, z2, z3, actionType, map, z4, z5);
           };
       });

       console.log(`---- 通过RPC开始发送query----`);
       let result = null;
       Java.perform(function () {
           // 获取 IJKChatFragment 以访问 ViewModel
           var IJKChatFragment = Java.use("com.antgroup.aijk.android.ijkchat.biz.fragment.IJKChatFragment");
           var fragment = null;

           // 获取 IJKChatFragment 实例
           Java.choose(IJKChatFragment.$className, {
               onMatch: function (instance) {
                   fragment = instance;
               },
               onComplete: function () {}
           });

           if (fragment == null) {
               console.log("Error: IJKChatFragment not found");
               return {status: "error", message: "IJKChatFragment not found"};
           }

           // 获取 ViewModel 实例对象
           var viewModel = fragment.getMViewModel();
           if (viewModel == null) {
               console.log("Error: ViewModel not found");
               return {status: "error", message: "ViewModel not found"};
           }

           // 发送 query
           viewModel.sendQuery(query, "edit_text", false, null, null);
           console.log("sendQuery: " + query);
       });

       // 同步等待结果
        let startTime = Date.now();
        while ((!answer || !answerChatId) && (Date.now() - startTime) < 40000) {
            Java.perform(function() {});
            Java.use("java.lang.Thread").sleep(100);
        }
        
       if (queryChatId == answerChatId){
            return {'ChatId': queryChatId, "query": query, "answer": answer};
       }else {
            return {status: "error", message: "queryChatId and answerChatId do not match"};
       }
   }
};


