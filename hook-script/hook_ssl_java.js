// Hook Java 层 SSL_write() 和 SSL_read()，对 okhttp3、HttpURLConnection 等场景有效。
Java.perform(function () {
    var ByteString = Java.use("com.android.okhttp.okio.ByteString");

    function toBase64(log, data) {
        console.log(log + "Base64: \n" + ByteString.of(data).base64());
    }

    function toHex(log, data) {
        console.log(log + "Hex: \n" + ByteString.of(data).hex());
    }

    function toUtf8(log, data) {
        console.log(log + "Utf8: \n" + ByteString.of(data).utf8());
    }

    var NativeCrypto = Java.use("com.android.org.conscrypt.NativeCrypto");

    NativeCrypto.SSL_write.implementation = function (
        ssl,
        nativeCrypto,
        fd,
        handshakeCallbacks,
        buf,
        offset,
        len,
        timeoutMillis
    ) {
        console.log(offset, len);
        toUtf8("SSL_write buf", buf);
        console.log("==============================================================================");
        return this.SSL_write(ssl, nativeCrypto, fd, handshakeCallbacks, buf, offset, len, timeoutMillis);
    };

    NativeCrypto.SSL_read.implementation = function (
        ssl,
        nativeCrypto,
        fd,
        handshakeCallbacks,
        buf,
        offset,
        len,
        timeoutMillis
    ) {
        console.log(offset, len);
        toUtf8("SSL_read buf", buf);
        console.log("==============================================================================");
        return this.SSL_read(ssl, nativeCrypto, fd, handshakeCallbacks, buf, offset, len, timeoutMillis);
    };
});