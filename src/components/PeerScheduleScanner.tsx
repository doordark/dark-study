import {
  CameraView,
  scanFromURLAsync,
  useCameraPermissions,
} from "expo-camera";
import * as ImagePicker from "expo-image-picker";
import { useEffect, useRef, useState } from "react";
import { Keyboard, StyleSheet, Text, View } from "react-native";

import { PrismButton } from "@/components/prism";
import { usePrismTheme } from "@/theme/PrismThemeProvider";
import { AppCorner } from "@/theme/prismTokens";

type PendingAction = "permission" | "album";

export function PeerScheduleScanner({
  onImport,
}: {
  onImport: (code: string) => string | null;
}) {
  const { colorScheme } = usePrismTheme();
  const [, requestPermission, getPermission] = useCameraPermissions({ get: false });
  const [cameraOpen, setCameraOpen] = useState(false);
  const [pending, setPending] = useState<PendingAction | null>(null);
  const [error, setError] = useState("");
  const operation = useRef<PendingAction | null>(null);
  const scanning = useRef(false);

  useEffect(() => () => {
    operation.current = null;
    scanning.current = false;
  }, []);

  const closeCamera = () => {
    scanning.current = false;
    setCameraOpen(false);
  };

  const toggleCamera = async () => {
    if (operation.current) return;
    setError("");
    if (cameraOpen) {
      closeCamera();
      return;
    }

    Keyboard.dismiss();
    operation.current = "permission";
    setPending("permission");
    try {
      let permission = await getPermission();
      if (operation.current !== "permission") return;
      if (!permission.granted && permission.canAskAgain) {
        permission = await requestPermission();
      }
      if (operation.current !== "permission") return;
      if (permission.granted) {
        scanning.current = true;
        setCameraOpen(true);
      } else {
        setError("请在系统设置中允许相机权限，或从相册选择二维码。");
      }
    } catch {
      if (operation.current === "permission") {
        setError("无法访问相机，可从相册选择二维码。");
      }
    } finally {
      if (operation.current === "permission") {
        operation.current = null;
        setPending(null);
      }
    }
  };

  const handleScan = ({ data }: { data: string }) => {
    if (!scanning.current) return;
    scanning.current = false;
    const issue = onImport(data);
    if (issue) setError(issue);
    else closeCamera();
  };

  const chooseImage = async () => {
    if (operation.current) return;
    Keyboard.dismiss();
    closeCamera();
    setError("");
    operation.current = "album";
    setPending("album");
    try {
      const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"] });
      if (operation.current !== "album" || picked.canceled) return;
      const codes = await scanFromURLAsync(picked.assets[0].uri, ["qr"]);
      if (operation.current !== "album") return;
      let issue = "这张图片里没有识别到二维码，请选一张清晰的截图。";
      for (const { data } of codes) {
        const importIssue = onImport(data);
        if (!importIssue) return;
        issue = importIssue;
      }
      setError(issue);
    } catch {
      if (operation.current === "album") {
        setError("无法识别这张图片，请换一张或粘贴课表口令。");
      }
    } finally {
      if (operation.current === "album") {
        operation.current = null;
        setPending(null);
      }
    }
  };

  return (
    <View style={styles.scanner}>
      <View style={styles.actions}>
        <PrismButton
          label={cameraOpen ? "关闭相机" : "扫一扫"}
          icon="scan-outline"
          variant="tonal"
          size="section"
          style={styles.action}
          loading={pending === "permission"}
          disabled={pending !== null}
          onPress={toggleCamera}
        />
        <PrismButton
          label="从相册识别"
          icon="images-outline"
          variant="tonal"
          size="section"
          style={styles.action}
          loading={pending === "album"}
          disabled={pending !== null}
          onPress={chooseImage}
        />
      </View>

      {cameraOpen ? (
        <>
          <View style={styles.preview}>
            <CameraView
              style={StyleSheet.absoluteFill}
              facing="back"
              barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
              onBarcodeScanned={error ? undefined : handleScan}
              onMountError={() => {
                closeCamera();
                setError("相机启动失败，可从相册选择二维码。");
              }}
            />
            <View pointerEvents="none" style={styles.target} />
          </View>
          {!error ? (
            <Text style={[styles.hint, { color: colorScheme.onSurfaceVariant }]}>
              将好友课表二维码对准取景框
            </Text>
          ) : null}
        </>
      ) : null}
      {error ? (
        <Text accessibilityLiveRegion="polite" style={[styles.hint, { color: colorScheme.destructive }]}>
          {error}
        </Text>
      ) : null}
      {cameraOpen && error ? (
        <PrismButton
          label="继续扫码"
          variant="tonal"
          size="section"
          onPress={() => {
            scanning.current = true;
            setError("");
          }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  scanner: {
    gap: 8,
  },
  actions: {
    flexDirection: "row",
    gap: 8,
  },
  action: {
    flex: 1,
  },
  preview: {
    height: 216,
    backgroundColor: "#151515",
    borderRadius: AppCorner.md,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  target: {
    width: 148,
    height: 148,
    borderColor: "#FFFFFF",
    borderWidth: 2,
    borderRadius: AppCorner.md,
  },
  hint: {
    fontSize: 12,
    lineHeight: 18,
  },
});

