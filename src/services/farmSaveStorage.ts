import type { SaveData } from "@/components/farm/farmScreenConstants";
import { useDataSession } from "@/store/useDataSession";
import { useStore } from "@/store/useStore";
import { useStudyProgress } from "@/store/useStudyProgress";
import { areWritesSuspended } from "@/utils/coalescedWriter";
import { deferredJSONWriter } from "@/utils/coordinatedStorage";
import type { PendingFarmReward } from "@/utils/studyProgress";

export function createFarmSaveWriter(key: string) {
  const writer = deferredJSONWriter<SaveData>(key);

  return {
    flush: writer.flush,
    subscribe: writer.subscribe,
    save(payload: SaveData, pending: readonly PendingFarmReward[]) {
      const session = useDataSession.getState();
      if (session.restoring || areWritesSuspended()) return;
      writer.schedule(payload);

      const applied = new Set(payload.appliedStudyRewardIds);
      const acknowledge = new Set(pending.filter(reward => applied.has(reward.id)).map(reward => reward.id));
      if (!acknowledge.size) return;
      // Keep the pending event until the balance and receipt share a durable farm snapshot.
      void writer.flush().then(() => {
        const current = useDataSession.getState();
        if (current.restoring || current.revision !== session.revision || areWritesSuspended()) return;
        useStudyProgress.getState().acknowledgeFarmRewards(acknowledge);
        useStore.getState().acknowledgeTaskFarmRewards(acknowledge);
      }).catch(() => { /* The storage monitor shows the save error and retries the same snapshot. */ });
    },
  };
}
