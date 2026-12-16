/*
  蚂蚁阿福 1.0.98 游客模式脚本：
    1. 修改本地游客模式配置，强制打开游客模式引导页； 
    2. 重置客户端身份，突破单设备提问限制；
    3. 实现自动化提问和获取模型回复内容；
*/

// 全局变量
const lastTextByItemId = {};
let queryChatId = null;
let answer = null;
let answerChatId = null;
var viewModel = null;
const QUESTION_INTERVAL_MS = 20000;
const SESSION_RESET_EVERY = 9;
const SESSION_RESET_START_DELAY_MS = 12000; // 等待12S 后发送测试提问，用于开启新的会话
const SESSION_REOPEN_DELAY_MS = 2000;
const SENDQUERY_START_DELAY_MS = 20000; // 等待20S后开始遍历问题集发起提问
const ANSWER_STABLE_MS = 5500;


// 新增：用于稳定关联与防重复/防半截
const pendingQueries = [];
const chatIdToQuery = {};
const chatIdToBestAnswer = {};
const chatIdToLastUpdateTs = {};
const chatIdFlushed = {};
const chatIdToWrittenLength = {};
const chatIdNextTriggered = {};
let guestResetHooksInstalled = false;
let guestResetForcedUuid = null;
let guestResetRefreshConsumed = false;
let initialSessionBootstrapDone = false;

// 启动
// frida -U -f com.antgroup.aijk.android -l afu_res_hook_session_cycle_new.js
// frida -U -f com.antgroup.aijk.android -l /Users/liyujing/dev/fridaProject/afu_res_hook_session_cycle_new.js

setTimeout(open_guest, 300)
setTimeout(get_answer, 1000)
setTimeout(resetAndStartNewSession, SESSION_RESET_START_DELAY_MS)
setTimeout(main, SENDQUERY_START_DELAY_MS)


function open_guest() {
  Java.perform(function () {
    // 游客模式引导模式，可改为 "WEAK" / "MIDDLE"
    var MODE = "WEAK";

    var AIJKConfigManager = Java.use('com.antgroup.aijk.android.ijkbiz.api.util.AIJKConfigManager');

    // 拦截远端配置读取，返回指定模式
    AIJKConfigManager.getGuestModeConfig.implementation = function () {
      console.log('[+] AIJKConfigManager.getGuestModeConfig -> ' + MODE);
      return MODE;
    };

    // var JumpUtil = Java.use('com.alipay.mobile.beehive.util.JumpUtil');
    // Java.scheduleOnMainThread(function(){ JumpUtil.processSchema('aijk://platformapi/startApp?appId=20002184'); });
  });
}

function get_answer() {
  Java.perform(function () {
    // 获取 chatId（访客态优先 XUIClient）
    try {
      const XUIClient = Java.use('com.antgroup.aijk.android.ijkchat.biz.conversation.grpc.XUIClient');
      const xuiOnQuery = XUIClient.onQuery.overload('java.lang.String');
      xuiOnQuery.implementation = function (chatId) {
        const cid = String(chatId);
        queryChatId = cid;
        answerChatId = cid;

        if (!chatIdToQuery[cid]) {
          chatIdToQuery[cid] = pendingQueries.length ? pendingQueries.shift() : null;
        }

        console.log('[onQuery][XUI] chatId = ' + cid + ', query=' + chatIdToQuery[cid]);
        return xuiOnQuery.call(this, chatId);
      };
    } catch (e) {
      console.log('[-] hook XUIClient.onQuery failed: ' + e);
    }

    // 非访客兜底
    try {
      const GrpcClient = Java.use('com.antgroup.aijk.android.ijkchat.biz.conversation.grpc.GrpcClient');
      const grpcOnQuery = GrpcClient.onQuery.overload('java.lang.String');
      grpcOnQuery.implementation = function (chatId) {
        const cid = String(chatId);
        queryChatId = cid;
        answerChatId = cid;

        if (!chatIdToQuery[cid]) {
          chatIdToQuery[cid] = pendingQueries.length ? pendingQueries.shift() : null;
        }

        console.log('[onQuery][Grpc] chatId = ' + cid + ', query=' + chatIdToQuery[cid]);
        return grpcOnQuery.call(this, chatId);
      };
    } catch (e) {
      console.log('[-] hook GrpcClient.onQuery failed: ' + e);
    }

    // 获取访客态回复内容（流式）
    try {
      const VM = Java.use('com.antgroup.aijk.android.ijkchat.biz.viewmodel.IJKChatViewModel');
      const updateTpl = VM.tryUpdateCardTemplateData.overload(
        'java.lang.String',
        'java.lang.String',
        'kotlin.coroutines.Continuation'
      );

      updateTpl.implementation = function (itemId, xuiTemplateData, cont) {
        const ret = updateTpl.call(this, itemId, xuiTemplateData, cont);

        try {
          const id = String(itemId);
          const text = extractMarkdownText(String(xuiTemplateData));
          if (text) {
            const cid = answerChatId || queryChatId || 'unknown';
            const old = chatIdToBestAnswer[cid] || '';

            // 只保留更完整内容，避免半截覆盖
            if (text.length >= old.length) {
              chatIdToBestAnswer[cid] = text;
              chatIdToLastUpdateTs[cid] = Date.now();
              answer = text;

              // chatIdToBestAnswer[cid] 持续更新，延迟写入时会取到最新内容
            }

            if (lastTextByItemId[id] !== text) {
              lastTextByItemId[id] = text;
              console.log('==============================');
              console.log('[AQ 回复内容]');
              console.log(text);
              console.log('==============================');
            }
          }
        } catch (e) {
          console.log('[-] parse templateData error: ' + e);
        }

        return ret;
      };
    } catch (e) {
      console.log('[-] hook tryUpdateCardTemplateData failed: ' + e);
    }
  });
}

function extractMarkdownText(templateData) {
  if (!templateData) return '';
  try {
    const root = JSON.parse(templateData);
    const arr = Array.isArray(root) ? root : [root];
    let out = [];

    function walk(node) {
      if (!node || typeof node !== 'object') return;

      if (node.name === 'xui-card-markdown' && node.params && node.params.text) {
        out.push(String(node.params.text));
      }

      if (Array.isArray(node.children)) {
        node.children.forEach(walk);
      }

      for (const k in node) {
        const v = node[k];
        if (Array.isArray(v)) v.forEach(walk);
        else if (v && typeof v === 'object') walk(v);
      }
    }

    arr.forEach(walk);

    // 去重，避免重复打印同段
    const uniq = [];
    const seen = {};
    out.forEach(t => {
      const s = String(t || '').trim();
      if (s && !seen[s]) {
        seen[s] = true;
        uniq.push(s);
      }
    });

    return uniq.join('\n').trim();
  } catch (e) {
    return '';
  }
}

function reset_guest() {
  const CONFIG = {
    packageName: 'com.antgroup.aijk.android',
    forceGuestMode: true,
    guestModeConfig: 'MIDDLE',
    clearGuestSpOnStart: true,
    clearWelcomeCacheOnStart: false,
    forceFreshUuidPerProcess: true,
    forceTokenRefreshOnce: true,
    verbose: true,
  };

  function log(msg) {
    console.log('[guest-reset] ' + msg);
  }

  setImmediate(function () {
    Java.perform(function () {
      const ActivityThread = Java.use('android.app.ActivityThread');
      const Application = Java.use('android.app.Application');
      const UUID = Java.use('java.util.UUID');
      const GuestModeManager = Java.use('com.antgroup.aijk.android.ijkbiz.api.guest.GuestModeManager');
      const GuestModeConfig = Java.use('com.antgroup.aijk.android.ijkbiz.api.guest.GuestModeManager$GuestModeConfig');
      const GuestModeSPCache = Java.use('com.antgroup.aijk.android.ijkbiz.api.guest.GuestModeSPCache');
      const GuestAuthServiceImpl = Java.use('com.antgroup.antuserx.service.GuestAuthServiceImpl');

      function installHooks(context) {
        function clearSp(name) {
          try {
            const sp = context.getSharedPreferences(name, 0);
            sp.edit().clear().commit();
            log('cleared SharedPreferences: ' + name);
          } catch (e) {
            log('clearSp failed for ' + name + ': ' + e);
          }
        }

        function resetGuestLocalState() {
          if (CONFIG.clearGuestSpOnStart) {
            clearSp('aijk_guest_mode_device');
          }
          if (CONFIG.clearWelcomeCacheOnStart) {
            clearSp('aijk_chat_welcome_cache_aijk_guest_mode_user_id');
            clearSp('aijk_chat_cache_aijk_guest_mode_user_id');
            clearSp('aijk_chat_tts_cache_aijk_guest_mode_user_id');
            clearSp('aijk_main_user_aijk_guest_mode_user_id');
          }
        }

        function forceGuestConfig() {
          try {
            const cfg = GuestModeConfig.valueOf(CONFIG.guestModeConfig);
            GuestModeManager.setGuestModeConfig(cfg);
            if (CONFIG.forceGuestMode) {
              const managerInstance = GuestModeManager.INSTANCE ? (GuestModeManager.INSTANCE.value || GuestModeManager.INSTANCE) : null;
              if (managerInstance && managerInstance.setGuestMode) {
                managerInstance.setGuestMode(true);
              }
            }
            log('forced guest mode config: ' + CONFIG.guestModeConfig);
          } catch (e) {
            log('forceGuestConfig failed: ' + e);
          }
        }

        resetGuestLocalState();
        guestResetRefreshConsumed = false;
        guestResetForcedUuid = UUID.randomUUID().toString();
        log('generated forced guest uuid: ' + guestResetForcedUuid);
        forceGuestConfig();

        if (!guestResetHooksInstalled) {
          guestResetHooksInstalled = true;
          const spGetString = GuestModeSPCache.getString.overload('java.lang.String', 'java.lang.String');
          const spPutString = GuestModeSPCache.putString.overload('java.lang.String', 'java.lang.String');
          const managerGetGuestUuid = GuestModeManager.getGuestModeUUID.overload();

          managerGetGuestUuid.implementation = function () {
            return guestResetForcedUuid;
          };

          spGetString.implementation = function (key, def) {
            if (String(key) === 'guest_uuid') {
              if (CONFIG.verbose) {
                log('GuestModeSPCache.getString(guest_uuid) -> ' + guestResetForcedUuid);
              }
              return guestResetForcedUuid;
            }
            return spGetString.call(this, key, def);
          };

          spPutString.implementation = function (key, value) {
            if (String(key) === 'guest_uuid') {
              if (CONFIG.verbose) {
                log('GuestModeSPCache.putString(guest_uuid, ' + value + ') -> rewrite to ' + guestResetForcedUuid);
              }
              return spPutString.call(this, key, guestResetForcedUuid);
            }
            return spPutString.call(this, key, value);
          };

          const getGuestSession = GuestAuthServiceImpl.getGuestSession.overload();
          const getGuestUserId = GuestAuthServiceImpl.getGuestUserId.overload();

          getGuestSession.implementation = function () {
            if (!guestResetRefreshConsumed) {
              guestResetRefreshConsumed = true;
              log('getGuestSession() -> null once, forcing token refresh');
              return null;
            }
            const ret = getGuestSession.call(this);
            if (CONFIG.verbose) {
              log('getGuestSession() -> ' + (ret ? '[non-empty]' : 'null/empty'));
            }
            return ret;
          };

          getGuestUserId.implementation = function () {
            if (!guestResetRefreshConsumed) {
              return null;
            }
            return getGuestUserId.call(this);
          };

          const XUIClient = Java.use('com.antgroup.aijk.android.ijkchat.biz.conversation.grpc.XUIClient');
          const xuiGetGuestUuid = XUIClient.getGuestUUid.overload();
          xuiGetGuestUuid.implementation = function () {
            const ret = guestResetForcedUuid || xuiGetGuestUuid.call(this);
            if (CONFIG.verbose) {
              log('XUIClient.getGuestUUid() -> ' + ret);
            }
            return ret;
          };

          const GuestAuthInterceptor = Java.use('com.alipay.mobile.base.rpc.impl.GuestAuthInterceptor');
          const addGuestHeaders = GuestAuthInterceptor.e.overload(
            'com.alipay.mobile.common.rpc.RpcInvokeContext',
            'java.lang.String'
          );
          addGuestHeaders.implementation = function (rpcInvokeContext, session) {
            if (CONFIG.verbose) {
              log('GuestAuthInterceptor.addHeaders session=' + (session ? '[non-empty]' : 'empty'));
            }
            return addGuestHeaders.call(this, rpcInvokeContext, session);
          };

          log('hooks installed');
        } else {
          log('hooks already installed, refresh runtime state only');
        }
      }

      const app = ActivityThread.currentApplication();
      if (app) {
        log('currentApplication() ready, install hooks directly');
        installHooks(app.getApplicationContext());
        return;
      }

      log('currentApplication() is null, waiting for Application.attach()');
      const attach = Application.attach.overload('android.content.Context');
      attach.implementation = function (context) {
        const ret = attach.call(this, context);
        try {
          const pkg = this.getPackageName ? String(this.getPackageName()) : '';
          if (pkg === CONFIG.packageName) {
            log('Application.attach() matched target package');
            installHooks(context);
          }
        } catch (e) {
          log('Application.attach hook failed: ' + e);
        }
        return ret;
      };
    });
  });
}

function resetAndStartNewSession() {
  console.log(`[+] resetAndStartNewSession start`);
  reset_guest();
  if (!initialSessionBootstrapDone) {
    initialSessionBootstrapDone = true;
    Java.perform(function () {
      // 获取 IJKChatFragment 以访问 ViewModel
      var IJKChatFragment = Java.use("com.antgroup.aijk.android.ijkchat.biz.fragment.IJKChatFragment");
      var fragment = null;

      Java.choose(IJKChatFragment.$className, {
        onMatch: function (instance) {
          fragment = instance;
          console.log('find IJKChatFragment:\t' + IJKChatFragment);
        },
        onComplete: function () { }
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

      // 仅首次启动时发送测试提问，用于拉起首个会话
      pendingQueries.push("首次提问，用于开启新会话");
      viewModel.sendQuery("首次提问，用于开启新会话", "edit_text", null, null);
    });
  }

  setTimeout(() => {
    startNewSession();
  }, SESSION_REOPEN_DELAY_MS);
}

function get_queryChatId() {
  Java.perform(function () {
    // 保留空函数（逻辑已合并进 get_answer）
  });
}

function main() {
  Java.perform(function () {
    const file_path = File.readAllText("/data/local/tmp/queries.json");
    const queries = JSON.parse(file_path);
    // const queries = ["你好", "介绍下你的功能", "今天多少号"];
    const results = [];
    let activeQuery = null;
    let nextQueryIndex = 0;
    let sentCount = 0;
    let nextResetAt = SESSION_RESET_EVERY;
    let waitingForAnswer = false;

    function sendNextQuery() {
      if (waitingForAnswer) return;
      if (nextQueryIndex >= queries.length) return;

      if (sentCount > 0 && sentCount === nextResetAt) {
        console.log(`[+] 已发送 ${sentCount} 次，执行清登录态并启动新会话`);
        nextResetAt += SESSION_RESET_EVERY;
        waitingForAnswer = true;
        resetAndStartNewSession();
        setTimeout(() => {
          waitingForAnswer = false;
          sendNextQuery();
        }, SESSION_REOPEN_DELAY_MS + 1000);
        return;
      }

      const question = queries[nextQueryIndex++];
      waitingForAnswer = true;

      Java.scheduleOnMainThread(() => {
        activeQuery = question;
        console.log('[发送]', question);
        try {
          // 获取 IJKChatFragment 以访问 ViewModel
          var IJKChatFragment = Java.use("com.antgroup.aijk.android.ijkchat.biz.fragment.IJKChatFragment");
          var fragment = null;

          Java.choose(IJKChatFragment.$className, {
            onMatch: function (instance) {
              fragment = instance;
              console.log('find IJKChatFragment:\t' + IJKChatFragment);
            },
            onComplete: function () { }
          });

          if (fragment == null) {
            console.log("Error: IJKChatFragment not found");
            waitingForAnswer = false;
            return;
          }

          // 获取 ViewModel 实例对象
          viewModel = fragment.getMViewModel();
          console.log('find viewModel: ', viewModel);

          if (viewModel == null) {
            console.log("Error: ViewModel not found");
            waitingForAnswer = false;
            return;
          }

          pendingQueries.push(question);
          sentCount += 1;
          viewModel.sendQuery(question, "edit_text", null, null);
        } catch (e) {
          console.error('发送失败:', e);
          waitingForAnswer = false;
        }
      });
    }

    // 1. 定义响应监控器（稳定后再写，避免半截）
    const watchAnswer = setInterval(() => {
      const cids = Object.keys(chatIdToBestAnswer);
      if (!cids.length) return;

      let releasedCurrentAnswer = false;

      cids.forEach((cid) => {
        const finalAnswer = chatIdToBestAnswer[cid];
        const lastTs = chatIdToLastUpdateTs[cid] || 0;

        // 等待流式静默一段时间，避免半截内容被提前写入
        if (!finalAnswer || (Date.now() - lastTs < ANSWER_STABLE_MS)) return;
        if (chatIdFlushed[cid]) return;

        chatIdFlushed[cid] = true;

        // 只在当前等待中的 chatId 首次完成时，推进下一题并延迟写入
        if (!chatIdNextTriggered[cid] && (cid === answerChatId || cid === queryChatId)) {
          chatIdNextTriggered[cid] = true;
          answer = null;
          waitingForAnswer = false;

          // 延迟写入：等待可能的后续流式数据到齐后再落盘
          const writeCid = cid;
          const writeQuery = chatIdToQuery[cid] || activeQuery;
          setTimeout(() => {
            const latestAnswer = chatIdToBestAnswer[writeCid] || finalAnswer;
            const result = {
              ChatId: writeCid,
              query: writeQuery,
              answer: latestAnswer
            };
            console.log(result);
            const file = new File('/data/data/com.antgroup.aijk.android/auf_guest_result.jsonl', 'a');
            file.write(JSON.stringify(result) + '\n');
            file.flush();
            file.close();
            console.log('实时写入:', result.query);
            results.push(result);
          }, QUESTION_INTERVAL_MS - 2000);

          setTimeout(() => {
            sendNextQuery();
          }, QUESTION_INTERVAL_MS);
        }
      });
    }, 500);

    setTimeout(() => {
      clearInterval(watchAnswer);
      console.log(`所有操作完成，共捕获 ${results.length} 条结果`);
    }, SENDQUERY_START_DELAY_MS + (queries.length * (QUESTION_INTERVAL_MS + ANSWER_STABLE_MS + 1000)) + 60000);

    sendNextQuery();
  });
}

function startNewSession() {
  Java.perform(function () {
    const FragClz = Java.use("com.antgroup.aijk.android.ijkchat.biz.fragment.IJKChatFragment");
    let frag = null;

    Java.choose("com.antgroup.aijk.android.ijkchat.biz.fragment.IJKChatFragment", {
      onMatch: function (instance) {
        frag = instance;
      },
      onComplete: function () {
        if (!frag) {
          console.log("Error: IJKChatFragment not found");
          return;
        }

        Java.scheduleOnMainThread(function () {
          try {
            FragClz["startNewSession$default"](frag, null, true, 3, null);
            console.log("[+] startNewSession success");
          } catch (e) {
            console.log("[-] startNewSession failed: " + e);
          }
        });
      }
    });
  });
}
