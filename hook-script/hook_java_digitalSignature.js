Java.perform(function (){  
  
    var ByteString = Java.use("com.android.okhttp.okio.ByteString");  
  
    function toHex(tag,data){  
        console.log(tag + "Hex:",ByteString.of(data).hex());  
        //ByetString.of()用来转成ByteString对象，再调用编码方法  
    }  
    function tobase64(tag,data){  
        console.log(tag + "base64",ByteString.of(data).base64());  
    }  
    function toUtf8(tag,data){  
        console.log(tag + "toUtf8",ByteString.of(data).utf8());  
    }  
  
    var signature = Java.use("java.security.Signature");  
  
    //明文  
    signature.update.overload('byte').implementation = function (data){  
        console.log(" update.overload('byte') is called!")  
        return this.update(data);  
    }  
    signature.update.overload('java.nio.ByteBuffer').implementation = function (data){  
        console.log(" update.overload('java.nio.ByteBuffer') is called!")  
        return this.update(data);  
    }  
    signature.update.overload('[B').implementation = function (data){  
        console.log(" update.overload('[B') is called!");  
        var algorithm = this.getAlgorithm();  
        var tag = algorithm + "update data";  
        toUtf8(tag,data);  
        toHex(tag,data);  
        tobase64(tag,data);  
        console.log("=============================================================");  
        return this.update(data);  
    }  
    signature.update.overload('[B', 'int', 'int').implementation = function (data,start,length){  
        console.log(" update.overload('[B', 'int', 'int') is called!")  
        var algorithm = this.getAlgorithm(); //得到算法名  
        var tag = algorithm + "update data";  
        toUtf8(tag,data);  
        toHex(tag,data);  
        tobase64(tag,data);  
        console.log("=============================================================",start,length);  
        return this.update(data,start,length);  
    }  
  
    //签名结果，用来辅助定位  
    signature.sign.overload().implementation = function (){  
        console.log(" sign.overload() is called!");  
        var result = this.sign()  
        var algorithm = this.getAlgorithm();  
        var tag = algorithm + "sign data";  
        toHex(tag,result);  
        tobase64(tag,result);  
        return this.sign();  
    }  
    signature.sign.overload('[B', 'int', 'int').implementation = function (data,start,length){  
        console.log(" sign.overload('[B', 'int', 'int') is called!");  
        var algorithm = this.getAlgorithm();  
        var tag = algorithm + "sign data";  
        toHex(tag,algorithm);  
        tobase64(tag,algorithm);  
        console.log("============================================================",start,length);  
        return this.sign(data);  
    }  
  
  
    //密钥  
    signature.initSign.overload('java.security.PrivateKey').implementation = function (key){  
        console.log("initSign.overload('java.security.PrivateKey') is called!");  
        var algorithm = this.getAlgorithm();  
        var tag = algorithm + "initSign data";  
        console.log(JSON.stringify(key)); //查看key类型  
        var openSSLRSAPrivateKey = Java.use("com.android.org.conscrypt.OpenSSLRSAPrivateKey");  
        var realkey = Java.cast(key,openSSLRSAPrivateKey).getEncoded();  
        toUtf8(tag,realkey);  
        toHex(tag,realkey);  
        tobase64(tag,realkey);  
        console.log("==================================================");  
        return this.initSign(key);  
    }  
  
    signature.initSign.overload('java.security.PrivateKey', 'java.security.SecureRandom').implementation = function (key,secureRandom){  
        console.log("initSign.overload('java.security.PrivateKey', 'java.security.SecureRandom') is called!");  
        var algorithm = this.getAlgorithm();  
        var tag = algorithm + "initSign data"  
        var openSSLRSAPrivateKey = Java.use("com.android.org.conscrypt.OpenSSLRSAPrivateKey");  
        var realkey = Java.cast(key,openSSLRSAPrivateKey).getEncoded();  
        toUtf8(tag,realkey);  
        toHex(tag,realkey);  
        tobase64(tag,realkey);  
        console.log("==================================================");  
        return this.initSign(key,secureRandom);  
    }  
});