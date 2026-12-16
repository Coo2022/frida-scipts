function hook_dlopen_ext() {

    Interceptor.attach(Module.findExportByName(null, "android_dlopen_ext"),
        {
            onEnter: function (args) {
                var pathptr = args[0];
                if (pathptr != null && pathptr != undefined) {
                    var path = ptr(pathptr).readCString();
                    console.log("load so path:\t" + path);
                }
            }
        });
}

function hook_clone() {
    var clone = Module.findExportByName('libc.so', 'clone');
    Interceptor.attach(clone, {
        onEnter: function (args) {
            // clone args[3] 不为 null 时，才说明 pthread_create 把 “线程控制块指针” 传进来了
            if (args[3] != 0) {
                // 真正的用户线程函数地址
                var addr = args[3].add(96).readPointer()
                // 根据线程函数地址 addr，找它属于哪个模块
                var so_name = Process.findModuleByAddress(addr).name;
                // 获取该 so 在进程里的基址
                var so_base = Module.getBaseAddress(so_name);
                // 获取相对于 so_base 的偏移
                var offset = (addr - so_base);
                console.log("===============>", "\tsoName: ", so_name, "\tthreadFuncAddr: ", addr, "\toffset: ", offset, offset.toString(16));
            }
        },
        onLeave: function (retval) {

        }
    });
}

function hook_pthread_create() {
    Interceptor.attach(Module.findExportByName("libc.so", "pthread_create"), {
        onEnter: function (args) {
            // pthread_create arg[2] 是函数运行地址
            var so_name = Process.getModuleByAddress(args[2]).name;
            var so_base = Process.getModuleByAddress(args[2]).base;
            var offset = args[2].sub(so_base);
            console.log(`${so_name} thread_func addr\t` + args[2] + "\toffset:\t" + offset);
        }
    })
}


// function nopFunc(parg2) {
//     Memory.protect(parg2, 4, 'rwx');  // 修改该地址的权限为可读可写
//     var writer = new Arm64Writer(parg2);
//     writer.putRet();   // 直接跳到 ret 返回地方 ，不反回值
//     writer.flush();   // 写入操作刷新到目标内存，使得写入的指令生效，从缓存中写到内存
//     writer.dispose();  // 释放 Arm64Writer 使用的资源
//     console.log("nop " + parg2 + " success");
// }

// function hook_dlopen() {
//     Interceptor.attach(Module.findExportByName(null, "android_dlopen_ext"), {
//         onEnter: function (args) {
//             // android_dlopen_ext 的第一个参数是so的路径指针
//             var pathptr = args[0];
//             if (pathptr !== undefined && pathptr != null) {
//                 var path = ptr(pathptr).readCString();
//                 // console.log("android_dlopen_ext -> enter", path);
//                 if (path.indexOf("libDexHelper.so") !== -1) {
//                     this.match = true
//                 }
//             }
//         },
//         onLeave: function (retval) {
//             if (this.match) {
//                 console.log("libDexHelper.so 加载成功");
//                 var base = Module.findBaseAddress("libDexHelper.so")
//                 nopFunc(base.add(0x4A4CC));
//                 nopFunc(base.add(0x2E1FC));
//             }
//             // console.log("android_dlopen_ext -> leave")
//         }
//     });
// }

var patched = false;

// returnZero=false：直接 RET
// returnZero=true ：X0=0，然后 RET
function nopFunc(addr, returnZero) {
    var size = returnZero ? 8 : 4;

    Memory.patchCode(addr, size, function (code) {
        var writer = new Arm64Writer(code, { pc: addr });

        if (returnZero) {
            writer.putMovRegReg("x0", "xzr");
        }

        writer.putRet();
        writer.flush();
        writer.dispose();
    });

    console.log("[patch] " + addr +
        (returnZero ? " -> return 0" : " -> ret"));
}

// 核对当前五菱样本的函数原始字节，避免误改其他 ELF。
function matchBytes(addr, expected) {
    for (var i = 0; i < expected.length; i++) {
        if (addr.add(i).readU8() !== expected[i]) {
            return false;
        }
    }
    return true;
}

function findHiddenElf() {
    // Frida 的权限过滤表示最低权限要求，因此也包含 rwx。
    var ranges = Process.enumerateRanges({
        protection: "r-x",
        coalesce: false
    });

    var matches = [];

    ranges.forEach(function (range) {
        try {
            // 这两处函数都应落在候选映射内。
            if (range.size < 0x4a4cc + 16) {
                return;
            }

            var base = range.base;

            if (base.readU32() !== 0x464c457f) {
                return;
            }

            if (!matchBytes(base.add(0x4a4cc), [
                0xfc, 0x6f, 0xba, 0xa9,
                0xfa, 0x67, 0x01, 0xa9,
                0xf8, 0x5f, 0x02, 0xa9,
                0xf6, 0x57, 0x03, 0xa9
            ])) {
                return;
            }

            if (!matchBytes(base.add(0x2e1fc), [
                0xfc, 0x0f, 0x1c, 0xf8,
                0xf6, 0x57, 0x01, 0xa9,
                0xf4, 0x4f, 0x02, 0xa9,
                0xfd, 0x7b, 0x03, 0xa9
            ])) {
                return;
            }

            matches.push(base);
        } catch (e) {
            // 跳过无法读取的映射。
        }
    });

    if (matches.length !== 1) {
        console.log("[未 patch] 匹配到 " + matches.length +
            " 个候选隐藏 ELF，需要进一步确认");
        return null;
    }

    return matches[0];
}

function hook_dlopen() {
    var dlopen = Module.findExportByName(null, "android_dlopen_ext");

    if (dlopen === null) {
        console.log("找不到 android_dlopen_ext");
        return;
    }

    Interceptor.attach(dlopen, {
        onEnter: function (args) {
            this.match = false;

            var pathptr = args[0];
            if (pathptr.isNull()) {
                return;
            }

            var path = pathptr.readCString();
            if (path !== null &&
                path.indexOf("libDexHelper.so") !== -1) {
                this.match = true;
            }
        },

        onLeave: function (retval) {
            if (!this.match || patched || retval.isNull()) {
                return;
            }

            console.log("libDexHelper.so 加载成功");

            // 注意：这里取得隐藏 ELF 基址，不是外层壳基址。
            var base = findHiddenElf();
            if (base === null) {
                return;
            }

            console.log("[hidden ELF] " + base);

            try {
                nopFunc(base.add(0x2e1fc), true);
                nopFunc(base.add(0x4a4cc), false);
                patched = true;
                console.log("[patch 完成]");
            } catch (e) {
                console.log("[patch 失败，可能已有部分写入] " + e);
            }
        }
    });
}


function bypass_ssl_pining() {
    Java.perform(function () {
        /*
        hook list:
        1.SSLcontext
        2.okhttp
        3.webview
        4.XUtils
        5.httpclientandroidlib
        6.JSSE
        7.network\_security\_config (android 7.0+)
        8.Apache Http client (support partly)
        9.OpenSSLSocketImpl
        10.TrustKit
        11.Cronet
        */

        // Attempts to bypass SSL pinning implementations in a number of
        // ways. These include implementing a new TrustManager that will
        // accept any SSL certificate, overriding OkHTTP v3 check()
        // method etc.
        var X509TrustManager = Java.use('javax.net.ssl.X509TrustManager');
        var HostnameVerifier = Java.use('javax.net.ssl.HostnameVerifier');
        var SSLContext = Java.use('javax.net.ssl.SSLContext');
        var quiet_output = false;

        // Helper method to honor the quiet flag.

        function quiet_send(data) {

            if (quiet_output) {

                return;
            }

            send(data)
        }


        // Implement a new TrustManager
        // ref: https://gist.github.com/oleavr/3ca67a173ff7d207c6b8c3b0ca65a9d8
        // Java.registerClass() is only supported on ART for now(201803). 所以android 4.4以下不兼容,4.4要切换成ART使用.
        /*
    06-07 16:15:38.541 27021-27073/mi.sslpinningdemo W/System.err: java.lang.IllegalArgumentException: Required method checkServerTrusted(X509Certificate[], String, String, String) missing
    06-07 16:15:38.542 27021-27073/mi.sslpinningdemo W/System.err:     at android.net.http.X509TrustManagerExtensions.<init>(X509TrustManagerExtensions.java:73)
            at mi.ssl.MiPinningTrustManger.<init>(MiPinningTrustManger.java:61)
    06-07 16:15:38.543 27021-27073/mi.sslpinningdemo W/System.err:     at mi.sslpinningdemo.OkHttpUtil.getSecPinningClient(OkHttpUtil.java:112)
            at mi.sslpinningdemo.OkHttpUtil.get(OkHttpUtil.java:62)
            at mi.sslpinningdemo.MainActivity$1$1.run(MainActivity.java:36)
    */
        var X509Certificate = Java.use("java.security.cert.X509Certificate");
        var TrustManager;
        try {
            TrustManager = Java.registerClass({
                name: 'org.wooyun.TrustManager',
                implements: [X509TrustManager],
                methods: {
                    checkClientTrusted: function (chain, authType) { },
                    checkServerTrusted: function (chain, authType) { },
                    getAcceptedIssuers: function () {
                        // var certs = [X509Certificate.$new()];
                        // return certs;
                        return [];
                    }
                }
            });
        } catch (e) {
            quiet_send("registerClass from X509TrustManager >>>>>>>> " + e.message);
        }

        // Prepare the TrustManagers array to pass to SSLContext.init()
        var TrustManagers = [TrustManager.$new()];

        try {
            // Prepare a Empty SSLFactory
            var TLS_SSLContext = SSLContext.getInstance("TLS");
            TLS_SSLContext.init(null, TrustManagers, null);
            var EmptySSLFactory = TLS_SSLContext.getSocketFactory();
        } catch (e) {
            quiet_send(e.message);
        }

        send('Custom, Empty TrustManager ready');

        // Get a handle on the init() on the SSLContext class
        var SSLContext_init = SSLContext.init.overload(
            '[Ljavax.net.ssl.KeyManager;', '[Ljavax.net.ssl.TrustManager;', 'java.security.SecureRandom');

        // Override the init method, specifying our new TrustManager
        SSLContext_init.implementation = function (keyManager, trustManager, secureRandom) {

            quiet_send('Overriding SSLContext.init() with the custom TrustManager');

            SSLContext_init.call(this, null, TrustManagers, null);
        };

        /*** okhttp3.x unpinning ***/


        // Wrap the logic in a try/catch as not all applications will have
        // okhttp as part of the app.
        try {

            var CertificatePinner = Java.use('okhttp3.CertificatePinner');

            quiet_send('OkHTTP 3.x Found');

            CertificatePinner.check.overload('java.lang.String', 'java.util.List').implementation = function () {

                quiet_send('OkHTTP 3.x check() called. Not throwing an exception.');
            }

            var OkHttpClient$Builder = Java.use("okhttp3.OkHttpClient$Builder");
            quiet_send("OkHttpClient$Builder Found");
            OkHttpClient$Builder.hostnameVerifier.implementation = function () {
                quiet_send("OkHttpClient$Builder hostnameVerifier() called. Not throwing an exception");
                // 返回 Builder
                return this;
            }

            var OkHttpClient = Java.use("okhttp3.OkHttpClient");
            quiet_send("OkHttpClient Found");
            OkHttpClient.hostnameVerifier.implementation = function () {
                quiet_send("OkHttpClient hostnameVerifier() called. Not throwing an exception");
                // 返回 hostnameVerifier
                return myHostnameVerifier.$new();
            }
            // OkHttpClient.hostnameVerifier 需要返回 hostnameVerifier 类型，而 hostnameVerifier 是接口类型，需要注册一个类
            // 注册 hostnameVerifier 类，与 Hook SSL_Context 时构建 TrustManager 思路相同
            var myHostnameVerifier = Java.registerClass({
                name: 'com.xiaojianbang.app',
                implements: [HostnameVerifier],
                methods: {
                    verify: function (String, session) {
                        return true;
                    }
                }
            })

        } catch (err) {

            // If we dont have a ClassNotFoundException exception, raise the
            // problem encountered.
            if (err.message.indexOf('ClassNotFoundException') === 0) {

                throw new Error(err);
            }
        }

        // Appcelerator Titanium PinningTrustManager

        // Wrap the logic in a try/catch as not all applications will have
        // appcelerator as part of the app.
        try {

            var PinningTrustManager = Java.use('appcelerator.https.PinningTrustManager');

            send('Appcelerator Titanium Found');

            PinningTrustManager.checkServerTrusted.implementation = function () {

                quiet_send('Appcelerator checkServerTrusted() called. Not throwing an exception.');
            }

        } catch (err) {

            // If we dont have a ClassNotFoundException exception, raise the
            // problem encountered.
            if (err.message.indexOf('ClassNotFoundException') === 0) {

                throw new Error(err);
            }
        }

        /*** okhttp unpinning ***/


        try {
            var OkHttpClient = Java.use("com.squareup.okhttp.OkHttpClient");
            OkHttpClient.setCertificatePinner.implementation = function (certificatePinner) {
                // do nothing
                quiet_send("OkHttpClient.setCertificatePinner Called!");
                return this;
            };

            // Invalidate the certificate pinnet checks (if "setCertificatePinner" was called before the previous invalidation)
            var CertificatePinner = Java.use("com.squareup.okhttp.CertificatePinner");
            CertificatePinner.check.overload('java.lang.String', '[Ljava.security.cert.Certificate;').implementation = function (p0, p1) {
                // do nothing
                quiet_send("okhttp Called! [Certificate]");
                return;
            };
            CertificatePinner.check.overload('java.lang.String', 'java.util.List').implementation = function (p0, p1) {
                // do nothing
                quiet_send("okhttp Called! [List]");
                return;
            };
        } catch (e) {
            quiet_send("com.squareup.okhttp not found");
        }

        /*** WebView Hooks ***/

        /* frameworks/base/core/java/android/webkit/WebViewClient.java */
        /* public void onReceivedSslError(Webview, SslErrorHandler, SslError) */
        var WebViewClient = Java.use("android.webkit.WebViewClient");

        WebViewClient.onReceivedSslError.implementation = function (webView, sslErrorHandler, sslError) {
            quiet_send("WebViewClient onReceivedSslError invoke");
            //执行proceed方法
            sslErrorHandler.proceed();
            return;
        };

        WebViewClient.onReceivedError.overload('android.webkit.WebView', 'int', 'java.lang.String', 'java.lang.String').implementation = function (a, b, c, d) {
            quiet_send("WebViewClient onReceivedError invoked");
            return;
        };

        WebViewClient.onReceivedError.overload('android.webkit.WebView', 'android.webkit.WebResourceRequest', 'android.webkit.WebResourceError').implementation = function () {
            quiet_send("WebViewClient onReceivedError invoked");
            return;
        };

        /*** JSSE Hooks ***/

        /* libcore/luni/src/main/java/javax/net/ssl/TrustManagerFactory.java */
        /* public final TrustManager[] getTrustManager() */
        /* TrustManagerFactory.getTrustManagers maybe cause X509TrustManagerExtensions error  */
        // var TrustManagerFactory = Java.use("javax.net.ssl.TrustManagerFactory");
        // TrustManagerFactory.getTrustManagers.implementation = function(){
        //     quiet_send("TrustManagerFactory getTrustManagers invoked");
        //     return TrustManagers;
        // }

        var HttpsURLConnection = Java.use("javax.net.ssl.HttpsURLConnection");

        /* libcore/luni/src/main/java/javax/net/ssl/HttpsURLConnection.java */
        /* public void setDefaultHostnameVerifier(HostnameVerifier) */
        HttpsURLConnection.setDefaultHostnameVerifier.implementation = function (hostnameVerifier) {
            quiet_send("HttpsURLConnection.setDefaultHostnameVerifier invoked");
            return null;
        };
        /* libcore/luni/src/main/java/javax/net/ssl/HttpsURLConnection.java */
        /* public void setSSLSocketFactory(SSLSocketFactory) */
        HttpsURLConnection.setSSLSocketFactory.implementation = function (SSLSocketFactory) {
            quiet_send("HttpsURLConnection.setSSLSocketFactory invoked");
            return null;
        };
        /* libcore/luni/src/main/java/javax/net/ssl/HttpsURLConnection.java */
        /* public void setHostnameVerifier(HostnameVerifier) */
        HttpsURLConnection.setHostnameVerifier.implementation = function (hostnameVerifier) {
            quiet_send("HttpsURLConnection.setHostnameVerifier invoked");
            return null;
        };

        // add
        var HttpsURLConnectionImpl = Java.use("com.android.okhttp.internal.huc.HttpsURLConnectionImpl");

        HttpsURLConnectionImpl.setSSLSocketFactory.implementation = function (SSLSocketFactory) {
            quiet_send("HttpsURLConnectionImpl.setSSLSocketFactory invoked");
        };

        HttpsURLConnectionImpl.setHostnameVerifier.implementation = function (hostnameVerifier) {
            quiet_send("HttpsURLConnectionImpl.setHostnameVerifier invoked");
        };
        // add

        /*** Xutils3.x hooks ***/
        //Implement a new HostnameVerifier
        var TrustHostnameVerifier;
        try {
            TrustHostnameVerifier = Java.registerClass({
                name: 'org.wooyun.TrustHostnameVerifier',
                implements: [HostnameVerifier],
                method: {
                    verify: function (hostname, session) {
                        return true;
                    }
                }
            });

        } catch (e) {
            //java.lang.ClassNotFoundException: Didn't find class "org.wooyun.TrustHostnameVerifier"
            quiet_send("registerClass from hostnameVerifier >>>>>>>> " + e.message);
        }

        try {
            var RequestParams = Java.use('org.xutils.http.RequestParams');
            RequestParams.setSslSocketFactory.implementation = function (sslSocketFactory) {
                sslSocketFactory = EmptySSLFactory;
                return null;
            }

            RequestParams.setHostnameVerifier.implementation = function (hostnameVerifier) {
                hostnameVerifier = TrustHostnameVerifier.$new();
                return null;
            }

        } catch (e) {
            quiet_send("Xutils hooks not Found");
        }

        /*** httpclientandroidlib Hooks ***/
        try {
            var AbstractVerifier = Java.use("ch.boye.httpclientandroidlib.conn.ssl.AbstractVerifier");
            AbstractVerifier.verify.overload('java.lang.String', '[Ljava.lang.String', '[Ljava.lang.String', 'boolean').implementation = function () {
                quiet_send("httpclientandroidlib Hooks");
                return null;
            }
        } catch (e) {
            quiet_send("httpclientandroidlib Hooks not found");
        }

        /***
         android 7.0+ network_security_config TrustManagerImpl hook
         apache httpclient partly
         ***/
        var TrustManagerImpl = Java.use("com.android.org.conscrypt.TrustManagerImpl");
        // try {
        //     var Arrays = Java.use("java.util.Arrays");
        //     //apache http client pinning maybe baypass
        //     //https://github.com/google/conscrypt/blob/c88f9f55a523f128f0e4dace76a34724bfa1e88c/platform/src/main/java/org/conscrypt/TrustManagerImpl.java#471
        //     TrustManagerImpl.checkTrusted.implementation = function (chain, authType, session, parameters, authType) {
        //         quiet_send("TrustManagerImpl checkTrusted called");
        //         //Generics currently result in java.lang.Object
        //         return Arrays.asList(chain);
        //     }
        //
        // } catch (e) {
        //     quiet_send("TrustManagerImpl checkTrusted nout found");
        // }

        try {
            // Android 7+ TrustManagerImpl
            TrustManagerImpl.verifyChain.implementation = function (untrustedChain, trustAnchorChain, host, clientAuth, ocspData, tlsSctData) {
                quiet_send("TrustManagerImpl verifyChain called");
                // Skip all the logic and just return the chain again :P
                //https://www.nccgroup.trust/uk/about-us/newsroom-and-events/blogs/2017/november/bypassing-androids-network-security-configuration/
                // https://github.com/google/conscrypt/blob/c88f9f55a523f128f0e4dace76a34724bfa1e88c/platform/src/main/java/org/conscrypt/TrustManagerImpl.java#L650
                return untrustedChain;
            }
        } catch (e) {
            quiet_send("TrustManagerImpl verifyChain nout found below 7.0");
        }
        // OpenSSLSocketImpl
        try {
            var OpenSSLSocketImpl = Java.use('com.android.org.conscrypt.OpenSSLSocketImpl');
            OpenSSLSocketImpl.verifyCertificateChain.implementation = function (certRefs, authMethod) {
                quiet_send('OpenSSLSocketImpl.verifyCertificateChain');
            }

            quiet_send('OpenSSLSocketImpl pinning')
        } catch (err) {
            quiet_send('OpenSSLSocketImpl pinner not found');
        }
        // Trustkit
        try {
            var Activity = Java.use("com.datatheorem.android.trustkit.pinning.OkHostnameVerifier");
            Activity.verify.overload('java.lang.String', 'javax.net.ssl.SSLSession').implementation = function (str) {
                quiet_send('Trustkit.verify1: ' + str);
                return true;
            };
            Activity.verify.overload('java.lang.String', 'java.security.cert.X509Certificate').implementation = function (str) {
                quiet_send('Trustkit.verify2: ' + str);
                return true;
            };

            quiet_send('Trustkit pinning')
        } catch (err) {
            quiet_send('Trustkit pinner not found')
        }

        try {
            //cronet pinner hook
            //weibo don't invoke

            var netBuilder = Java.use("org.chromium.net.CronetEngine$Builder");

            //https://developer.android.com/guide/topics/connectivity/cronet/reference/org/chromium/net/CronetEngine.Builder.html#enablePublicKeyPinningBypassForLocalTrustAnchors(boolean)
            netBuilder.enablePublicKeyPinningBypassForLocalTrustAnchors.implementation = function (arg) {

                //weibo not invoke
                console.log("Enables or disables public key pinning bypass for local trust anchors = " + arg);

                //true to enable the bypass, false to disable.
                var ret = netBuilder.enablePublicKeyPinningBypassForLocalTrustAnchors.call(this, true);
                return ret;
            };

            netBuilder.addPublicKeyPins.implementation = function (hostName, pinsSha256, includeSubdomains, expirationDate) {
                console.log("cronet addPublicKeyPins hostName = " + hostName);

                //var ret = netBuilder.addPublicKeyPins.call(this,hostName, pinsSha256,includeSubdomains, expirationDate);
                //this 是调用 addPublicKeyPins 前的对象吗? Yes,CronetEngine.Builder
                return this;
            };

        } catch (err) {
            console.log('[-] Cronet pinner not found')
        }
    });
}

function hook_java() {
    Java.perform(() => {
        var CheckCodeUtil = Java.use("com.bangcle.comapiprotect.CheckCodeUtil");
        CheckCodeUtil["checkcode"].overload('java.lang.String', 'int', 'java.lang.String').implementation = function (str, i2, str2) {
            console.log(`CheckCodeUtil.checkcode is called: str=${str}, i2=${i2}, str2=${str2}`);
            let result = this["checkcode"](str, i2, str2);
            console.log(`CheckCodeUtil.checkcode result=${result}`);
            return result;
        };
    })
}



function dump_so(so_name) {
    Java.perform(function () {
        var currentApplication = Java.use("android.app.ActivityThread").currentApplication();
        var dir = currentApplication.getApplicationContext().getFilesDir().getPath();
        var libso = Process.getModuleByName(so_name);
        console.log("[name]:", libso.name);
        console.log("[base]:", libso.base);
        console.log("[size]:", ptr(libso.size));
        console.log("[path]:", libso.path);
        var file_path = dir + "/" + libso.name + "_" + libso.base + "_" + ptr(libso.size) + ".so";
        var file_handle = new File(file_path, "wb");
        if (file_handle && file_handle != null) {
            Memory.protect(ptr(libso.base), libso.size, 'rwx');
            var libso_buffer = ptr(libso.base).readByteArray(libso.size);
            file_handle.write(libso_buffer);
            file_handle.flush();
            file_handle.close();
            console.log("[dump]:", file_path);
        }
    });
}




// hook_java();
// bypass_ssl_pining();


setImmediate(hook_dlopen());



