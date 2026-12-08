<script setup>
import {computed, ref, watch} from "vue";
import {TimerState, useSessionStore} from "@/stores/SessionStore";
import {msToHumanReadable} from "@/helpers/time_formatter";
import {useSelectedStore} from "@/stores/SelectedStore";
import {useAlgsetStore} from "@/stores/AlgsetStore";
import {useSettingsStore} from "@/stores/SettingsStore";
import {usePresetsStore, starredName} from "@/stores/PresetStore";
import { useI18n } from 'vue-i18n'
import CubePicture from "@/components/timer/CubePicture.vue";
import SetupAndAlgs from "@/components/timer/SetupAndAlgs.vue";
import CaseNote from "@/components/CaseNote.vue";
import RepeatSoonButton from "@/components/timer/RepeatSoonButton.vue";
const { t } = useI18n()

const sessionStore = useSessionStore()
const selectedStore = useSelectedStore()
const algsetStore = useAlgsetStore()
const settings = useSettingsStore()
const presets = usePresetsStore()
const isValid = computed(() => sessionStore.stats().length > sessionStore.observingResult)
const result = computed(() => {
      return isValid.value
          ? sessionStore.stats()[sessionStore.observingResult]
          : {"i": 0, key: "", "scramble": "", "ms": 0}
    }
)

const onDeleteBtnClicked = () => {
  if (isValid.value && confirm(t("result_card.are_you_sure_to_delete"))) {
    sessionStore.deleteResult(sessionStore.observingResult)
  }
}

const isSelected = computed(() => selectedStore.isCaseSelected(result.value["key"]))
const isSelectedCheckboxValue = ref(isSelected.value);
watch(isSelectedCheckboxValue, (doSelect) => {
  if (isValid.value && doSelect !== isSelected.value) {
    const action = doSelect ? selectedStore.addCase : selectedStore.removeCase;
    action(result.value["key"]);
  }
})
watch(isSelected, () => isSelectedCheckboxValue.value = isSelected.value)

const isBookmarked = computed(() => presets.hasCase(starredName, result.value.key))
const bookmarkIconClass = computed(() => isBookmarked.value ? "bi-star-fill text-info" : "bi-star text-primary")
const starClicked = () => {
  if (isValid.value && sessionStore.timerState === TimerState.NOT_RUNNING) {
    const action = isBookmarked.value ? presets.removeFromPreset : presets.addToPreset
    action(starredName, result.value.key)
  }
}

// Smart-cube solves carry the recall / execution split. Only the parts that
// were measured are shown (a recall over 20 s is a pause and has none).
const fmtSec = (ms) => msToHumanReadable(ms, settings.store.timerPrecision)
const timingParts = computed(() => {
  const r = result.value
  if (!isValid.value || r.execMs == null) return []
  const parts = []
  if (r.recallMs != null) parts.push(t('result_card.recall', {time: fmtSec(r.recallMs)}))
  parts.push(t('result_card.execution', {time: fmtSec(r.execMs)}))
  if (r.tps != null) parts.push(t('result_card.tps', {tps: r.tps.toFixed(1)}))
  return parts
})

const isOpen = ref(true)
</script>

<template>
  <div class="card">
    <div class="card-body p-2 p-sm-3">
      <h5 class="mb-0 clickable d-flex align-items-center" @click="isOpen = !isOpen">
        <div class="flex-grow-1">
          <span class="d-sm-inline-block d-none">{{$t("result_card.result_no", result["i"] + 1)}} &nbsp;</span>
          <span class="badge bg-primary">{{ msToHumanReadable(result["ms"], settings.store.timerPrecision) }}</span>
        </div>
        <button
            tabindex="-1" @keydown.space.prevent=""
            class="btn btn-sm btn-outline-danger mx-1"
            :title="$t('result_card.delete_btn')"
            :disabled="sessionStore.timerState !== TimerState.NOT_RUNNING"
            @click.stop="onDeleteBtnClicked">
          <i class="bi bi-trash"></i>
        </button>
        <i class="bi" :class="isOpen ? 'bi-chevron-up' : 'bi-chevron-down'"></i>
      </h5>
      <div v-show="isOpen">
      <hr class="my-1 my-sm-3">
      <div class="d-flex align-items-start">
        <div class="flex-grow-1 min-width-0">
          <p class="card-text my-0 my-sm-1 d-flex align-items-center flex-wrap gap-1">
            <span class="me-auto">
              <span class="d-sm-inline-block d-none">{{$t("result_card.case")}}</span>
              <span class="fw-bold mx-1">{{ algsetStore.caseLabel(result['key']) }}</span>
              <small class="opacity-75" v-if="algsetStore.caseSecondary(result['key'])">({{ algsetStore.caseSecondary(result['key']) }})</small>
              <i
                  class="bi clickable px-1"
                  :title="$t('result_card.add_to_starred') + ' (Alt+A)'"
                  :class="bookmarkIconClass"
                  @click="starClicked"/>
            </span>
            <RepeatSoonButton :caseKey="result['key']"/>
          </p>
          <p v-if="timingParts.length > 0" class="card-text my-0 my-sm-1 small text-muted timing-split">
            {{ timingParts.join(' / ') }}
          </p>
          <CaseNote :caseKey="result['key']"/>
          <div class="form-check mt-1">
            <label
                class="form-check-label"
                :title="$t('result_card.selected_title') + ' (Alt+S)'"
                for="flexCheckDefault">
              <input
                  tabindex="-1" @keydown.space.prevent=""
                  class="form-check-input styled"
                  type="checkbox"
                  id="flexCheckDefault"
                  :disabled="sessionStore.timerState !== TimerState.NOT_RUNNING"
                  v-model="isSelectedCheckboxValue">
              {{$t("result_card.selected")}}
            </label>
          </div>
          <p class="card-text my-0 my-sm-1">
            <SetupAndAlgs :caseKey="result['key']" :maxAmount="3"/>
          </p>
          <p class="d-sm-block d-none card-text my-0 my-sm-1">
            <span class="">{{$t("result_card.scramble")}}&nbsp;</span>
            {{ result["scramble"] }}
          </p>
        </div>
        <div class="cube-picture-col ms-2">
          <CubePicture :scramble="result['scramble']"/>
        </div>
      </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.timing-split {
  font-variant-numeric: tabular-nums;
}
.cube-picture-col {
  flex-shrink: 0;
  min-width: 120px;
}
</style>