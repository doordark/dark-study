import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Linking, Platform, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { WebView, type WebViewMessageEvent } from "react-native-webview";

import { Backdrop } from "@/components/Backdrop";
import { PageHeader } from "@/components/PageHeader";
import { PrismButton, PrismDialog } from "@/components/prism";
import { previewSchoolSchedule } from "@/services/importRunner";
import { handoffOverlayToRoute } from "@/theme/navigationMotion";
import { usePrismTheme, useScaledFont } from "@/theme/PrismThemeProvider";
import {
  captureEduPage,
  readEduPageMessage,
  schoolHttpOrigin,
  schoolPortalHost,
  schoolPortalOrigin,
  schoolPortalUrl,
} from "@/utils/eduPage";

type HttpRequest = { url: string; external: boolean };
type CaptureRequest = {
  nonce: string;
  url: string;
  origin: string;
  started: boolean;
  retry: ReturnType<typeof setTimeout>;
  deadline: ReturnType<typeof setTimeout>;
};

function closeBrowser() {
  if (router.canGoBack()) router.back();
  else router.replace("/import");
}

export default function EduImportRoute() {
  const { url, httpFallback } = useLocalSearchParams<{ url?: string; httpFallback?: string }>();
  const portal = typeof url === "string" ? schoolPortalUrl(url) : null;
  if (!portal) {
    return <Backdrop><PageHeader title="学校教务" onBack={closeBrowser} /></Backdrop>;
  }
  const fallback = typeof httpFallback === "string" ? schoolPortalUrl(httpFallback) : null;
  const equivalent = fallback && schoolHttpOrigin(fallback) &&
    schoolPortalUrl(fallback.replace(/^http:/, "https:")) === portal;
  return <SchoolBrowser key={portal} portal={portal} httpFallback={equivalent ? fallback : null} />;
}

function SchoolBrowser({ portal, httpFallback }: { portal: string; httpFallback: string | null }) {
  const { colorScheme } = usePrismTheme();
  const { bottom } = useSafeAreaInsets();
  const hintSize = useScaledFont(12);
  const browser = useRef<WebView<object>>(null);
  const pending = useRef<CaptureRequest | null>(null);
  const approvedOrigins = useRef(new Set<string>());
  const firstHttp = schoolHttpOrigin(portal);
  const [httpRequest, setHttpRequest] = useState<HttpRequest | null>(
    firstHttp ? { url: portal, external: Platform.OS !== "android" } : null,
  );
  const [displayHttpReq, setDisplayHttpReq] = useState(httpRequest);
  if (httpRequest && httpRequest !== displayHttpReq) {
    setDisplayHttpReq(httpRequest);
  }
  const [sourceUrl, setSourceUrl] = useState<string | null>(
    !firstHttp && Platform.OS !== "web" ? portal : null,
  );
  const [pageUrl, setPageUrl] = useState(portal);
  const [webViewGeneration, setWebViewGeneration] = useState(0);
  const [canGoBack, setCanGoBack] = useState(false);
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  const failedUrl = useRef<string | null>(null);
  const [reading, setReading] = useState(false);
  const [message, setMessage] = useState("");
  const source = useMemo(() => sourceUrl ? { uri: sourceUrl } : undefined, [sourceUrl]);

  const clearCapture = useCallback(() => {
    const request = pending.current;
    if (request) {
      clearTimeout(request.retry);
      clearTimeout(request.deadline);
    }
    pending.current = null;
    setReading(false);
  }, []);

  const cleanupWebView = useCallback(() => {
    const current = browser.current;
    if (!current) return;
    try {
      current.clearCache?.(true);
      current.clearHistory?.();
      current.clearFormData?.();
    } catch {
      // Native WebView may already be detached during close/unmount.
    }
  }, []);

  useFocusEffect(useCallback(() => clearCapture, [clearCapture]));

  useEffect(() => () => {
    cleanupWebView();
  }, [cleanupWebView]);

  useEffect(() => {
    if (status !== "loading" || !sourceUrl || httpRequest) return;
    const timer = setTimeout(() => {
      failedUrl.current = schoolPortalUrl(pageUrl) ?? sourceUrl;
      browser.current?.stopLoading();
      setStatus("failed");
      setMessage("网页打开超时。请检查网络，必要时连接校园网或校园 VPN，再重试。");
    }, 20_000);
    return () => clearTimeout(timer);
  }, [status, sourceUrl, pageUrl, httpRequest]);

  const markLoading = (url: string) => {
    clearCapture();
    failedUrl.current = null;
    setPageUrl(url);
    setStatus("loading");
    setMessage("");
  };

  const markFailed = (url: string, text: string) => {
    clearCapture();
    failedUrl.current = url;
    setPageUrl(url);
    setStatus("failed");
    setMessage(text);
  };

  const openExternal = (url: string) => {
    void Linking.openURL(url).then(() => {
      if (!sourceUrl) closeBrowser();
      else if (status === "loading") {
        markFailed(sourceUrl, "教务页已在浏览器打开。也可以返回导入教务文件或截图。");
      }
    }).catch(() => markFailed(url, "无法打开浏览器。你可以返回并导入教务文件或截图。"));
  };

  const openPage = (url: string) => {
    markLoading(url);
    if (sourceUrl !== url) setSourceUrl(url);
    else if (pageUrl === url && browser.current) browser.current.reload();
    else setWebViewGeneration((current) => current + 1);
  };

  const requestHttp = (url: string) => {
    clearCapture();
    const external = Platform.OS !== "android";
    setHttpRequest((current) => current ?? { url, external });
  };

  const allowNavigation = (url: string, isTopFrame = true) => {
    if (url === "about:blank") return true;
    const target = schoolPortalUrl(url);
    if (!target) return false;
    const origin = schoolHttpOrigin(target);
    if (!origin || approvedOrigins.current.has(origin)) return true;
    if (isTopFrame) requestHttp(target);
    return false;
  };

  const acceptHttp = () => {
    if (!httpRequest) return;
    const { url, external } = httpRequest;
    setHttpRequest(null);
    if (external) {
      openExternal(url);
      return;
    }
    const origin = schoolHttpOrigin(url);
    if (origin) approvedOrigins.current.add(origin);
    openPage(url);
  };

  const cancelHttp = () => {
    if (!sourceUrl && firstHttp) {
      handoffOverlayToRoute(
        () => setHttpRequest(null),
        () => {
          cleanupWebView();
          closeBrowser();
        },
      );
      return;
    }
    setHttpRequest(null);
    if (sourceUrl && status === "loading") {
      browser.current?.stopLoading();
      markFailed(sourceUrl, "已取消访问 HTTP 教务网页。");
    }
  };

  const restart = () => {
    const target = failedUrl.current ?? sourceUrl ?? portal;
    if (!allowNavigation(target)) return;
    openPage(target);
  };

  const readTimetable = () => {
    if (!browser.current || pending.current || status !== "ready" || httpRequest) return;
    const url = schoolPortalUrl(pageUrl);
    const origin = url && schoolPortalOrigin(url);
    if (!url || !origin) return;
    const nonce = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const script = captureEduPage(nonce);
    const inject = () => {
      try {
        browser.current?.injectJavaScript(script);
      } catch {
        // The retry and deadline also cover native injection failures.
      }
    };
    pending.current = {
      nonce,
      url,
      origin,
      started: false,
      retry: setTimeout(() => {
        if (pending.current?.nonce === nonce && !pending.current.started) inject();
      }, 4_000),
      deadline: setTimeout(() => {
        const request = pending.current;
        if (request?.nonce !== nonce) return;
        clearCapture();
        setMessage(request.started
          ? "课表读取超时。可以切换到「列表」后重试，或返回导入文件和截图。"
          : "未收到网页的读取回传。请重试，或返回导入文件和截图。");
      }, 8_000),
    };
    setReading(true);
    setMessage("");
    inject();
  };

  const handleMessage = ({ nativeEvent }: WebViewMessageEvent) => {
    const request = pending.current;
    if (!request || status !== "ready" || typeof nativeEvent.url !== "string") return;
    const url = schoolPortalUrl(nativeEvent.url);
    // Android may supply only the sender origin in message events.
    if (!url || schoolPortalOrigin(url) !== request.origin) return;
    const page = readEduPageMessage(nativeEvent.data, request.nonce);
    if (!page) return;
    if (page.type === "started") {
      request.started = true;
      clearTimeout(request.retry);
      return;
    }
    clearCapture();
    if (page.type === "error") {
      setMessage("读取课表页面时出错。可以切换到「列表」后重试。");
      return;
    }
    if (!page.tables.length) {
      setMessage(page.login
        ? "请在学校网页完成登录，再打开「个人课表」。"
        : "这一页没有识别到课表。请先查询学期课表，或切换到「列表」后重试。");
      return;
    }
    try {
      previewSchoolSchedule(page.tables);
      cleanupWebView();
      closeBrowser();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "读取失败，请打开个人课表后重试。");
    }
  };

  const host = schoolPortalHost(schoolPortalUrl(pageUrl) ?? portal);
  const failed = status === "failed";
  const showHttpFallback = failed && httpFallback && host === schoolPortalHost(portal);
  return (
    <Backdrop>
      <PageHeader
        title="学校教务"
        leading={<PrismButton icon="close" variant="glass" size="bar" accessibilityLabel="退出教务网页" onPress={() => { clearCapture(); cleanupWebView(); closeBrowser(); }} />}
        subtitle={host}
        trailing={source ? (
          <>
            <PrismButton icon="arrow-back" variant="glass" size="bar" disabled={!canGoBack} accessibilityLabel="返回上一个网页"
              onPress={() => { clearCapture(); browser.current?.goBack(); }} />
            <PrismButton icon="refresh" variant="glass" size="bar" accessibilityLabel="刷新网页"
              onPress={() => {
                if (failed) restart();
                else {
                  markLoading(pageUrl);
                  browser.current?.reload();
                }
              }} />
          </>
        ) : undefined}
      />

      {source ? (
        <WebView<object>
          key={webViewGeneration}
          ref={browser}
          style={styles.web}
          source={source}
          originWhitelist={["*"]}
          onShouldStartLoadWithRequest={({ url, isTopFrame }) => {
            const allowed = allowNavigation(url, isTopFrame);
            if (allowed && isTopFrame && pending.current) clearCapture();
            return allowed;
          }}
          onOpenWindow={({ nativeEvent: { targetUrl } }) => {
            const url = schoolPortalUrl(targetUrl);
            if (url && allowNavigation(url)) openPage(url);
          }}
          allowFileAccess={false}
          allowFileAccessFromFileURLs={false}
          allowUniversalAccessFromFileURLs={false}
          incognito={true}
          saveFormDataDisabled={true}
          thirdPartyCookiesEnabled={false}
          cacheEnabled={false}
          mixedContentMode="never"
          onNavigationStateChange={(state) => {
            setCanGoBack(state.canGoBack);
            if (pending.current && schoolPortalUrl(state.url) !== pending.current.url) clearCapture();
            if (!state.url || state.url === "about:blank") return;
            const validUrl = schoolPortalUrl(state.url);
            if (!validUrl) return;
            const httpOrigin = schoolHttpOrigin(validUrl);
            if (httpOrigin && !approvedOrigins.current.has(httpOrigin)) return;
            setPageUrl(state.url);
            if (!state.loading && !failedUrl.current) {
              setStatus("ready");
            }
          }}
          onLoadStart={({ nativeEvent: { url, loading } }) => {
            if (url === "about:blank") return;
            // Android can report an HTTP error before its visited-history load callback.
            if (failedUrl.current && schoolPortalUrl(url) === failedUrl.current) return;
            if (!allowNavigation(url)) {
              browser.current?.stopLoading();
              markFailed(sourceUrl ?? portal, "网页已暂停。");
              return;
            }
            // Android emits onLoadStart(loading=false) from doUpdateVisitedHistory on SPA/hash navigation.
            if (loading === false) {
              if (pending.current && schoolPortalUrl(url) !== pending.current.url) clearCapture();
              failedUrl.current = null;
              setPageUrl(url);
              setStatus("ready");
              setMessage("");
              return;
            }
            markLoading(url);
          }}
          onLoad={({ nativeEvent: { url } }) => {
            if (!failedUrl.current && url !== "about:blank" && allowNavigation(url)) {
              setPageUrl(url);
              setStatus("ready");
            }
          }}
          onError={({ nativeEvent: { url, description } }) => {
            const target = schoolPortalUrl(url) ?? sourceUrl ?? portal;
            const text = /ssl|cert/i.test(description)
              ? "无法验证教务网站的 HTTPS 证书。请核对学校公布的入口。"
              : "教务网页打不开。请核对入口，必要时连接校园网或校园 VPN，再重试。";
            markFailed(target, text);
            if (Platform.OS === "ios" && schoolHttpOrigin(target)) requestHttp(target);
          }}
          onHttpError={({ nativeEvent: { statusCode, url } }) => {
            markFailed(schoolPortalUrl(url) ?? sourceUrl ?? portal, `教务网站返回错误（${statusCode}）。请稍后重试。`);
          }}
          renderError={() => <View style={styles.web} />}
          onMessage={handleMessage}
        />
      ) : (
        <View style={styles.web} />
      )}

      <View style={[styles.footer, { paddingBottom: Math.max(bottom, 12) }]}>
        {message || source ? (
          <Text accessibilityLiveRegion="polite" style={{ fontSize: hintSize, color: message ? colorScheme.error : colorScheme.onSurfaceVariant }}>
            {message || "登录后打开个人课表，选择学期和全学期视图。"}
          </Text>
        ) : null}
        {Platform.OS === "web" && !firstHttp ? (
          <>
            <PrismButton fullWidth label="在浏览器打开教务" icon="open-outline" onPress={() => openExternal(portal)} />
            {httpFallback ? <PrismButton fullWidth label="尝试 HTTP" variant="text" onPress={() => requestHttp(httpFallback)} /> : null}
          </>
        ) : failed ? (
          <>
            <PrismButton fullWidth label="重试" icon="refresh" onPress={restart} />
            {showHttpFallback ? <PrismButton fullWidth label="尝试 HTTP" variant="text" onPress={() => requestHttp(httpFallback)} /> : null}
          </>
        ) : source ? (
          <PrismButton
            fullWidth
            label={reading ? "正在读取课表" : status === "loading" ? "正在打开网页" : "读取当前课表"}
            icon="calendar-outline"
            loading={reading}
            disabled={status !== "ready" || Boolean(httpRequest)}
            onPress={readTimetable}
          />
        ) : null}
      </View>

      <PrismDialog
        title="继续访问 HTTP 教务网页？"
        message={displayHttpReq ? `${schoolPortalHost(displayHttpReq.url)} 使用未加密的 HTTP 连接。请确认这是学校公布的教务地址。` : undefined}
        visible={Boolean(httpRequest)}
        onClose={cancelHttp}
        actions={[
          { label: "取消", role: "cancel", onPress: cancelHttp },
          { label: "继续访问", onPress: acceptHttp },
        ]}
      />
    </Backdrop>
  );
}

const styles = StyleSheet.create({
  web: { flex: 1 },
  footer: { gap: 10, paddingHorizontal: 16, paddingTop: 10 },
});
