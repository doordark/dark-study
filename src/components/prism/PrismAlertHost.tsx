import React, { useEffect, useId, useState, useSyncExternalStore } from "react";

import {
  PrismDialog,
  type PrismDialogAction,
  type PrismDialogActionRole,
} from "@/components/prism/PrismDialog";

export interface PrismAlertButton {
  text?: string;
  style?: "default" | "cancel" | "destructive";
  onPress?: () => void;
}

export interface PrismAlertOptions {
  cancelable?: boolean;
  onDismiss?: () => void;
}

interface QueuedAlert {
  id: number;
  title: string;
  message?: string;
  buttons?: PrismAlertButton[];
  options?: PrismAlertOptions;
}

interface AlertStoreSnapshot {
  head: QueuedAlert | null;
  topHostId: string | null;
}

let nextAlertId = 1;
let queue: QueuedAlert[] = [];
let hostStack: string[] = [];
const listeners = new Set<() => void>();

let cachedSnapshot: AlertStoreSnapshot = {
  head: null,
  topHostId: null,
};

function updateSnapshot() {
  cachedSnapshot = {
    head: queue[0] ?? null,
    topHostId: hostStack[hostStack.length - 1] ?? null,
  };
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): AlertStoreSnapshot {
  return cachedSnapshot;
}

function registerHost(id: string) {
  if (!hostStack.includes(id)) {
    hostStack = [...hostStack, id];
    updateSnapshot();
  }
}

function unregisterHost(id: string) {
  if (hostStack.includes(id)) {
    hostStack = hostStack.filter((item) => item !== id);
    updateSnapshot();
  }
}

function consumeAlert(id: number): QueuedAlert | null {
  const index = queue.findIndex((item) => item.id === id);
  if (index === -1) return null;
  const removed = queue[index];
  queue = [...queue.slice(0, index), ...queue.slice(index + 1)];
  updateSnapshot();
  return removed ?? null;
}

/**
 * 主题化命令式弹窗（兼容 Alert.alert 签名，基于 PrismDialog 液态玻璃样式）
 */
export function prismAlert(
  title: string,
  message?: string,
  buttons?: PrismAlertButton[],
  options?: PrismAlertOptions,
): void {
  queue = [
    ...queue,
    {
      id: nextAlertId++,
      title,
      message,
      buttons,
      options,
    },
  ];
  updateSnapshot();
}

function mapRole(style?: PrismAlertButton["style"]): PrismDialogActionRole {
  if (style === "cancel") return "cancel";
  if (style === "destructive") return "destructive";
  return "default";
}

export function PrismAlertHost({ inline = false }: { inline?: boolean }) {
  const hostId = useId();
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  useEffect(() => {
    registerHost(hostId);
    return () => unregisterHost(hostId);
  }, [hostId]);

  const isTopHost = snapshot.topHostId === hostId;
  const activeAlert = isTopHost ? snapshot.head : null;

  // 退场动画期间保留最后一条弹窗内容，避免文本突然清空
  const [renderedAlert, setRenderedAlert] = useState<QueuedAlert | null>(activeAlert);
  if (activeAlert && activeAlert !== renderedAlert) {
    setRenderedAlert(activeAlert);
  }
  const displayAlert = activeAlert ?? renderedAlert;

  const actions: PrismDialogAction[] = (() => {
    if (!displayAlert) return [];
    const btns =
      displayAlert.buttons && displayAlert.buttons.length > 0
        ? displayAlert.buttons
        : [{ text: "好的", style: "default" as const }];
    return btns.map((btn) => ({
      label: btn.text?.trim() ? btn.text : "好的",
      role: mapRole(btn.style),
      onPress: () => {
        if (!activeAlert) return;
        const removed = consumeAlert(activeAlert.id);
        if (removed) {
          btn.onPress?.();
        }
      },
    }));
  })();

  const handleClose = () => {
    if (!activeAlert) return;
    const removed = consumeAlert(activeAlert.id);
    if (removed) {
      removed.options?.onDismiss?.();
    }
  };

  return (
    <PrismDialog
      visible={Boolean(activeAlert)}
      inline={inline}
      title={displayAlert?.title ?? ""}
      message={displayAlert?.message}
      actions={actions}
      dismissible={displayAlert?.options?.cancelable ?? true}
      onClose={handleClose}
    />
  );
}
