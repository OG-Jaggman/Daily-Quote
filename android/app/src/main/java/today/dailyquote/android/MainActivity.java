package today.dailyquote.android;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.DownloadManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.Settings;
import android.view.Menu;
import android.view.MenuItem;
import android.view.View;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.graphics.Color;
import android.widget.FrameLayout;
import android.widget.ProgressBar;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;

public class MainActivity extends Activity {
    private static final String HOME_URL = "https://daily-quote.today";
    private static final String VERSION_URL = "https://daily-quote.today/app-version.json";
    private WebView webView;
    private ProgressBar progressBar;
    private DownloadManager downloadManager;
    private long updateDownloadId = -1;
    private boolean updateRequired = false;
    private boolean receiverRegistered = false;

    private final BroadcastReceiver downloadReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            long id = intent.getLongExtra(DownloadManager.EXTRA_DOWNLOAD_ID, -1);
            if (id == updateDownloadId) installDownloadedUpdate();
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        downloadManager = (DownloadManager) getSystemService(DOWNLOAD_SERVICE);

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.rgb(248, 248, 248));
        root.setFitsSystemWindows(true);

        webView = new WebView(this);
        webView.setBackgroundColor(Color.rgb(248, 248, 248));
        webView.getSettings().setJavaScriptEnabled(true);
        webView.getSettings().setDomStorageEnabled(true);
        webView.getSettings().setLoadsImagesAutomatically(true);
        webView.getSettings().setSupportZoom(true);
        webView.getSettings().setBuiltInZoomControls(false);
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                String host = uri.getHost();
                if ("daily-quote.today".equalsIgnoreCase(host) ||
                    (host != null && host.endsWith(".daily-quote.today"))) return false;
                startActivity(new Intent(Intent.ACTION_VIEW, uri));
                return true;
            }
        });

        progressBar = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        progressBar.setMax(100);
        progressBar.setVisibility(View.GONE);
        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onProgressChanged(WebView view, int progress) {
                progressBar.setProgress(progress);
                progressBar.setVisibility(progress < 100 ? View.VISIBLE : View.GONE);
            }
        });

        root.addView(webView, new FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        root.addView(progressBar, new FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT, dp(3)));
        setContentView(root);

        if (savedInstanceState != null) webView.restoreState(savedInstanceState);
        else webView.loadUrl(HOME_URL);

        checkForUpdates(false);
    }

    private int dp(int value) {
        return (int) (value * getResources().getDisplayMetrics().density + 0.5f);
    }

    private void checkForUpdates(boolean manual) {
        new Thread(() -> {
            HttpURLConnection connection = null;
            try {
                connection = (HttpURLConnection) new URL(VERSION_URL).openConnection();
                connection.setConnectTimeout(10000);
                connection.setReadTimeout(10000);
                connection.setRequestMethod("GET");
                BufferedReader reader = new BufferedReader(new InputStreamReader(connection.getInputStream()));
                StringBuilder body = new StringBuilder();
                String line;
                while ((line = reader.readLine()) != null) body.append(line);
                reader.close();

                JSONObject androidInfo = new JSONObject(body.toString()).getJSONObject("android");
                int latestCode = androidInfo.getInt("versionCode");
                String latestName = androidInfo.getString("versionName");
                String downloadUrl = androidInfo.getString("downloadUrl");
                PackageInfo packageInfo = getPackageManager().getPackageInfo(getPackageName(), 0);
                long installedCode = Build.VERSION.SDK_INT >= 28
                    ? packageInfo.getLongVersionCode() : packageInfo.versionCode;

                if (latestCode > installedCode) {
                    runOnUiThread(() -> showRequiredUpdate(latestName, downloadUrl));
                } else if (manual) {
                    runOnUiThread(() -> Toast.makeText(this,
                        "You're using the latest version of Daily Quote.", Toast.LENGTH_LONG).show());
                }
            } catch (Exception error) {
                runOnUiThread(() -> Toast.makeText(this,
                    "Couldn't check for app updates. Check your internet connection.",
                    Toast.LENGTH_LONG).show());
            } finally {
                if (connection != null) connection.disconnect();
            }
        }).start();
    }

    private void showRequiredUpdate(String latestVersion, String downloadUrl) {
        updateRequired = true;
        new AlertDialog.Builder(this)
            .setTitle("Update Required")
            .setMessage("A newer version of Daily Quote is available (version " + latestVersion + "). You must update the app before continuing.")
            .setCancelable(false)
            .setPositiveButton("Download Update", (dialog, which) -> downloadUpdate(downloadUrl))
            .setNegativeButton("Exit App", (dialog, which) -> finish())
            .show();
    }

    private void downloadUpdate(String downloadUrl) {
        try {
            DownloadManager.Request request = new DownloadManager.Request(Uri.parse(downloadUrl));
            request.setTitle("Daily Quote update");
            request.setDescription("Downloading the required app update...");
            request.setMimeType("application/vnd.android.package-archive");
            request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            request.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, "Daily-Quote-Update.apk");
            updateDownloadId = downloadManager.enqueue(request);
            Toast.makeText(this, "Downloading update. You'll be prompted to install it when finished.", Toast.LENGTH_LONG).show();
        } catch (Exception error) {
            Toast.makeText(this, "Couldn't start the update download: " + error.getMessage(), Toast.LENGTH_LONG).show();
            showRequiredUpdate("available", downloadUrl);
        }
    }

    private void installDownloadedUpdate() {
        Uri apkUri = downloadManager.getUriForDownloadedFile(updateDownloadId);
        if (apkUri == null) {
            Toast.makeText(this, "Update download failed. Please try again.", Toast.LENGTH_LONG).show();
            return;
        }
        if (Build.VERSION.SDK_INT >= 26 && !getPackageManager().canRequestPackageInstalls()) {
            new AlertDialog.Builder(this)
                .setTitle("Allow App Installation")
                .setMessage("Android needs permission to install the Daily Quote update. Enable 'Allow from this source', then return here.")
                .setPositiveButton("Open Settings", (dialog, which) ->
                    startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:" + getPackageName()))))
                .setNegativeButton("Later", null)
                .show();
            return;
        }
        Intent install = new Intent(Intent.ACTION_VIEW);
        install.setDataAndType(apkUri, "application/vnd.android.package-archive");
        install.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        install.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        startActivity(install);
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (updateDownloadId != -1) {
            try {
                DownloadManager.Query query = new DownloadManager.Query().setFilterById(updateDownloadId);
                android.database.Cursor cursor = downloadManager.query(query);
                if (cursor != null && cursor.moveToFirst()) {
                    int status = cursor.getInt(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS));
                    cursor.close();
                    if (status == DownloadManager.STATUS_SUCCESSFUL &&
                        (Build.VERSION.SDK_INT < 26 || getPackageManager().canRequestPackageInstalls())) {
                        installDownloadedUpdate();
                    }
                } else if (cursor != null) cursor.close();
            } catch (Exception ignored) { }
        }
    }

    @Override
    protected void onStart() {
        super.onStart();
        if (!receiverRegistered) {
            IntentFilter filter = new IntentFilter(DownloadManager.ACTION_DOWNLOAD_COMPLETE);
            if (Build.VERSION.SDK_INT >= 33) registerReceiver(downloadReceiver, filter, Context.RECEIVER_NOT_EXPORTED);
            else registerReceiver(downloadReceiver, filter);
            receiverRegistered = true;
        }
    }

    @Override
    protected void onStop() {
        if (receiverRegistered) {
            unregisterReceiver(downloadReceiver);
            receiverRegistered = false;
        }
        super.onStop();
    }

    @Override
    public boolean onCreateOptionsMenu(Menu menu) {
        menu.add("Refresh").setShowAsAction(MenuItem.SHOW_AS_ACTION_NEVER);
        menu.add("Check for Updates").setShowAsAction(MenuItem.SHOW_AS_ACTION_NEVER);
        menu.add("Open Daily Quote Website").setShowAsAction(MenuItem.SHOW_AS_ACTION_NEVER);
        menu.add("Open GitHub Repository").setShowAsAction(MenuItem.SHOW_AS_ACTION_NEVER);
        return true;
    }

    @Override
    public boolean onOptionsItemSelected(MenuItem item) {
        String title = item.getTitle().toString();
        if ("Refresh".equals(title)) { webView.reload(); return true; }
        if ("Check for Updates".equals(title)) { checkForUpdates(true); return true; }
        if ("Open Daily Quote Website".equals(title)) { openExternal(HOME_URL); return true; }
        if ("Open GitHub Repository".equals(title)) {
            openExternal("https://github.com/OG-Jaggman/Daily-Quote");
            return true;
        }
        return super.onOptionsItemSelected(item);
    }

    private void openExternal(String url) {
        startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
    }

    @Override
    public void onBackPressed() {
        if (updateRequired) return;
        if (webView != null && webView.canGoBack()) webView.goBack();
        else super.onBackPressed();
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        if (webView != null) webView.saveState(outState);
        super.onSaveInstanceState(outState);
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.stopLoading();
            webView.destroy();
        }
        super.onDestroy();
    }
}
