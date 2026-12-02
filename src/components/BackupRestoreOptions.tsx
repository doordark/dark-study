import { PrismListGroup, PrismRow } from "@/components/prism";

interface BackupRestoreOptionsProps {
  mode: "merge" | "replace";
  onChange: (mode: "merge" | "replace") => void;
  disabled?: boolean;
}

export function BackupRestoreOptions({ mode, onChange, disabled }: BackupRestoreOptionsProps) {
  return (
    <PrismListGroup>
      <PrismRow
        title="合并导入"
        subtitle="追加不同 ID 的课表、成绩和记忆，同 ID 保留当前内容。已有农场进度与偏好继续使用当前数据。"
        selected={mode === "merge"}
        accessibilityRole="radio"
        disabled={disabled}
        onPress={() => onChange("merge")}
      />
      <PrismRow
        title="覆盖恢复"
        subtitle="覆盖备份中包含的数据。当前 API 密钥、WebDAV 密码、自定义背景与联网用量保持不变。"
        selected={mode === "replace"}
        accessibilityRole="radio"
        disabled={disabled}
        onPress={() => onChange("replace")}
      />
    </PrismListGroup>
  );
}
