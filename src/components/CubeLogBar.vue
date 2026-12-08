<script setup>
import {useBluetoothCubeStore} from "@/stores/BluetoothCubeStore";

// Only there while the diagnostic cube log is on (see cube_log.ts): how much
// it holds, a way to save it, and a way to switch it off again.
const bt = useBluetoothCubeStore()
</script>

<template>
  <div v-if="bt.cubeLogOn" class="cube-log-bar small" role="status">
    <i class="bi bi-record-circle text-danger me-1" aria-hidden="true"></i>
    <span>{{ $t('cube_log.recording', {n: bt.cubeLogSize}) }}</span>
    <span v-if="bt.cubeLogMismatches > 0" class="ms-1 text-warning-emphasis">
      &middot; {{ $t('cube_log.mismatches', {n: bt.cubeLogMismatches}) }}
    </span>
    <button class="btn btn-sm btn-outline-primary ms-2 py-0" tabindex="-1"
            :disabled="bt.cubeLogSize === 0"
            @click="bt.downloadCubeLog()" @keydown.space.prevent="">
      <i class="bi bi-download me-1" aria-hidden="true"></i>{{ $t('cube_log.download') }}
    </button>
    <button class="btn btn-sm btn-outline-secondary ms-1 py-0" tabindex="-1"
            @click="bt.stopCubeLog()" @keydown.space.prevent="">
      {{ $t('cube_log.stop') }}
    </button>
  </div>
</template>

<style scoped>
.cube-log-bar {
  position: fixed;
  left: 12px;
  bottom: 12px;
  z-index: 1050;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 2px;
  max-width: calc(100vw - 24px);
  padding: 4px 10px;
  border-radius: 6px;
  background: var(--bs-body-bg);
  color: var(--bs-body-color);
  border: 1px solid var(--bs-border-color);
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.15);
}
</style>
