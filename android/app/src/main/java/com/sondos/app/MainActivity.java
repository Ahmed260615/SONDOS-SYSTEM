package com.sondos.app;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.DownloadManager;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothSocket;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.util.Base64;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.URLUtil;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.lang.reflect.Method;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Sondos Android shell: shows the Sondos web system full-screen and adds what a
 * browser can't do: printing straight to Bluetooth (classic SPP) thermal printers,
 * plus camera permission for the scanner, system printing and downloads.
 *
 * The page talks to it through window.SondosNative.call(id, method, argsJson);
 * answers come back through window.__sondosCb(id, ok, dataJson). See lib/native.ts.
 */
public class MainActivity extends Activity {
    private static final String ASSET = "file:///android_asset/";
    /** Offline demo with sample data (assets/demo, made by scripts/demo-snapshot.mjs). */
    private static final String DEMO_HOST = "appassets.androidplatform.net";
    private static final String DEMO = "https://" + DEMO_HOST;
    private JSONObject demoMap;
    private static final UUID SPP = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB");
    private static final int REQ_CAMERA = 1, REQ_BT = 2;

    private WebView web;
    private SharedPreferences prefs;
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private PermissionRequest pendingCamera;
    private Runnable pendingBt;
    private int pendingBtId;
    private String lastUrl;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        prefs = getSharedPreferences("sondos", MODE_PRIVATE);

        web = new WebView(this);
        web.setBackgroundColor(0xFFF6F4EE);
        setContentView(web);
        // Android 15 draws apps edge-to-edge: keep the page clear of the bars and the keyboard.
        web.setOnApplyWindowInsetsListener((v, insets) -> {
            int types = WindowInsets.Type.systemBars() | WindowInsets.Type.ime() | WindowInsets.Type.displayCutout();
            android.graphics.Insets i = insets.getInsets(types);
            v.setPadding(i.left, i.top, i.right, i.bottom);
            return WindowInsets.CONSUMED;
        });

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setUserAgentString(s.getUserAgentString() + " SondosApp/" + BuildConfig.VERSION_NAME);
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, false);

        web.addJavascriptInterface(new Bridge(), "SondosNative");
        web.setWebViewClient(new Client());
        web.setWebChromeClient(new Chrome());
        web.setDownloadListener((url, ua, disposition, mime, length) -> download(url, ua, disposition, mime));

        if (saved != null) web.restoreState(saved);
        else openHome();
    }

    // ---------------------------------------------------------------- navigation

    private String server() {
        String u = prefs.getString("server", "");
        if (u.isEmpty()) u = BuildConfig.SERVER_URL;
        return u.replaceAll("/+$", "");
    }

    private void openHome() {
        String s = server();
        web.loadUrl(s.isEmpty() ? ASSET + "setup.html" : s + "/");
    }

    private boolean isOurs(String url) {
        if (url == null) return false;
        if (url.startsWith(ASSET) || url.startsWith(DEMO + "/")) return true;
        String s = server();
        if (s.isEmpty()) return false;
        Uri a = Uri.parse(url), b = Uri.parse(s);
        return a.getHost() != null && a.getHost().equalsIgnoreCase(b.getHost())
                && a.getPort() == b.getPort() && String.valueOf(a.getScheme()).equalsIgnoreCase(b.getScheme());
    }

    private class Client extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
            String url = req.getUrl().toString();
            if (isOurs(url)) return false;
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, req.getUrl()));
            } catch (ActivityNotFoundException e) {
                Toast.makeText(MainActivity.this, "مفيش تطبيق يفتح الرابط ده", Toast.LENGTH_SHORT).show();
            }
            return true;
        }

        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
            Uri u = req.getUrl();
            if (!DEMO_HOST.equals(u.getHost())) return null;
            return demo(u, req.getMethod());
        }

        @Override
        public void onPageStarted(WebView view, String url, Bitmap favicon) {
            if (!url.startsWith(ASSET)) lastUrl = url;
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            // window.print() does nothing inside a WebView: route it to Android printing.
            view.evaluateJavascript("window.print=function(){window.SondosNative&&SondosNative.call(0,'systemPrint','{}')}", null);
            CookieManager.getInstance().flush();
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest req, WebResourceError err) {
            if (req.isForMainFrame()) view.loadUrl(ASSET + "offline.html");
        }
    }

    private class Chrome extends WebChromeClient {
        @Override
        public void onPermissionRequest(PermissionRequest request) {
            runOnUiThread(() -> {
                if (!isOurs(request.getOrigin().toString() + "/")) { request.deny(); return; }
                if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
                    request.grant(request.getResources());
                } else {
                    pendingCamera = request;
                    requestPermissions(new String[]{Manifest.permission.CAMERA}, REQ_CAMERA);
                }
            });
        }
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] perms, int[] res) {
        boolean ok = res.length > 0 && res[0] == PackageManager.PERMISSION_GRANTED;
        if (code == REQ_CAMERA && pendingCamera != null) {
            if (ok) pendingCamera.grant(pendingCamera.getResources()); else pendingCamera.deny();
            pendingCamera = null;
        } else if (code == REQ_BT && pendingBt != null) {
            Runnable r = pendingBt;
            pendingBt = null;
            if (ok) io.execute(r); else reply(pendingBtId, false, "لازم تسمح للتطبيق يستخدم البلوتوث");
        }
    }

    @SuppressWarnings("deprecation")
    @Override
    public void onBackPressed() {
        if (web.canGoBack()) web.goBack(); else super.onBackPressed();
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        web.saveState(out);
    }

    @Override
    protected void onPause() {
        super.onPause();
        CookieManager.getInstance().flush();
    }

    private void download(String url, String ua, String disposition, String mime) {
        try {
            String name = URLUtil.guessFileName(url, disposition, mime);
            DownloadManager.Request r = new DownloadManager.Request(Uri.parse(url));
            r.addRequestHeader("Cookie", CookieManager.getInstance().getCookie(url));
            r.addRequestHeader("User-Agent", ua);
            r.setMimeType(mime);
            r.setTitle(name);
            r.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            r.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, name);
            ((DownloadManager) getSystemService(Context.DOWNLOAD_SERVICE)).enqueue(r);
            Toast.makeText(this, "بينزل في التنزيلات: " + name, Toast.LENGTH_SHORT).show();
        } catch (Exception e) {
            Toast.makeText(this, "التنزيل منفعش", Toast.LENGTH_SHORT).show();
        }
    }

    // ---------------------------------------------------------------- demo

    private WebResourceResponse demo(Uri u, String method) {
        try {
            if (demoMap == null) {
                try (InputStream in = getAssets().open("demo/map.json")) {
                    ByteArrayOutputStream b = new ByteArrayOutputStream();
                    byte[] buf = new byte[16384];
                    for (int n; (n = in.read(buf)) > 0; ) b.write(buf, 0, n);
                    demoMap = new JSONObject(b.toString("UTF-8"));
                }
            }
            String path = u.getPath() == null ? "/" : u.getPath();
            String q = u.getQuery();
            String file = null;
            if (!"GET".equalsIgnoreCase(method)) {
                file = demoMap.getString("notice"); // the demo never saves anything
            } else {
                JSONObject pages = demoMap.getJSONObject("pages"), assets = demoMap.getJSONObject("assets");
                String key = q == null ? path : path + "?" + q;
                file = pages.optString(key, null);
                if (file == null && !path.endsWith("/")) file = pages.optString(path + "/", null);
                if (file == null && q == null) file = assets.optString(path, null);
                if (file == null) file = assets.optString(key, null);
                if (file == null) file = demoMap.getString("notice");
            }
            String mime = file.endsWith(".html") ? "text/html" : file.endsWith(".css") ? "text/css"
                    : file.endsWith(".svg") ? "image/svg+xml" : file.endsWith(".ttf") ? "font/ttf"
                    : file.endsWith(".woff2") ? "font/woff2" : file.endsWith(".png") ? "image/png" : "application/octet-stream";
            return new WebResourceResponse(mime, "utf-8", getAssets().open("demo/" + file));
        } catch (Exception e) {
            return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", null, null);
        }
    }

    // ---------------------------------------------------------------- bridge

    private void reply(int id, boolean ok, Object data) {
        if (id <= 0) return;
        String json = data instanceof String ? JSONObject.quote((String) data) : String.valueOf(data);
        String js = "window.__sondosCb&&window.__sondosCb(" + id + "," + ok + "," + JSONObject.quote(json) + ")";
        runOnUiThread(() -> web.evaluateJavascript(js, null));
    }

    private class Bridge {
        @JavascriptInterface
        public void call(int id, String method, String argsJson) {
            // Only our own pages may use the bridge. getUrl() must be read on the UI thread.
            runOnUiThread(() -> {
                String at = web.getUrl();
                if (!isOurs(at)) { reply(id, false, "مش مسموح"); return; }
                try {
                    handle(id, method, new JSONObject(argsJson == null || argsJson.isEmpty() ? "{}" : argsJson), at.startsWith(ASSET));
                } catch (Exception e) {
                    reply(id, false, String.valueOf(e.getMessage()));
                }
            });
        }
    }

    private void handle(int id, String method, JSONObject args, boolean fromAsset) throws Exception {
        switch (method) {
            case "version":
                reply(id, true, BuildConfig.VERSION_NAME);
                break;
            case "getServer":
                reply(id, true, server());
                break;
            case "setServer": {
                if (!fromAsset) { reply(id, false, "مش مسموح"); return; }
                String u = args.optString("url").trim().replaceAll("/+$", "");
                if (!u.matches("^https?://[^\\s/]+(:\\d+)?$")) { reply(id, false, "اكتب العنوان كامل، زي https://app.sondos.store"); return; }
                prefs.edit().putString("server", u).apply();
                reply(id, true, u);
                web.clearHistory();
                web.loadUrl(u + "/");
                break;
            }
            case "openDemo":
                web.clearHistory();
                web.loadUrl(DEMO + "/");
                break;
            case "openSetup":
                web.loadUrl(ASSET + "setup.html");
                break;
            case "retry":
                if (lastUrl != null) web.loadUrl(lastUrl); else openHome();
                break;
            case "systemPrint": {
                PrintManager pm = (PrintManager) getSystemService(Context.PRINT_SERVICE);
                String job = "سندس - " + (web.getTitle() == null ? "طباعة" : web.getTitle());
                pm.print(job, web.createPrintDocumentAdapter(job), new PrintAttributes.Builder().build());
                break;
            }
            case "listPrinters":
                withBluetooth(id, () -> {
                    try { reply(id, true, bondedDevices()); }
                    catch (Exception e) { reply(id, false, String.valueOf(e.getMessage())); }
                });
                break;
            case "print": {
                String address = args.getString("address");
                byte[] data = Base64.decode(args.getString("data"), Base64.DEFAULT);
                withBluetooth(id, () -> {
                    try {
                        send(address, data);
                        reply(id, true, "ok");
                    } catch (Exception e) {
                        reply(id, false, "مقدرتش أوصل للطابعة. اتأكد إنها مفتوحة وقريبة. (" + e.getMessage() + ")");
                    }
                });
                break;
            }
            default:
                reply(id, false, "unknown method " + method);
        }
    }

    // ---------------------------------------------------------------- bluetooth

    private void withBluetooth(int id, Runnable r) {
        if (Build.VERSION.SDK_INT >= 31
                && checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) != PackageManager.PERMISSION_GRANTED) {
            pendingBt = r;
            pendingBtId = id;
            requestPermissions(new String[]{Manifest.permission.BLUETOOTH_CONNECT}, REQ_BT);
        } else {
            io.execute(r);
        }
    }

    private BluetoothAdapter adapter() {
        BluetoothManager m = (BluetoothManager) getSystemService(Context.BLUETOOTH_SERVICE);
        BluetoothAdapter a = m == null ? null : m.getAdapter();
        if (a == null) throw new IllegalStateException("الموبايل ده مفيهوش بلوتوث");
        if (!a.isEnabled()) throw new IllegalStateException("افتح البلوتوث الأول");
        return a;
    }

    @SuppressLint("MissingPermission")
    private JSONArray bondedDevices() throws Exception {
        {
            JSONArray out = new JSONArray();
            for (BluetoothDevice d : adapter().getBondedDevices()) {
                JSONObject o = new JSONObject();
                o.put("address", d.getAddress());
                o.put("name", d.getName() == null ? d.getAddress() : d.getName());
                out.put(o);
            }
            return out;
        }
    }

    @SuppressLint("MissingPermission")
    private void send(String address, byte[] data) throws Exception {
        BluetoothAdapter a = adapter();
        a.cancelDiscovery();
        BluetoothDevice d = a.getRemoteDevice(address);
        BluetoothSocket sock = null;
        try {
            sock = d.createRfcommSocketToServiceRecord(SPP);
            sock.connect();
        } catch (Exception first) {
            // Many cheap printers only answer on channel 1 without an SDP record.
            try { if (sock != null) sock.close(); } catch (Exception ignored) {}
            Method m = d.getClass().getMethod("createRfcommSocket", int.class);
            sock = (BluetoothSocket) m.invoke(d, 1);
            sock.connect();
        }
        try {
            OutputStream os = sock.getOutputStream();
            // Small chunks with a pause, so printers with tiny buffers don't drop data.
            for (int i = 0; i < data.length; i += 512) {
                os.write(data, i, Math.min(512, data.length - i));
                os.flush();
                Thread.sleep(12);
            }
            // Let the printer drain its buffer before the link closes.
            Thread.sleep(Math.min(4000, 400 + data.length / 40));
        } finally {
            sock.close();
        }
    }

    @Override
    protected void onDestroy() {
        io.shutdownNow();
        super.onDestroy();
    }
}
