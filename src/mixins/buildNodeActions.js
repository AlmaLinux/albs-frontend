/**
 * Logic of the build node actions (drain, enable/disable, manual slot
 * limit) of components/BuildNodeActions.vue.
 *
 * An action is always applied to the node its dialog was opened for: the
 * id and the name of the node are remembered when the dialog opens, and
 * the PATCH request and the dialog titles use them instead of the `node`
 * prop. A table reuses its row components by position unless the rows are
 * keyed, so the prop may start to hold another node while a dialog is
 * open; in that case the dialogs are closed and nothing is sent.
 *
 * The module must stay free of Quasar and of webpack aliases so that the
 * unit tests can run it under plain Node.js: the component provides the
 * notify() method, and `$api` is the axios instance of boot/api.
 */
import {
  capacityLimitHint,
  capacityLimitInfo,
  describeApiError,
  validateCapacityOverride,
} from '../buildNodeUtils.js'

function closedConfirm() {
  return {show: false, title: '', message: '', action: '', onConfirm: () => {}}
}

export const buildNodeActionsMixin = {
  props: {
    node: {type: Object, required: true},
  },
  // active: true when a dialog of the node opens or a request starts,
  // false when all of them are over, for the page to hold its list still
  // meanwhile
  emits: ['updated', 'active'],
  data() {
    return {
      busy: null,
      confirm: closedConfirm(),
      capacityDialog: false,
      capacityValue: null,
      // {id, name} of the node the slot limit dialog was opened for
      capacityTarget: null,
    }
  },
  computed: {
    drainLabel() {
      return this.node.drain ? 'Undrain' : 'Drain'
    },
    drainIcon() {
      return this.node.drain ? 'play_circle' : 'pause_circle'
    },
    drainColor() {
      return this.node.drain ? 'primary' : 'orange-9'
    },
    drainHint() {
      return this.node.drain
        ? 'Let the node take new tasks again'
        : 'Finish the current tasks and take no new ones'
    },
    enabledLabel() {
      return this.node.enabled ? 'Disable' : 'Enable'
    },
    enabledIcon() {
      return this.node.enabled ? 'power_settings_new' : 'power'
    },
    enabledColor() {
      return this.node.enabled ? 'negative' : 'green-8'
    },
    limit() {
      return capacityLimitInfo(this.node)
    },
    capacityHint() {
      return capacityLimitHint(this.node, this.capacityValue)
    },
    capacityTitle() {
      let target = this.capacityTarget || this.node
      return `Slot limit of ${target.name}`
    },
    dialogOpen() {
      return this.confirm.show || this.capacityDialog
    },
    active() {
      return this.dialogOpen || !!this.busy
    },
  },
  watch: {
    active(active) {
      this.$emit('active', active)
    },
    // The component was handed another node (a table row reused for it)
    'node.id'() {
      if (!this.dialogOpen) {
        return
      }
      let name = this.confirm.show
        ? this.confirm.targetName
        : this.capacityTarget && this.capacityTarget.name
      this.confirm = closedConfirm()
      this.capacityDialog = false
      this.capacityTarget = null
      this.notify({
        message:
          `The list of nodes has changed, the dialog of ${name} was ` +
          'closed and nothing was changed.',
        type: 'warning',
        actions: [{label: 'Dismiss', color: 'black', handler: () => {}}],
      })
    },
  },
  beforeUnmount() {
    if (this.active) {
      this.$emit('active', false)
    }
  },
  methods: {
    validateCapacityOverride,
    /* The node an action is meant for, fixed at the moment of the call. */
    actionTarget() {
      return {id: this.node.id, name: this.node.name}
    },
    askConfirmation(target, title, message, action, onConfirm) {
      this.confirm = {
        show: true,
        title,
        message,
        action,
        onConfirm,
        targetName: target.name,
      }
    },
    onDrainClick() {
      let target = this.actionTarget()
      if (this.node.drain) {
        this.patch(target, {drain: false}, 'drain', 'drain is off')
        return
      }
      let running = this.node.active_tasks_count || 0
      this.askConfirmation(
        target,
        `Drain ${target.name}?`,
        `The node will finish its ${running} running task(s) and take ` +
          'no new ones until it is undrained.',
        'Drain',
        () => this.patch(target, {drain: true}, 'drain', 'drain is on')
      )
    },
    onEnabledClick() {
      let target = this.actionTarget()
      if (!this.node.enabled) {
        this.patch(target, {enabled: true}, 'enabled', 'enabled')
        return
      }
      this.askConfirmation(
        target,
        `Disable ${target.name}?`,
        'The node will take no new tasks until it is enabled again.',
        'Disable',
        () => this.patch(target, {enabled: false}, 'enabled', 'disabled')
      )
    },
    openCapacityDialog() {
      this.capacityTarget = this.actionTarget()
      this.capacityValue = this.limit.initial
      this.capacityDialog = true
    },
    saveCapacityOverride() {
      let target = this.capacityTarget
      if (!target) {
        return
      }
      let value = Number(this.capacityValue)
      if (value === 0) {
        this.askConfirmation(
          target,
          `Set the slot limit of ${target.name} to 0?`,
          'With a limit of 0 the node takes no tasks until the limit is ' +
            'changed or reset.',
          'Set to 0',
          () => this.setCapacityOverride(target, 0)
        )
        return
      }
      this.setCapacityOverride(target, value)
    },
    setCapacityOverride(target, value) {
      return this.patch(
        target,
        {capacity_override: value},
        'capacity',
        `slot limit set to ${value}`
      ).then((ok) => {
        if (ok) this.capacityDialog = false
      })
    },
    resetCapacityOverride() {
      let target = this.capacityTarget
      if (!target) {
        return
      }
      return this.patch(
        target,
        {capacity_override: null},
        'capacity-reset',
        'slot limit reset'
      ).then((ok) => {
        if (ok) this.capacityDialog = false
      })
    },
    patch(target, payload, busyKey, doneText) {
      this.busy = busyKey
      return this.$api
        .patch(`/build_nodes/${target.id}`, payload)
        .then((response) => {
          this.$emit('updated', response.data)
          this.notify({
            message: `${target.name}: ${doneText}`,
            type: 'positive',
            actions: [{label: 'Dismiss', color: 'white', handler: () => {}}],
          })
          return true
        })
        .catch((error) => {
          let info = describeApiError(error)
          // 401 and 403 are already reported by the API interceptor
          if (info.kind !== 'forbidden' && info.kind !== 'unauthorized') {
            let reason =
              info.kind === 'not_found'
                ? 'the node was not found (HTTP 404).'
                : info.message
            this.notify({
              message: `Cannot update ${target.name}: ${reason}`,
              type: 'negative',
              timeout: 10000,
              actions: [{label: 'Dismiss', color: 'white', handler: () => {}}],
            })
          }
          return false
        })
        .finally(() => {
          this.busy = null
        })
    },
  },
}
