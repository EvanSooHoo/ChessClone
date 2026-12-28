package com.evansoohoo.chesscorner

import android.annotation.SuppressLint
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.webkit.WebViewAssetLoader
import com.facebook.react.bridge.Arguments
import com.facebook.react.uimanager.SimpleViewManager
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.annotations.ReactProp
import com.facebook.react.uimanager.events.RCTEventEmitter
import com.facebook.react.common.MapBuilder

class StockfishWebViewManager : SimpleViewManager<WebView>() {
  override fun getName() = "StockfishWebView"

  @SuppressLint("SetJavaScriptEnabled")
  override fun createViewInstance(context: ThemedReactContext): WebView {
    val assetLoader = WebViewAssetLoader.Builder()
      .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(context))
      .build()
    val webView = WebView(context)
    webView.settings.javaScriptEnabled = true
    webView.settings.allowFileAccess = false
    webView.settings.allowContentAccess = false
    webView.webViewClient = object : WebViewClient() {
      override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest) =
        assetLoader.shouldInterceptRequest(request.url)
    }
    webView.addJavascriptInterface(StockfishMessageBridge(context, webView), "ReactNativeWebView")
    return webView
  }

  @ReactProp(name = "html")
  fun setHtml(view: WebView, html: String?) {
    if (html != null) {
      view.loadDataWithBaseURL(
        "https://appassets.androidplatform.net/assets/",
        html,
        "text/html",
        "UTF-8",
        null
      )
    }
  }

  @ReactProp(name = "command")
  fun setCommand(view: WebView, command: String?) {
    if (!command.isNullOrBlank()) view.evaluateJavascript(command, null)
  }

  override fun getExportedCustomDirectEventTypeConstants(): MutableMap<String, Any> =
    MapBuilder.of("topMessage", MapBuilder.of("registrationName", "onMessage"))

  private class StockfishMessageBridge(
    private val context: ThemedReactContext,
    private val webView: WebView
  ) {
    @JavascriptInterface
    fun postMessage(data: String) {
      webView.post {
        context.getJSModule(RCTEventEmitter::class.java)
          .receiveEvent(webView.id, "topMessage", Arguments.createMap().apply {
            putString("data", data)
          })
      }
    }
  }
}
