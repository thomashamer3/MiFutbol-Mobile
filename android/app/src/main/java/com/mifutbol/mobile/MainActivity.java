package com.mifutbol.mobile;

import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;

import androidx.core.splashscreen.SplashScreen;

import com.getcapacitor.BridgeActivity;

/**
 * MainActivity minima sobre BridgeActivity (Java).
 *
 * No se usa Kotlin a proposito: el proyecto no tiene compilador Kotlin propio
 * (android.builtInKotlin=false) y esta clase no lo necesita. Ver
 * android/REVISION-NATIVA.md.
 *
 * Lo unico que agrega es diagnostico de arranque en logcat con el tag
 * "MiFutbolNative": la version de Chromium del Android System WebView.
 * El bundle web se compila con .browserslistrc "Chrome >= 119"; si el equipo
 * trae un WebView mas viejo el JavaScript falla al parsear y la app queda en
 * pantalla vacia (solo el fondo CSS) sin ningun error visible. Saber la
 * version ahorra diagnosticar a ciegas guards/SQLite.
 *
 * En builds debug (app-debug.apk) Capacitor habilita
 * WebView.setWebContentsDebuggingEnabled(true), asi que ademas se puede abrir
 * chrome://inspect desde la PC para ver la consola del WebView.
 */
public class MainActivity extends BridgeActivity {

    private static final String TAG = "MiFutbolNative";

    /** Version mayor de Chromium que asume .browserslistrc (Chrome >=119). */
    private static final int MIN_CHROMIUM = 119;

    /** Evita que el splash se retire antes de que el WebView tenga algo para pintar. */
    private volatile boolean contenidoListo = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        SplashScreen splash = SplashScreen.installSplashScreen(this);
        splash.setKeepOnScreenCondition(() -> !contenidoListo);

        super.onCreate(savedInstanceState);

        mantenerSplashHastaPrimerPintado();

        try {
            String userAgent = WebSettings.getDefaultUserAgent(this);
            int chromium = extraerChromiumMayor(userAgent);
            if (chromium > 0 && chromium < MIN_CHROMIUM) {
                Log.e(
                    TAG,
                    "WebView Chromium " + chromium + " < " + MIN_CHROMIUM +
                    " (minimo asumido por .browserslistrc). Actualizar 'Android System WebView'. UA=" + userAgent
                );
            } else {
                Log.i(TAG, "WebView Chromium " + chromium + " OK (minimo " + MIN_CHROMIUM + ")");
            }
        } catch (Throwable t) {
            Log.w(TAG, "No se pudo leer la version del WebView", t);
        }

        Log.i(TAG, "MainActivity.onCreate completado");
    }

    private void mantenerSplashHastaPrimerPintado() {
        WebView webView = getBridge() == null ? null : getBridge().getWebView();
        if (webView == null) {
            contenidoListo = true;
            return;
        }

        webView.addJavascriptInterface(new PuenteArranque(), "MiFutbolBoot");

        new Handler(Looper.getMainLooper()).postDelayed(() -> contenidoListo = true, 20000);
    }

    private final class PuenteArranque {

        @JavascriptInterface
        public void listo() {
            contenidoListo = true;
        }
    }

    /** Devuelve la version mayor de "Chrome/XXX.Y.Z" del User-Agent, o -1. */
    private static int extraerChromiumMayor(String userAgent) {
        if (userAgent == null) {
            return -1;
        }
        java.util.regex.Matcher matcher = java.util.regex.Pattern.compile("Chrome/(\\d+)").matcher(userAgent);
        if (!matcher.find()) {
            return -1;
        }
        try {
            return Integer.parseInt(matcher.group(1));
        } catch (NumberFormatException e) {
            return -1;
        }
    }
}
