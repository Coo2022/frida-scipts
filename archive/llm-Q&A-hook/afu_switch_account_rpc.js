// 1.0.68 版本切换账号 Hook 代码
rpc.exports = {
    LogOut: function(){
        // 退出账号
        Java.perform(function() {
            let getMicroApplicationContext = null
            let userInfo = null
            let UserId = ""

            Java.choose("com.alipay.mobile.framework.AlipayApplication", {
                onMatch: function(instace){
                    console.log("find AlipayApplication" + instace);
                    getMicroApplicationContext = instace.getMicroApplicationContext()
                }, onComplete: function(){
                    // console.log("Java.choose is Complete!");
                }
            })

            Java.choose("com.alipay.mobile.common.helper.UserInfoHelper", {
                onMatch: function(instace){
                    console.log("find UserInfoHelper" + instace);
                    userInfo = instace.getUserInfo(getMicroApplicationContext)
                    UserId = userInfo.getUserId()
                    console.log(UserId);
                }, onComplete: function(){
                    // console.log("Java.choose is Complete!");
                }
            })

            let AccountCancellationManager = Java.use("com.alipay.mobile.security.accountcancellation.AccountCancellationManager")
            AccountCancellationManager.$new().cleanAccount(UserId)
            console.log("--- frida 主动调用退出账号成功 ---");
        });
    },
    jump_login_activity: function(){
        // 跳转至登录界面
        /*
            1. 获取当前应用上下文 context
            2. 创建 Intent
            3. 设置要启动的 Activity
            4. 添加 FLAG_ACTIVITY_NEW_TASK 标记
            5. 启动 Activity
        */

        Java.perform(function() {
            Java.choose("com.antgroup.antuserx.ui.login.AntUserXLoginActivity", {
                onMatch: function(instace){
                    var Intent = Java.use("android.content.Intent");  // 创建新的 Intent
                    var intent = Intent.$new(instace, instace.class);
                    instace.startActivity(intent);
                }, onComplete: function(){
                    console.log('find instace Complete');
                }
            })
        });
    },
    Agreement: function(){
        Java.perform(function() {
            Java.choose("com.alipay.mobile.antui.common.AUCheckIcon", {
                onMatch: function(auCheckIcon){
                    auCheckIcon.setIconState(1);  // 勾选用户协议协议
                    // console.log('Agreement is now checked.');
                },onComplete: function(){

                }
            })
        });
    },
    iphone_login: function(){
        Java.perform(function () {
            // 获取到 Activity 实例
            var activity = null;

            Java.choose("com.antgroup.antuserx.ui.login.AntUserXLoginActivity", {
                onMatch: function (instance) {
                    console.log(instance);
                    activity = instance;
                },
                onComplete: function () {
                    // console.log('find instance Complete');
                    
                    // 使用 runOnUiThread 时传入一个匿名实现的 Runnable
                    var Runnable = Java.use("java.lang.Runnable");

                    var runnable = Java.registerClass({
                        name: "com.example.RunnableImpl",
                        implements: [Runnable],
                        methods: {
                            run: function () {
                                // 获取第一个按钮的控件，使用控件的 ID
                                var loginButton = activity.findViewById(1971650621);
                                // 点击第一个按钮
                                loginButton.performClick();
                                // console.log("Clicked the first button");
                            }
                        }
                    });

                    // 在主线程中执行 UI 操作
                    activity.runOnUiThread(runnable.$new());
                }
            });
        });
    },
    input_phone_num: function(phone_number){
        // fullId = com.antgroup.aijk.android.ijkaccount:id/phone_input_edittext
        Java.perform(function () {
            // 获取到 Activity 实例
            var activity = null;

            Java.choose("com.antgroup.antuserx.ui.login.AntUserXLoginActivity", {
                onMatch: function (instance) {
                    // console.log(instance);
                    activity = instance;
                },
                onComplete: function () {
                    console.log('find instance Complete');
                    
                    // 使用 runOnUiThread 时传入一个匿名实现的 Runnable
                    var Runnable = Java.use("java.lang.Runnable");

                    var runnable = Java.registerClass({
                        name: "com.example.RunnableImpl",
                        implements: [Runnable],
                        methods: {
                            run: function () {
                            var editText = activity.findViewById(1971650638);
                            // console.log("editText class: " + editText.getClass().getName());
                            
                            // 强制转换为 EditText 类型
                            var EditText = Java.use("android.widget.EditText");
                            var editTextInstance = Java.cast(editText, EditText);

                            // 使用 String 类来创建 CharSequence 对象
                            var String = Java.use("java.lang.String");
                            var text = String.$new("18106374696");
                            // 获取 TextView$BufferType 枚举
                            var TextViewBufferType = Java.use("android.widget.TextView$BufferType");
                            var bufferType = TextViewBufferType.NORMAL.value;
                            // 设置文本
                            editTextInstance.setText(text, bufferType);
                            // editTextInstance.setText(text);
                            
                            // console.log("文本设置成功");
                            }
                        }
                    });
                    // 在主线程中执行 UI 操作
                    activity.runOnUiThread(runnable.$new());
                }
            });
        });
    },
    click_next: function(){
        Java.perform(function () {
            // 获取到 Activity 实例
            var activity = null;

            Java.choose("com.antgroup.antuserx.ui.login.AntUserXLoginActivity", {
                onMatch: function (instance) {
                    console.log(instance);
                    activity = instance;
                },
                onComplete: function () {
                    // console.log('find instance Complete');
                    
                    // 使用 runOnUiThread 时传入一个匿名实现的 Runnable
                    var Runnable = Java.use("java.lang.Runnable");

                    var runnable = Java.registerClass({
                        name: "com.example.RunnableImpl",
                        implements: [Runnable],
                        methods: {
                            run: function () {
                                // 获取第二个按钮的控件，使用控件的 ID
                                var nextButton = activity.findViewById(1971650641);
                                nextButton.performClick();
                                // console.log("Clicked the nextButton");
                            }
                        }
                    });

                    // 在主线程中执行 UI 操作
                    activity.runOnUiThread(runnable.$new());
                }
            });
        });
    }
}