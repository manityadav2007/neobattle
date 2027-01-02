package live.neobattle.twa;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;
import androidx.activity.OnBackPressedCallback;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;

public class MainActivity extends BridgeActivity {

    private static final int MAX_PAGE_LOAD_RETRIES = 2;
    private static final long RETRY_INTERVAL_MS = 2000;
    private static final long LOAD_TIMEOUT_MS = 18000; // 18-20s timeout window for mobile cellular networks

    private int pageLoadRetryCount = 0;
    private boolean isInitialPageLoaded = false;
    private boolean webViewConfigured = false;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private Runnable loadTimeoutRunnable = null;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // Disable WebView remote debugging for release builds
        boolean isDebuggable = (getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0;
        WebView.setWebContentsDebuggingEnabled(isDebuggable);

        // Apply dark WebView background & hide native scrollbars as early as possible (prevents white flash)
        if (getBridge() != null && getBridge().getWebView() != null) {
            configureWebViewAppearance(getBridge().getWebView());
        }

        // Default notification channel for high-priority push notifications
        createNotificationChannel();

        // Native safety timeout: relaxed to 20s to ensure splash is not prematurely dismissed on cellular cold start
        mainHandler.postDelayed(() -> {
            if (getBridge() != null) {
                getBridge().eval("window.Capacitor?.Plugins?.SplashScreen?.hide({ fadeOutDuration: 250 });", null);
            }
        }, 20000);

        // Hardware back button: navigate history in WebView, exit only from root/home page
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (getBridge() != null && getBridge().getWebView() != null) {
                    WebView webView = getBridge().getWebView();
                    String currentUrl = webView.getUrl();
                    boolean isHome = currentUrl == null ||
                            currentUrl.equals("https://neobattle.live/arena") ||
                            currentUrl.equals("https://neobattle.live/arena/") ||
                            currentUrl.equals("https://neobattle.live") ||
                            currentUrl.equals("https://neobattle.live/") ||
                            currentUrl.startsWith("capacitor://localhost");

                    if (webView.canGoBack() && !isHome) {
                        webView.goBack();
                        return;
                    }
                }
                setEnabled(false);
                getOnBackPressedDispatcher().onBackPressed();
                setEnabled(true);
            }
        });
    }

    @Override
    public void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
    }

    @Override
    public void onStart() {
        super.onStart();

        // 1. Black status bar and navigation bar with light/white icons
        Window window = getWindow();
        window.setStatusBarColor(Color.BLACK);
        window.setNavigationBarColor(Color.BLACK);
        WindowInsetsControllerCompat insetsController =
                WindowCompat.getInsetsController(window, window.getDecorView());
        if (insetsController != null) {
            insetsController.setAppearanceLightStatusBars(false); // light icons on black status bar
            insetsController.setAppearanceLightNavigationBars(false); // light icons on black navigation bar
        }

        if (getBridge() != null && getBridge().getWebView() != null) {
            WebView webView = getBridge().getWebView();

            // 2. Dark background (#050507) on WebView to prevent white flash & hide native scrollbars/overscroll
            configureWebViewAppearance(webView);

            // Guard one-time WebView setup so returning from external apps doesn't re-replace WebViewClient
            if (!webViewConfigured) {
                webViewConfigured = true;

                // 3. Configure WebSettings: disable text zoom & pinch zoom, keep inputs selectable
                WebSettings settings = webView.getSettings();
                settings.setTextZoom(100);
                settings.setSupportZoom(false);
                settings.setBuiltInZoomControls(false);
                settings.setDisplayZoomControls(false);

                // 4. Edge-to-edge system bars insets handling for Android 13, 14, 15+
                ViewCompat.setOnApplyWindowInsetsListener(webView, (v, windowInsets) -> {
                    Insets insets = windowInsets.getInsets(
                            WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
                    );
                    ViewGroup.MarginLayoutParams mlp = (ViewGroup.MarginLayoutParams) v.getLayoutParams();
                    mlp.topMargin = insets.top;
                    mlp.bottomMargin = insets.bottom;
                    mlp.leftMargin = insets.left;
                    mlp.rightMargin = insets.right;
                    v.setLayoutParams(mlp);
                    return windowInsets;
                });

                // 5. Custom BridgeWebViewClient to intercept external links, manage timeout, offline & HTTP 5xx errors
                webView.setWebViewClient(new BridgeWebViewClient(getBridge()) {
                    @Override
                    public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                        Uri uri = request.getUrl();
                        if (uri != null) {
                            String scheme = uri.getScheme();
                            String host = uri.getHost();

                            // Keep capacitor local assets and neobattle.live internal
                            if ("capacitor".equalsIgnoreCase(scheme)) {
                                return false;
                            }
                            if (host != null && (host.equals("neobattle.live") || host.endsWith(".neobattle.live"))) {
                                return false;
                            }

                            // Handle intent:// links safely with browser_fallback_url support
                            if ("intent".equalsIgnoreCase(scheme)) {
                                try {
                                    Intent intent = Intent.parseUri(uri.toString(), Intent.URI_INTENT_SCHEME);
                                    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                                    if (intent.resolveActivity(getPackageManager()) != null) {
                                        startActivity(intent);
                                        return true;
                                    }
                                    String fallbackUrl = intent.getStringExtra("browser_fallback_url");
                                    if (fallbackUrl != null && !fallbackUrl.isEmpty()) {
                                        Intent fallbackIntent = new Intent(Intent.ACTION_VIEW, Uri.parse(fallbackUrl));
                                        fallbackIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                                        startActivity(fallbackIntent);
                                        return true;
                                    }
                                    Toast.makeText(MainActivity.this, "No compatible app found to open this link.", Toast.LENGTH_SHORT).show();
                                    return true;
                                } catch (Exception e) {
                                    Toast.makeText(MainActivity.this, "No compatible app found to open this link.", Toast.LENGTH_SHORT).show();
                                    return true;
                                }
                            }

                            // External link: open in system browser/app, never inside the WebView
                            try {
                                Intent intent = new Intent(Intent.ACTION_VIEW, uri);
                                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                                startActivity(intent);
                                return true;
                            } catch (ActivityNotFoundException e) {
                                Toast.makeText(MainActivity.this, "No app found to open this link.", Toast.LENGTH_SHORT).show();
                                return true;
                            } catch (Exception e) {
                                Toast.makeText(MainActivity.this, "Unable to open this link.", Toast.LENGTH_SHORT).show();
                                return true;
                            }
                        }
                        return super.shouldOverrideUrlLoading(view, request);
                    }

                    @Override
                    public void onPageStarted(WebView view, String url, Bitmap favicon) {
                        super.onPageStarted(view, url, favicon);
                        if (url != null && url.contains("neobattle.live") && !isInitialPageLoaded) {
                            if (loadTimeoutRunnable != null) {
                                mainHandler.removeCallbacks(loadTimeoutRunnable);
                            }
                            loadTimeoutRunnable = () -> {
                                if (!isInitialPageLoaded && view != null) {
                                    handleInitialLoadFailure(view);
                                }
                            };
                            mainHandler.postDelayed(loadTimeoutRunnable, LOAD_TIMEOUT_MS);
                        }
                    }

                    @Override
                    public void onPageFinished(WebView view, String url) {
                        super.onPageFinished(view, url);
                        if (url != null && url.contains("neobattle.live")) {
                            isInitialPageLoaded = true;
                            pageLoadRetryCount = 0;
                            if (loadTimeoutRunnable != null) {
                                mainHandler.removeCallbacks(loadTimeoutRunnable);
                                loadTimeoutRunnable = null;
                            }
                        }
                    }

                    @Override
                    public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                        super.onReceivedError(view, request, error);
                        if (request != null && request.isForMainFrame()) {
                            Uri failingUri = request.getUrl();
                            int errorCode = error != null ? error.getErrorCode() : 0;
                            boolean isNetworkError =
                                    errorCode == WebViewClient.ERROR_HOST_LOOKUP ||
                                    errorCode == WebViewClient.ERROR_CONNECT ||
                                    errorCode == WebViewClient.ERROR_TIMEOUT;

                            if (failingUri != null && failingUri.getHost() != null && failingUri.getHost().contains("neobattle.live")) {
                                if (loadTimeoutRunnable != null) {
                                    mainHandler.removeCallbacks(loadTimeoutRunnable);
                                    loadTimeoutRunnable = null;
                                }
                                if (!isInitialPageLoaded) {
                                    handleInitialLoadFailure(view);
                                } else if (isNetworkError && view != null) {
                                    view.loadUrl("capacitor://localhost/offline.html");
                                }
                            }
                        }
                    }

                    @Override
                    public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse errorResponse) {
                        super.onReceivedHttpError(view, request, errorResponse);
                        if (request != null && request.isForMainFrame() && errorResponse != null) {
                            Uri failingUri = request.getUrl();
                            int statusCode = errorResponse.getStatusCode();
                            if (statusCode >= 500
                                    && failingUri != null
                                    && failingUri.getHost() != null
                                    && failingUri.getHost().contains("neobattle.live")
                                    && view != null) {
                                if (loadTimeoutRunnable != null) {
                                    mainHandler.removeCallbacks(loadTimeoutRunnable);
                                    loadTimeoutRunnable = null;
                                }
                                view.loadUrl("capacitor://localhost/offline.html");
                            }
                        }
                    }
                });
            }
        }
    }

    private void configureWebViewAppearance(WebView webView) {
        webView.setVerticalScrollBarEnabled(false);
        webView.setHorizontalScrollBarEnabled(false);
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        webView.setBackgroundColor(Color.parseColor("#050507"));
    }

    private void handleInitialLoadFailure(WebView view) {
        if (isInitialPageLoaded) {
            return;
        }

        if (pageLoadRetryCount < MAX_PAGE_LOAD_RETRIES) {
            pageLoadRetryCount++;
            // Background retry after 2000ms
            mainHandler.postDelayed(() -> {
                if (view != null && !isInitialPageLoaded) {
                    view.loadUrl("https://neobattle.live/arena");
                }
            }, RETRY_INTERVAL_MS);
        } else {
            // All retries exhausted, render offline screen
            pageLoadRetryCount = 0;
            if (view != null) {
                view.loadUrl("capacitor://localhost/offline.html");
            }
        }
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationManager notificationManager = getSystemService(NotificationManager.class);
            if (notificationManager == null) return;

            // Ensure high-importance notification channels ("default", "match_alerts", "neobattle_default_channel")
            String[] channelIds = new String[] {
                "default",
                "match_alerts",
                "neobattle_default_channel"
            };

            for (String channelId : channelIds) {
                String name;
                if ("default".equals(channelId)) {
                    name = "Match Alerts & Announcements";
                } else if ("match_alerts".equals(channelId)) {
                    name = "Match Alerts";
                } else {
                    name = "NeoBattle Alerts";
                }

                String description = "Tournament starts, match room updates, and wallet alerts";
                int importance = NotificationManager.IMPORTANCE_HIGH;
                NotificationChannel channel = new NotificationChannel(channelId, name, importance);
                channel.setDescription(description);
                channel.enableLights(true);
                channel.setLightColor(Color.parseColor("#F97316"));
                channel.enableVibration(true);
                channel.setShowBadge(true);
                channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);

                notificationManager.createNotificationChannel(channel);
            }
        }
    }
}
