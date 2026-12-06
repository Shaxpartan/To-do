package net.overspill.todo;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.Rect;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.*;
import android.widget.*;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import org.json.JSONObject;
import java.io.OutputStream;
import java.util.UUID;

/** App-owned viewport for Todo's real website. Ad and billing views stay native. */
public final class TodoLauncherActivity extends Activity {
    static final String HOST = "todo.overspill.net";
    static final String ORIGIN = "https://" + HOST;
    static final String HOME = ORIGIN + "/";
    private static final int FILE_PICK = 41, SAVE_FILE = 42, MAX_FILE = 2 * 1024 * 1024;
    private static final String SAVE_CHANNEL = "TodoNativeSave";
    private static final String WORKSPACE_STATE = "(()=>{const a=document.getElementById('app'),e=document.activeElement,l=document.getElementById('login');"
        + "if(location.pathname!=='/'||!a||a.getClientRects().length===0||(l&&l.getClientRects().length>0))return 0;"
        + "return document.querySelector('dialog[open]')||(e&&e.matches('input,textarea,select,[contenteditable=true]'))?1:2;})()";

    private final Handler ui = new Handler(Looper.getMainLooper());
    private LinearLayout root, bar;
    private Button options;
    private FrameLayout bannerSlot;
    private WebView web;
    private TodoAds ads;
    private TodoBilling billing;
    private AlertDialog settings;
    private ValueCallback<Uri[]> fileCallback;
    private byte[] exportBytes;
    private String saveNonce;
    private boolean foreground, windowFocused, imeOpen, workspace, adSurfaceReady, loaded, destroyed, exportSupported;
    private long pageEpoch;
    private final Runnable poll = new Runnable() {
        @Override public void run() {
            if (!foreground || destroyed) return;
            inspectWorkspace();
            ui.postDelayed(this, 300);
        }
    };

    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);
        buildUi();
        initWeb();
        if (Build.VERSION.SDK_INT >= 33) BackApi33.register(this);
        billing = new TodoBilling(this, new TodoBilling.Listener() {
            @Override public void changed() { refreshVisibility(); }
            @Override public void status(String message) { toast(message); }
        });
        ads = new TodoAds(this, bannerSlot, () -> {});
        root.addOnLayoutChangeListener((v,l,t,r,b,ol,ot,or,ob) -> { if (r-l != or-ol) refreshVisibility(); });
        Uri incoming = inviteIntent(getIntent());
        if (incoming != null) web.loadUrl(incoming.toString());
        else if (saved == null || web.restoreState(saved) == null) web.loadUrl(HOME);
    }

    private void buildUi() {
        root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        boolean dark = (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK)
                == Configuration.UI_MODE_NIGHT_YES;
        int background = dark ? Color.rgb(32,32,32) : Color.rgb(255,255,255);
        int chrome = dark ? Color.rgb(39,39,39) : Color.rgb(250,249,247);
        int text = dark ? Color.rgb(240,239,239) : Color.rgb(38,38,38);
        setTheme(dark ? android.R.style.Theme_Material_NoActionBar : android.R.style.Theme_Material_Light_NoActionBar);
        root.setBackgroundColor(background);
        root.setOnApplyWindowInsetsListener((view, insets) -> {
            if (Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets edges = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                android.graphics.Insets keyboard = insets.getInsets(WindowInsets.Type.ime());
                imeOpen = insets.isVisible(WindowInsets.Type.ime());
                root.setPadding(edges.left, edges.top, edges.right, Math.max(edges.bottom, keyboard.bottom));
                refreshVisibility();
                return WindowInsets.CONSUMED;
            }
            return insets;
        });
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            WindowInsetsControllerCompat.setLightIcons(getWindow(), !dark);
        } else {
            getWindow().setStatusBarColor(chrome);
            getWindow().setNavigationBarColor(chrome);
            if (!dark) getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR
                    | (Build.VERSION.SDK_INT >= 26 ? View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR : 0));
            root.getViewTreeObserver().addOnGlobalLayoutListener(() -> {
                Rect visible = new Rect();
                getWindow().getDecorView().getWindowVisibleDisplayFrame(visible);
                boolean keyboard = getWindow().getDecorView().getRootView().getHeight() - visible.bottom > dp(150);
                if (imeOpen != keyboard) { imeOpen = keyboard; refreshVisibility(); }
            });
        }

        bar = new LinearLayout(this);
        bar.setGravity(Gravity.END | Gravity.CENTER_VERTICAL);
        bar.setPadding(dp(12), 0, dp(10), 0);
        bar.setBackgroundColor(chrome);
        bar.setVisibility(View.GONE);
        options = new Button(this, null, android.R.attr.borderlessButtonStyle);
        options.setAllCaps(false);
        options.setTextColor(text);
        options.setText("App settings");
        options.setMinHeight(dp(44));
        options.setOnClickListener(v -> showSettings());
        bar.addView(options, new LinearLayout.LayoutParams(-2, dp(44)));
        root.addView(bar, new LinearLayout.LayoutParams(-1, -2));

        web = new WebView(this);
        web.setBackgroundColor(background);
        root.addView(web, new LinearLayout.LayoutParams(-1, 0, 1));

        bannerSlot = new FrameLayout(this);
        bannerSlot.setPadding(dp(12), dp(8), dp(12), dp(4));
        bannerSlot.setBackgroundColor(chrome);
        bannerSlot.setVisibility(View.GONE);
        root.addView(bannerSlot, new LinearLayout.LayoutParams(-1, -2));
        setContentView(root);
    }

    private void initWeb() {
        WebSettings config = web.getSettings();
        config.setJavaScriptEnabled(true);
        config.setDomStorageEnabled(true);
        config.setAllowFileAccess(false);
        config.setAllowContentAccess(false);
        config.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        config.setJavaScriptCanOpenWindowsAutomatically(false);
        config.setSupportMultipleWindows(false);
        if (Build.VERSION.SDK_INT >= 26) config.setSafeBrowsingEnabled(true);
        CookieManager.getInstance().setAcceptCookie(true);
        // Required by Turnstile's HTTPS challenge iframe; top-level documents stay pinned to Todo.
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, true);
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest nav) {
                if (!nav.isForMainFrame()) return false;
                Uri url = nav.getUrl();
                if (sameOrigin(url)) return false;
                if (nav.hasGesture()) openExternal(url);
                return true;
            }
            @Override public void onPageStarted(WebView view, String url, android.graphics.Bitmap icon) {
                pageEpoch++;
                loaded = false; workspace = false; adSurfaceReady = false; saveNonce = null;
                refreshVisibility();
            }
            @Override public void onPageFinished(WebView view, String url) {
                if (!sameOrigin(Uri.parse(url))) return;
                CookieManager.getInstance().flush();
                loaded = true;
                inspectWorkspace();
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (!sameOrigin(Uri.parse(safeUrl())) || params.getMode() != FileChooserParams.MODE_OPEN)
                    return false;
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = callback;
                Intent picker = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                String[] types = params.getAcceptTypes();
                picker.setType("*/*");
                if (types != null && types.length > 0) {
                    java.util.ArrayList<String> valid = new java.util.ArrayList<>();
                    for (String item : types) for (String type : item.split(",")) {
                        type = type.trim();
                        if (type.startsWith("image/")) valid.add(type);
                        else if (".json".equals(type) || "application/json".equals(type)) valid.add("application/json");
                    }
                    if (!valid.isEmpty()) picker.putExtra(Intent.EXTRA_MIME_TYPES, valid.toArray(new String[0]));
                }
                refreshVisibility();
                try { startActivityForResult(picker, FILE_PICK); }
                catch (ActivityNotFoundException e) { fileCallback = null; callback.onReceiveValue(null); refreshVisibility(); toast("No file picker available."); }
                return true;
            }
        });
        exportSupported = WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER);
        if (exportSupported) WebViewCompat.addWebMessageListener(web, SAVE_CHANNEL,
                java.util.Collections.singleton(ORIGIN),
                (view, message, origin, mainFrame, reply) -> {
                    if (!mainFrame || !sameOrigin(origin) || !sameOrigin(Uri.parse(safeUrl())) || saveNonce == null) return;
                    String raw = message.getData();
                    if (raw == null || raw.length() > (4 * MAX_FILE / 3 + 128)) return;
                    int split = raw.indexOf(':');
                    if (split < 0 || !saveNonce.equals(raw.substring(0, split))) return;
                    saveNonce = null;
                    try {
                        byte[] contents = android.util.Base64.decode(raw.substring(split+1), android.util.Base64.NO_WRAP);
                        if (contents.length == 0 || contents.length > MAX_FILE) throw new IllegalArgumentException();
                        exportBytes = contents;
                        Intent save = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                                .addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
                                .setType(exportMime).putExtra(Intent.EXTRA_TITLE, exportName);
                        startActivityForResult(save, SAVE_FILE);
                    } catch (RuntimeException failure) { exportBytes = null; toast("Couldn’t save this file."); }
                    refreshVisibility();
                });
        web.setDownloadListener((url, agent, disposition, type, length) -> beginDownload(url,type,length));
    }

    private String safeUrl() { return web.getUrl() == null ? "" : web.getUrl(); }
    static boolean sameOrigin(Uri u) {
        return "https".equals(u.getScheme()) && (HOST.equals(u.getEncodedAuthority())
                || (HOST + ":443").equals(u.getEncodedAuthority()));
    }
    private static Uri inviteIntent(Intent intent) {
        if (intent == null || !Intent.ACTION_VIEW.equals(intent.getAction())) return null;
        Uri u = intent.getData();
        if (u == null || !sameOrigin(u)) return null;
        String route = u.getEncodedPath();
        return "/".equals(route) || "/invite".equals(route) || "/invite/".equals(route) ? u : null;
    }
    private void openExternal(Uri uri) {
        String scheme = uri.getScheme();
        if (!"https".equalsIgnoreCase(scheme) && !"mailto".equalsIgnoreCase(scheme)) return;
        try { startActivity(new Intent(Intent.ACTION_VIEW, uri).addCategory(Intent.CATEGORY_BROWSABLE)); }
        catch (ActivityNotFoundException ignored) { toast("No app can open this link."); }
    }

    private String exportName, exportMime;
    private void beginDownload(String url, String declaredType, long size) {
        if (!exportSupported || !sameOrigin(Uri.parse(safeUrl())) || exportBytes != null || saveNonce != null
                || !url.startsWith("blob:" + ORIGIN + "/") || size > MAX_FILE) {
            toast("This download isn’t supported here."); return;
        }
        String mime = declaredType == null ? "" : declaredType.split(";", 2)[0];
        if ("application/json".equals(mime)) { exportName = "todo-backup.json"; exportMime = mime; }
        else if ("text/plain".equals(mime)) { exportName = "todo-recovery-code.txt"; exportMime = mime; }
        else { toast("This download isn’t supported here."); return; }
        String nonce = UUID.randomUUID().toString();
        saveNonce = nonce;
        // The listener only provides data for this outstanding same-origin blob save request.
        web.evaluateJavascript("(()=>{const url="+JSONObject.quote(url)+",nonce="+JSONObject.quote(nonce)+";"
                +"fetch(url).then(r=>r.blob()).then(b=>{if(!b.size||b.size>"+MAX_FILE+")throw 1;"
                +"const f=new FileReader();f.onload=()=>"+SAVE_CHANNEL+".postMessage(nonce+':'+f.result.split(',')[1]);f.readAsDataURL(b);}).catch(()=>{});})()", null);
        ui.postDelayed(() -> { if (nonce.equals(saveNonce)) { saveNonce = null; toast("Couldn’t read the download."); } }, 7000);
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request == FILE_PICK && fileCallback != null) {
            ValueCallback<Uri[]> callback = fileCallback;
            fileCallback = null;
            Uri picked = result == RESULT_OK && data != null ? data.getData() : null;
            callback.onReceiveValue(picked != null && "content".equals(picked.getScheme()) ? new Uri[]{picked} : null);
        } else if (request == SAVE_FILE) {
            byte[] bytes = exportBytes;
            exportBytes = null;
            if (result == RESULT_OK && data != null && data.getData() != null && bytes != null) {
                try (OutputStream out = getContentResolver().openOutputStream(data.getData(), "wt")) {
                    if (out == null) throw new java.io.IOException();
                    out.write(bytes);
                    toast("File saved.");
                } catch (Exception failure) { toast("Couldn’t save this file."); }
            }
        }
        refreshVisibility();
    }

    private void inspectWorkspace() {
        if (!loaded || !sameOrigin(Uri.parse(safeUrl()))) return;
        long epoch = pageEpoch;
        web.evaluateJavascript(WORKSPACE_STATE, state -> {
            if (destroyed || epoch != pageEpoch) return;
            adSurfaceReady = "2".equals(state);
            workspace = adSurfaceReady || "1".equals(state);
            refreshVisibility();
        });
    }
    private void refreshVisibility() {
        if (destroyed || ads == null || billing == null) return;
        boolean interactive = foreground && windowFocused && loaded && workspace && !imeOpen
                && fileCallback == null && exportBytes == null;
        bar.setVisibility(loaded && workspace ? View.VISIBLE : View.GONE);
        options.setEnabled(interactive && adSurfaceReady && settings == null);
        ads.setVisibility(interactive && adSurfaceReady && settings == null, billing.resolved && !billing.adFree);
    }

    private void showSettings() {
        if (settings != null) return;
        String description = billing.adFree ? "Ads are removed on this device." : billing.availability();
        var dialog = new AlertDialog.Builder(this).setTitle("Todo app settings");
        java.util.ArrayList<String> names = new java.util.ArrayList<>();
        java.util.ArrayList<Runnable> actions = new java.util.ArrayList<>();
        if (!billing.adFree) {
            names.add(billing.price().isEmpty() ? "Remove ads" : "Remove ads for " + billing.price());
            actions.add(() -> billing.buy());
        }
        names.add("Restore purchases"); actions.add(() -> billing.refresh(true));
        if (ads.hasPrivacyOptions()) { names.add("Ad privacy choices"); actions.add(() -> ads.showPrivacyOptions()); }
        names.add("Privacy policy"); actions.add(() -> web.loadUrl(ORIGIN + "/privacy-policy"));
        final TextView heading = new TextView(this);
        heading.setText(description);
        heading.setPadding(dp(23), dp(16), dp(23), dp(8));
        dialog.setView(heading);
        dialog.setItems(names.toArray(new String[0]), (d,index) -> ui.post(() -> actions.get(index).run()));
        dialog.setNegativeButton("Close", null);
        settings = dialog.create();
        settings.setOnDismissListener(d -> { settings = null; refreshVisibility(); });
        refreshVisibility();
        settings.show();
    }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent); setIntent(intent);
        Uri url = inviteIntent(intent);
        if (url != null) web.loadUrl(url.toString());
    }
    @Override protected void onSaveInstanceState(Bundle bundle) { web.saveState(bundle); super.onSaveInstanceState(bundle); }
    @Override protected void onResume() {
        super.onResume(); foreground = true; web.onResume(); billing.refresh(false);
        ui.removeCallbacks(poll); ui.post(poll); refreshVisibility();
    }
    @Override protected void onPause() {
        foreground = false; ui.removeCallbacks(poll); refreshVisibility();
        web.onPause(); CookieManager.getInstance().flush(); super.onPause();
    }
    @Override public void onWindowFocusChanged(boolean focus) { super.onWindowFocusChanged(focus); windowFocused = focus; refreshVisibility(); }
    @Override public void onBackPressed() { navigateBack(); }
    private void navigateBack() { if (web != null && web.canGoBack()) web.goBack(); else finishAfterTransition(); }

    private static final class BackApi33 {
        static void register(TodoLauncherActivity activity) {
            activity.getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT, activity::navigateBack);
        }
    }
    @Override protected void onDestroy() {
        destroyed = true; ui.removeCallbacksAndMessages(null);
        if (fileCallback != null) fileCallback.onReceiveValue(null);
        exportBytes = null; saveNonce = null;
        if (billing != null) billing.close();
        if (ads != null) ads.close();
        if (web != null) { root.removeView(web); web.destroy(); }
        super.onDestroy();
    }
    private int dp(float x) { return Math.round(x * getResources().getDisplayMetrics().density); }
    private void toast(String text) { Toast.makeText(this, text, Toast.LENGTH_LONG).show(); }

    private static final class WindowInsetsControllerCompat {
        static void setLightIcons(android.view.Window window, boolean light) {
            android.view.WindowInsetsController controller = window.getInsetsController();
            if (controller == null) return;
            int appearance = android.view.WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                    | android.view.WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
            controller.setSystemBarsAppearance(light ? appearance : 0, appearance);
        }
    }
}
