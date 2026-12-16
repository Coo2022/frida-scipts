// SSL_read()：从 socket 中读取密文，解密后返回明文给应用层
// SSL_write()：将应用层明文交给 SSL/TLS 层加密后发送

var SSL_write_addr = Module.findExportByName("libssl.so", "SSL_write");
var SSL_read_addr = Module.findExportByName("libssl.so", "SSL_read");

Interceptor.attach(SSL_write_addr, {
    onEnter: function (args) {
        console.log(
            "SSL_write_addr:",
            Process.getCurrentThreadId() +
                "\n" +
                Thread.backtrace(this.context, Backtracer.FUZZY)
                    .map(DebugSymbol.fromAddress)
                    .join("\n") +
                "\n"
        );
        console.log(hexdump(args[1], { length: args[2].toInt32() }));
    }
});

Interceptor.attach(SSL_read_addr, {
    onEnter: function (args) {
        this.args1 = args[1];
    },
    onLeave: function (retval) {
        var nums = retval.toInt32();
        if (nums > 0) {
            console.log(
                "SSL_read_addr: ",
                Process.getCurrentThreadId() +
                    "\n" +
                    Thread.backtrace(this.context, Backtracer.FUZZY)
                        .map(DebugSymbol.fromAddress)
                        .join("\n") +
                    "\n"
            );
            console.log(hexdump(this.args1, { length: nums }));
        }
    }
});