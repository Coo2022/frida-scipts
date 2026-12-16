// 蚂蚁财富 9.1.5 批量问答脚本
Java.perform(function() {
  const MxcDataEngineManager = Java.use("com.antgroup.lui.api.mxcDmanager.engine.MxcDataEngineManager");
  const SendParams = Java.use("com.antgroup.lui.api.mxcDmanager.bean.SendParams");

  let currentQuestion = null;
  let firstDisplaySent = false;  // 标记是否已发送第一个DISPLAY
  let queryChatId = null;
  let answer = null;
  let answerChatId = null;

  MxcDataEngineManager.sendMessage.implementation = function(sendParams) {
    try {
      currentQuestion = sendParams.getQuestionContent();
      firstDisplaySent = false;  // 重置为未发送
      console.log(`[SEND] Question: ${currentQuestion}`);
    } catch (e) {
      console.log(`Error in sendMessage: ${e}`);
    }
    return this.sendMessage(sendParams);
  };

  rpc.exports = {
        askQuestion: function(question) {
            let answer = null;
            let final_answer = null;
            Java.perform(() => {
                try {
                    const sendParams = SendParams.$new();
                    sendParams.setQuestionContent(question);
                    sendParams.setFirstChat(true);

                    Java.choose("com.antgroup.lui.api.mxcDmanager.engine.MxcDataEngineManager", {
                        onMatch: function(instance) {
                            instance.sendMessage(sendParams);
                            console.log(`[RPC] Sent question: ${question}`);
                        },
                        onComplete: function() {}
                    });
                } catch (e) {
                    console.log(`Error in askQuestion: ${e}`);
                }

                MxcDataEngineManager.onReceiveMessage.implementation = function(chatResponse) {
                    try {
                        if (!chatResponse || !currentQuestion) return;

                        const actionType = chatResponse.getActionType();
                        const isFinish = chatResponse.isFinish();

                        // 只处理DISPLAY类型的响应
                        if (actionType === "DISPLAY") {
                            const items = chatResponse.getChatItemList();
                            if (items && items.size() > 0) {
                            answer = items.get(0).toString();
                            // console.log(answer)

                            // 检查是否包含特定跳过文本
                            if (answer.includes("好，我先回答这个新的问题。")) {
                                firstDisplaySent = false;  // 重置标记以接收下一个响应
                                return;  // 直接返回不处理
                            }

                            // 只发送第一个完成的DISPLAY响应
                            if (isFinish && !firstDisplaySent) {
                                firstDisplaySent = true;  // 标记已发送
                                final_answer = answer
                            }
                            }
                        }
                    } catch (e) {
                    console.log(`Error in onReceiveMessage: ${e}`);
                    }
                    return this.onReceiveMessage(chatResponse);
                };
            });

            // 同步等待结果
            let startTime = Date.now();
            while ((!final_answer) && (Date.now() - startTime) < 35000) {
                Java.perform(function() {});
                Java.use("java.lang.Thread").sleep(100);
            }
            if (final_answer){
                console.log(`完整回复内容已经发送`);
                return {'answer': final_answer}
            }else {
                console.log(`没有获取到完整回复内容`);
            }
        }
    };
    console.log("Frida hook for MxcDataEngineManager loaded successfully");
});