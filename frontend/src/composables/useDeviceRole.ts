import { computed, onMounted, ref, type ComputedRef } from "vue";
import { useViewport } from "./useViewport";
import { resolveDeviceRole, type DeviceRole } from "../utils/deviceRole";

function readFinePointer(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia("(hover: hover) and (pointer: fine)").matches;
}

export function useDeviceRole(): { role: ComputedRef<DeviceRole> } {
  const { width, height } = useViewport();
  const finePointer = ref(readFinePointer());
  onMounted(() => {
    finePointer.value = readFinePointer();
  });
  const role = computed(() =>
    resolveDeviceRole({ width: width.value, height: height.value, finePointer: finePointer.value })
  );
  return { role };
}
