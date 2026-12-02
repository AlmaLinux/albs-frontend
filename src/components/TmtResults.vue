<template>
  <!-- Rows of the test logs table, in the look of the ALTS stages and the
       TAP results of the package tests -->
  <template v-if="status === 'all'">
    <tr v-for="notice in notices" :key="notice.text" :id="notice.id">
      <td width="1px">
        <q-icon :name="notice.icon" :color="notice.color" size="1.5rem" />
      </td>
      <td colspan="4" :class="`text-${notice.color}`">
        {{ notice.text }}
      </td>
    </tr>
  </template>

  <template v-for="plan in visiblePlans" :key="plan.name">
    <tr :id="`tmt-plan-${plan.name}`">
      <td width="1px">
        <q-icon
          v-if="tmt.stageLogName"
          class="cursor-pointer"
          @click="$emit('view-log', {name: tmt.stageLogName})"
          color="grey"
          name="article"
          size="1.5rem"
        >
          <q-tooltip> Show tmt log </q-tooltip>
        </q-icon>
      </td>
      <td :colspan="!search ? 2 : 3">
        <strong>{{ plan.name }}</strong>
        <div v-if="plan.error" class="text-caption text-negative">
          {{ plan.error }}
        </div>
      </td>
      <td
        v-if="!search"
        class="text-right q-gutter-xs"
        style="padding: 0.3rem 0.7rem"
      >
        <q-btn
          v-for="filter in planFilters"
          :key="filter.key"
          :color="filter.color"
          :flat="planFilter(plan) != filter.key"
          @click="filters[plan.name] = filter.key"
          small
        >
          {{ groups(plan)[filter.key].length }}
          <q-tooltip anchor="bottom middle" self="top middle">
            {{ filter.label }}
          </q-tooltip>
        </q-btn>
      </td>
      <td class="text-center" width="15%">
        <q-chip
          :color="planStatus(plan).color"
          text-color="white"
          dense
          class="text-weight-bolder text-capitalize"
          square
        >
          {{ planStatus(plan).text }}
          <q-tooltip v-if="planStatus(plan).tooltip">
            {{ planStatus(plan).tooltip }}
          </q-tooltip>
        </q-chip>
      </td>
    </tr>
    <tr v-for="test in planTests(plan)" :key="test.key">
      <td colspan="4" style="padding-left: 3rem; word-break: break-all">
        <span class="cursor-pointer" @click="viewLog(test)">
          {{ test.name }}
          <q-tooltip> Show log </q-tooltip>
        </span>
        <span v-if="test.duration" class="q-ml-sm text-grey-7">
          {{ test.duration }}
        </span>
        <div v-if="test.expectedFailure" class="text-caption text-grey-8">
          Expected to fail by alts.yaml<span v-if="test.expectedReason"
            >: {{ test.expectedReason }}</span
          >
        </div>
        <div v-else-if="test.note" class="text-caption text-grey-7">
          {{ test.note }}
        </div>
      </td>
      <td class="text-center">
        <q-chip
          :color="test.expectedFailure ? 'amber-9' : outcomeColor(test.outcome)"
          text-color="white"
          dense
          class="text-weight-bolder text-capitalize"
          square
        >
          {{ test.expectedFailure ? 'expected fail' : test.outcome }}
          <q-tooltip v-if="test.expectedFailure">
            {{ test.outcome }}, as alts.yaml expects: it does not fail the tests
          </q-tooltip>
          <q-tooltip v-else-if="test.unexpectedPass">
            alts.yaml expects this test to fail, the rule may be obsolete
          </q-tooltip>
        </q-chip>
        <q-icon
          v-if="test.unexpectedPass"
          name="help_outline"
          color="amber-9"
          size="1.2rem"
        >
          <q-tooltip>
            Unexpected pass: alts.yaml expects this test to fail, the rule may
            be obsolete
          </q-tooltip>
        </q-icon>
      </td>
    </tr>
  </template>

  <template v-if="status === 'all'">
    <tr v-for="test in visibleSkipped" :key="test.key">
      <td width="1px">
        <q-icon
          class="cursor-pointer"
          @click="viewSkipped(test)"
          color="grey"
          name="article"
          size="1.5rem"
        >
          <q-tooltip> Show log </q-tooltip>
        </q-icon>
      </td>
      <td colspan="3">
        <strong>{{ test.name }}</strong>
      </td>
      <td class="text-center" width="15%">
        <q-chip
          :color="test.byConfig ? 'warning' : outcomeColor('skip')"
          text-color="white"
          dense
          class="text-weight-bolder text-capitalize"
          square
        >
          {{ test.byConfig ? 'skipped' : 'skip' }}
          <q-tooltip>
            {{
              test.byConfig
                ? `Not run, skipped by alts.yaml${test.reason ? ': ' + test.reason : ''}`
                : 'Skipped by tmt'
            }}
          </q-tooltip>
        </q-chip>
      </td>
    </tr>
    <tr v-for="plan in visibleExcluded" :key="plan.name">
      <td width="1px"></td>
      <td colspan="3">
        <strong>{{ plan.name }}</strong>
        <span v-if="plan.reason" class="q-ml-sm text-grey-7">
          {{ plan.reason }}
        </span>
      </td>
      <td class="text-center" width="15%">
        <q-chip
          color="grey-6"
          text-color="white"
          dense
          class="text-weight-bolder text-capitalize"
          square
        >
          not run
          <q-tooltip>The plan is excluded from the run</q-tooltip>
        </q-chip>
      </td>
    </tr>
  </template>
</template>

<script>
  import {defineComponent} from 'vue'
  import {
    TMT_PLAN_FILTERS,
    TmtOutcomeColor,
    planStatus,
    planTestGroups,
    tmtTestMatchesStatus,
  } from '../packageTests.js'

  export default defineComponent({
    name: 'TmtResults',
    props: {
      // parseTmtResult() of the component test task
      tmt: {type: Object, required: true},
      search: {type: String, default: ''},
      // 'all', true (passed) or false (failed), as on the test logs page
      status: {type: [String, Boolean], default: 'all'},
    },
    emits: ['view-log'],
    data() {
      return {
        planFilters: TMT_PLAN_FILTERS,
        // The counter chosen for each plan; the failed tests are shown
        // first, as for the TAP results
        filters: {},
      }
    },
    computed: {
      // A failed plan or tmt stage shows as its row does, as for the
      // package tests; only what no row tells is noted
      notices() {
        const notices = []
        if (this.tmt.configError) {
          notices.push({
            icon: 'error',
            color: 'negative',
            text: `The tests config (alts.yaml) could not be used: ${this.tmt.configError}`,
          })
        }
        return notices
      },
      visiblePlans() {
        return this.tmt.plans.filter((plan) => {
          const passed = planStatus(plan).text !== 'failed'
          if (this.status !== 'all' && passed !== this.status) {
            return false
          }
          if (!this.search) return true
          return (
            this.matchesSearch(plan.name) ||
            plan.tests.some((test) => this.matchesSearch(test.name))
          )
        })
      },
      visibleSkipped() {
        return this.tmt.skipped.filter((test) => this.matchesSearch(test.name))
      },
      visibleExcluded() {
        return this.tmt.excludedPlans.filter((plan) =>
          this.matchesSearch(plan.name)
        )
      },
    },
    methods: {
      planStatus,
      groups(plan) {
        return planTestGroups(plan)
      },
      planFilter(plan) {
        return this.filters[plan.name] || 'failed'
      },
      planTests(plan) {
        const tests = this.search
          ? plan.tests.filter((test) => this.matchesSearch(test.name))
          : this.groups(plan)[this.planFilter(plan)]
        return tests.filter((test) => tmtTestMatchesStatus(test, this.status))
      },
      outcomeColor(outcome) {
        return TmtOutcomeColor[outcome] || 'grey-8'
      },
      matchesSearch(name) {
        if (!this.search) return true
        try {
          return new RegExp(this.search, 'i').test(name)
        } catch (error) {
          return name.toLowerCase().includes(this.search.toLowerCase())
        }
      },
      viewLog(test) {
        if (test.logName) {
          this.$emit('view-log', {name: test.logName})
        } else {
          this.$emit('view-log', {text: test.output || 'No log for this test'})
        }
      },
      viewSkipped(test) {
        this.$emit('view-log', {
          text: test.byConfig
            ? 'This test was skipped by the tests config (alts.yaml) of the ' +
              `package${test.reason ? ': ' + test.reason : ''}`
            : 'tmt skipped this test, see the log of tmt_tests',
        })
      },
    },
  })
</script>
