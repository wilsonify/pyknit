# Preserve the JavaScript bridges exposed to the bundled WebView app.
-keepclassmembers class org.pyknit.android.MainActivity$DiagnosticsBridge {
    @android.webkit.JavascriptInterface <methods>;
}
-keepclassmembers class org.pyknit.android.MainActivity$ExportBridge {
    @android.webkit.JavascriptInterface <methods>;
}
