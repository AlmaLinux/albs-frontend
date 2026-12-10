<template>
  <div class="row items-center no-wrap q-gutter-xs">
    <q-btn
      v-if="compact"
      flat
      round
      dense
      icon="more_vert"
      :loading="busy === 'drain' || busy === 'enabled'"
      :disable="!!busy"
    >
      <q-tooltip>Manage the node</q-tooltip>
      <q-menu auto-close>
        <q-list dense style="min-width: 190px">
          <q-item clickable @click="onDrainClick">
            <q-item-section avatar>
              <q-icon :name="drainIcon" :color="drainColor" />
            </q-item-section>
            <q-item-section>{{ drainLabel }}</q-item-section>
          </q-item>
          <q-item clickable @click="onEnabledClick">
            <q-item-section avatar>
              <q-icon :name="enabledIcon" :color="enabledColor" />
            </q-item-section>
            <q-item-section>{{ enabledLabel }}</q-item-section>
          </q-item>
          <q-item clickable @click="openCapacityDialog">
            <q-item-section avatar>
              <q-icon name="tune" color="primary" />
            </q-item-section>
            <q-item-section>Slot limit…</q-item-section>
          </q-item>
        </q-list>
      </q-menu>
    </q-btn>
    <template v-else>
      <q-btn
        outline
        no-caps
        :color="drainColor"
        :icon="drainIcon"
        :label="drainLabel"
        :loading="busy === 'drain'"
        :disable="!!busy"
        @click="onDrainClick"
      >
        <q-tooltip>{{ drainHint }}</q-tooltip>
      </q-btn>
      <q-btn
        outline
        no-caps
        :color="enabledColor"
        :icon="enabledIcon"
        :label="enabledLabel"
        :loading="busy === 'enabled'"
        :disable="!!busy"
        @click="onEnabledClick"
      />
      <q-btn
        outline
        no-caps
        color="primary"
        icon="tune"
        label="Slot limit"
        :disable="!!busy"
        @click="openCapacityDialog"
      >
        <q-tooltip>Set or reset the manual slot limit</q-tooltip>
      </q-btn>
    </template>

    <q-dialog v-model="confirm.show">
      <q-card style="min-width: 380px; max-width: 520px">
        <q-card-section>
          <div class="text-h6">{{ confirm.title }}</div>
        </q-card-section>
        <q-card-section class="q-pt-none">{{ confirm.message }}</q-card-section>
        <q-card-actions align="right">
          <q-btn flat no-caps label="Cancel" v-close-popup />
          <q-btn
            flat
            no-caps
            color="negative"
            :label="confirm.action"
            v-close-popup
            @click="confirm.onConfirm()"
          />
        </q-card-actions>
      </q-card>
    </q-dialog>

    <q-dialog v-model="capacityDialog">
      <q-card style="min-width: 380px; max-width: 520px">
        <q-form @submit="saveCapacityOverride">
          <q-card-section>
            <div class="text-h6">{{ capacityTitle }}</div>
            <div class="text-caption text-grey-8">
              {{ limit.description }}
              <span v-if="limit.hasOverride">
                The current manual limit is {{ node.capacity_override }}.
              </span>
            </div>
          </q-card-section>
          <q-card-section class="q-pt-none">
            <q-input
              v-model="capacityValue"
              type="number"
              min="0"
              :max="limit.max === null ? undefined : limit.max"
              step="1"
              label="Manual slot limit"
              autofocus
              :hint="capacityHint"
              :rules="[(value) => validateCapacityOverride(value, limit.max)]"
            />
          </q-card-section>
          <q-card-actions align="right">
            <q-btn flat no-caps label="Cancel" v-close-popup />
            <q-btn
              v-if="limit.hasOverride"
              flat
              no-caps
              color="orange-9"
              :label="`Reset to ${limit.resetTo}`"
              :loading="busy === 'capacity-reset'"
              :disable="!!busy"
              @click="resetCapacityOverride"
            />
            <q-btn
              flat
              no-caps
              color="primary"
              label="Save"
              type="submit"
              :loading="busy === 'capacity'"
              :disable="!!busy"
            />
          </q-card-actions>
        </q-form>
      </q-card>
    </q-dialog>
  </div>
</template>

<script>
  import {defineComponent} from 'vue'
  import {Notify} from 'quasar'
  import {buildNodeActionsMixin} from '../mixins/buildNodeActions'

  export default defineComponent({
    name: 'BuildNodeActions',
    // the logic lives in the mixin, where the unit tests can reach it
    mixins: [buildNodeActionsMixin],
    props: {
      // a single menu button for table rows
      compact: {type: Boolean, default: false},
    },
    methods: {
      notify(options) {
        Notify.create(options)
      },
    },
  })
</script>
