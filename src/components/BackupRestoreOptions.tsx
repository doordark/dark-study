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
        subtitle="加入新记录，同一条记录有差异时优先使用本机数据。本机已有的农场进度和偏好优先。"
        selected={mode === "merge"}
        accessibilityRole="radio"
        disabled={disabled}
        onPress={() => onChange("merge")}
      />
      <PrismRow
        title="覆盖恢复"
        subtitle="用备份里的版本替换对应数据，适合换机或回到备份时的状态。"
        selected={mode === "replace"}
        accessibilityRole="radio"
        disabled={disabled}
        onPress={() => onChange("replace")}
      />
    </PrismListGroup>
  );
}
