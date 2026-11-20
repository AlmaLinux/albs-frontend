import assert from 'node:assert/strict'
import {describe, it} from 'node:test'

import {createRenderer, h, nextTick, ref} from 'vue'

import {buildNodeActionsMixin} from '../src/mixins/buildNodeActions.js'

// A renderer with no DOM: the tests need the component instances and the
// way Vue reuses them, not their output.
function makeNode(type) {
  return {type, children: [], parent: null}
}

function removeNode(el) {
  if (el.parent) {
    el.parent.children.splice(el.parent.children.indexOf(el), 1)
    el.parent = null
  }
}

const {createApp} = createRenderer({
  insert(el, parent, anchor) {
    removeNode(el)
    el.parent = parent
    let index = anchor ? parent.children.indexOf(anchor) : -1
    if (index < 0) {
      parent.children.push(el)
    } else {
      parent.children.splice(index, 0, el)
    }
  },
  remove: removeNode,
  createElement: makeNode,
  createText: () => makeNode('#text'),
  createComment: () => makeNode('#comment'),
  setText() {},
  setElementText() {},
  parentNode: (el) => el.parent,
  nextSibling(el) {
    let siblings = el.parent.children
    return siblings[siblings.indexOf(el) + 1] || null
  },
  patchProp() {},
})

const NODE_A = {id: 1, name: 'node-A', enabled: true, drain: false}
const NODE_B = {id: 2, name: 'node-B', enabled: true, drain: false}

/*
 * Mounts one actions component per node the way QTable renders the rows
 * of its "body" slot: a list of unkeyed fragments patched by position.
 * `keyed` adds the row key of pages/BuildNodes.vue.
 */
function mountTable(nodes, {keyed = false, patch} = {}) {
  let calls = []
  let notifications = []
  let events = []
  let instances = []
  let rows = ref(nodes)
  let Actions = {
    mixins: [buildNodeActionsMixin],
    created() {
      instances.push(this)
    },
    methods: {
      notify(options) {
        notifications.push(options)
      },
    },
    render: () => null,
  }
  let Row = {
    props: {node: Object},
    render() {
      return h('tr', [
        h(Actions, {
          node: this.node,
          onActive: (active) => events.push([this.node.name, active]),
        }),
      ])
    },
  }
  let app = createApp({
    render: () =>
      h(
        'tbody',
        rows.value.map((node) => [
          h(Row, {node, key: keyed ? `node-${node.id}` : undefined}),
        ])
      ),
  })
  app.config.globalProperties.$api = {
    patch(url, payload) {
      calls.push({url, payload})
      return patch ? patch(url, payload) : Promise.resolve({data: {}})
    },
  }
  app.mount(makeNode('root'))
  return {rows, calls, notifications, events, instances, app}
}

describe('build node actions keep their node', () => {
  it('drains the node the dialog was opened for after the rows swap', async () => {
    let table = mountTable([NODE_A, NODE_B])
    let actions = table.instances[0]
    actions.onDrainClick()
    assert.equal(actions.confirm.title, 'Drain node-A?')
    // what the "Drain" button of the open dialog is bound to
    let confirm = actions.confirm.onConfirm

    // an auto-refresh changes the order of the rows
    table.rows.value = [NODE_B, NODE_A]
    await nextTick()
    // the row component is reused by position and now holds node-B
    assert.equal(actions.node.name, 'node-B')

    await confirm()
    assert.deepEqual(table.calls, [
      {url: '/build_nodes/1', payload: {drain: true}},
    ])
    assert.match(table.notifications.at(-1).message, /^node-A: drain is on/)
  })

  it('disables the node the dialog was opened for', async () => {
    let table = mountTable([NODE_A, NODE_B])
    let actions = table.instances[0]
    actions.onEnabledClick()
    assert.equal(actions.confirm.title, 'Disable node-A?')
    let confirm = actions.confirm.onConfirm
    table.rows.value = [NODE_B, NODE_A]
    await nextTick()
    await confirm()
    assert.deepEqual(table.calls, [
      {url: '/build_nodes/1', payload: {enabled: false}},
    ])
  })

  it('closes the dialogs when the component gets another node', async () => {
    let table = mountTable([NODE_A, NODE_B])
    let actions = table.instances[0]
    actions.onDrainClick()
    table.rows.value = [NODE_B, NODE_A]
    await nextTick()
    assert.equal(actions.confirm.show, false)
    assert.equal(table.notifications.length, 1)
    assert.equal(table.notifications[0].type, 'warning')
    assert.match(table.notifications[0].message, /dialog of node-A was closed/)
    assert.deepEqual(table.calls, [])
  })

  it('closes the slot limit dialog instead of switching the node', async () => {
    let table = mountTable([
      {...NODE_A, capacity: 4, effective_capacity: 4},
      {...NODE_B, capacity: 8, effective_capacity: 8},
    ])
    let actions = table.instances[0]
    actions.openCapacityDialog()
    assert.equal(actions.capacityTitle, 'Slot limit of node-A')
    assert.equal(actions.capacityValue, 4)

    table.rows.value = [table.rows.value[1], table.rows.value[0]]
    await nextTick()
    assert.equal(actions.capacityDialog, false)
    assert.match(table.notifications[0].message, /dialog of node-A was closed/)
    // a click that still gets through changes nothing
    actions.saveCapacityOverride()
    actions.resetCapacityOverride()
    assert.deepEqual(table.calls, [])
  })

  it('saves and resets the limit of the node of the dialog', async () => {
    let node = {...NODE_A, capacity: 4, effective_capacity: 4}
    let table = mountTable([node])
    let actions = table.instances[0]
    actions.openCapacityDialog()
    actions.capacityValue = '2'
    actions.saveCapacityOverride()
    await nextTick()
    actions.openCapacityDialog()
    await actions.resetCapacityOverride()
    assert.deepEqual(table.calls, [
      {url: '/build_nodes/1', payload: {capacity_override: 2}},
      {url: '/build_nodes/1', payload: {capacity_override: null}},
    ])
    assert.equal(actions.capacityDialog, false)
  })

  it('asks again before a limit of 0 and keeps the node', async () => {
    let table = mountTable([{...NODE_A, capacity: 4, effective_capacity: 4}])
    let actions = table.instances[0]
    actions.openCapacityDialog()
    actions.capacityValue = '0'
    actions.saveCapacityOverride()
    assert.deepEqual(table.calls, [])
    assert.equal(actions.confirm.title, 'Set the slot limit of node-A to 0?')
    await actions.confirm.onConfirm()
    assert.deepEqual(table.calls, [
      {url: '/build_nodes/1', payload: {capacity_override: 0}},
    ])
  })

  it('keeps the dialog on its node when the rows are keyed', async () => {
    let table = mountTable([NODE_A, NODE_B], {keyed: true})
    let actions = table.instances[0]
    actions.onDrainClick()
    let confirm = actions.confirm.onConfirm
    table.rows.value = [NODE_B, NODE_A]
    await nextTick()
    // the component of the old first row is not handed node-B
    assert.equal(actions.node.name, 'node-A')
    assert.deepEqual(table.notifications, [])
    await confirm()
    assert.deepEqual(table.calls, [
      {url: '/build_nodes/1', payload: {drain: true}},
    ])
  })

  it('tells the page while a dialog or a request is active', async () => {
    let finish
    let table = mountTable([NODE_A], {
      patch: () => new Promise((resolve) => (finish = resolve)),
    })
    let actions = table.instances[0]
    actions.onDrainClick()
    await nextTick()
    assert.deepEqual(table.events, [['node-A', true]])
    // the confirmation closes the dialog and starts the request at once
    actions.confirm.show = false
    let request = actions.confirm.onConfirm()
    await nextTick()
    assert.deepEqual(table.events, [['node-A', true]])
    finish({data: {}})
    await request
    await nextTick()
    assert.deepEqual(table.events, [
      ['node-A', true],
      ['node-A', false],
    ])
  })

  it('names the node in the error of a node that has gone', async () => {
    let table = mountTable([NODE_A, NODE_B], {
      patch: () => Promise.reject({response: {status: 404, data: {}}}),
    })
    let actions = table.instances[0]
    actions.onDrainClick()
    await actions.confirm.onConfirm()
    assert.equal(
      table.notifications[0].message,
      'Cannot update node-A: the node was not found (HTTP 404).'
    )
    assert.equal(actions.busy, null)
  })
})
