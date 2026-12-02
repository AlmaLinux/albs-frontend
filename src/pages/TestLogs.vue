<template>
  <div class="row no-wrap no-scroll q-pa-md">
    <table class="q-table horizontal-separator full-width col-lg-12 col-xl-10">
      <thead>
        <tr>
          <td colspan="2">
            <q-input placeholder="Search" v-model="search" debounce="300">
              <template v-slot:append>
                <q-icon name="search" />
              </template>
            </q-input>
          </td>
          <td>
            <q-select
              v-model="statusFilter"
              label="Status filter"
              radio
              :options="testsStatusFilterLabels"
            />
          </td>
        </tr>
      </thead>
      <tbody v-for="test in tests" :key="test.id">
        <tr
          v-if="test.component"
          class="bg-grey-2"
          :id="`test-logs-component-${test.id}`"
        >
          <td width="1px">
            <q-icon name="science" color="blue-grey-7" size="1.5rem">
              <q-tooltip>
                tmt tests of the source package from {{ test.component.repo }}
              </q-tooltip>
            </q-icon>
          </td>
          <td colspan="3" class="text-blue-grey-7">
            <strong>
              <a
                v-if="test.component.commitUrl"
                :href="test.component.commitUrl"
                target="_blank"
                class="text-tertiary"
              >
                {{ test.component.title }}
                <q-tooltip>{{ test.component.commit }}</q-tooltip>
              </a>
              <span v-else>{{ test.component.title }}</span>
            </strong>
            <span class="q-ml-sm text-grey-7">
              {{ test.full_package_name }}
            </span>
            <a
              v-if="test.configUrl"
              :href="test.configUrl"
              target="_blank"
              class="q-ml-sm text-tertiary"
            >
              alts.yaml
              <q-tooltip>The tests config the results were judged by</q-tooltip>
            </a>
          </td>
          <td class="text-center">
            <q-chip
              :color="test.componentStatus.color"
              text-color="white"
              dense
              class="text-weight-bolder text-capitalize"
              square
            >
              {{ test.componentStatus.text }}
              <q-tooltip v-if="test.componentStatus.tooltip">
                {{ test.componentStatus.tooltip }}
              </q-tooltip>
            </q-chip>
          </td>
        </tr>
        <tr v-else class="bg-grey-2">
          <td width="1px"></td>
          <td colspan="3" class="text-blue-grey-7">
            <strong>
              <span>
                {{ test.full_package_name }}
              </span>
            </strong>
          </td>
          <td class="text-center">
            <q-chip
              v-if="test.status === cancelledStatus"
              color="warning"
              text-color="white"
              dense
              class="text-weight-bolder"
              square
            >
              Cancelled
            </q-chip>
            <span v-else> Status </span>
          </td>
        </tr>
        <template v-if="test.running">
          <tr>
            <td colspan="4" class="text-center text-blue-7">
              <h6>Test is still running</h6>
            </td>
          </tr>
        </template>
        <template v-else>
          <tr v-if="test.alts_log">
            <td width="1px">
              <q-icon
                class="cursor-pointer"
                @click="onView(test.alts_log)"
                color="grey"
                name="article"
                size="1.5rem"
              >
                <q-tooltip> Show log </q-tooltip>
              </q-icon>
            </td>
            <td :colspan="!search ? 2 : 3">
              <strong>
                {{ test.alts_log.short_name }}
              </strong>
            </td>
            <td></td>
            <td class="text-center" width="15%"></td>
          </tr>
          <template
            v-for="log in testsStatusFilter(
              testsFilter(test.result, search),
              statusFilter
            )"
            :key="log"
          >
            <tr>
              <td width="1px">
                <q-icon
                  v-if="log.name"
                  class="cursor-pointer"
                  @click="onView(log)"
                  color="grey"
                  name="article"
                  size="1.5rem"
                >
                  <q-tooltip> Show log </q-tooltip>
                </q-icon>
              </td>
              <td :colspan="log.tap && !search ? 2 : 3">
                <strong>
                  {{ log.short_name }}
                </strong>
                <div
                  v-if="log.expectedFailure"
                  class="text-caption text-grey-8"
                >
                  Expected to fail by alts.yaml<span
                    v-if="log.expectedFailure.reason"
                    >: {{ log.expectedFailure.reason }}</span
                  >
                </div>
              </td>
              <td
                v-if="log.tap && !search"
                class="text-right q-gutter-xs"
                style="padding: 0.3rem 0.7rem"
              >
                <q-btn
                  color="grey"
                  :flat="log.tapFilter != 'total'"
                  @click="log.tapFilter = 'total'"
                  small
                >
                  {{ log.tap.total.length }}
                  <q-tooltip anchor="bottom middle" self="top middle">
                    Total
                  </q-tooltip>
                </q-btn>
                <q-btn
                  color="negative"
                  :flat="log.tapFilter != 'failed'"
                  @click="log.tapFilter = 'failed'"
                  small
                >
                  {{ log.tap.failed.length }}
                  <q-tooltip anchor="bottom middle" self="top middle">
                    Failed
                  </q-tooltip>
                </q-btn>
                <q-btn
                  color="green"
                  :flat="log.tapFilter != 'done'"
                  @click="log.tapFilter = 'done'"
                  small
                >
                  {{ log.tap.done.length }}
                  <q-tooltip anchor="bottom middle" self="top middle">
                    Done
                  </q-tooltip>
                </q-btn>
                <q-btn
                  color="primary"
                  :flat="log.tapFilter != 'todo'"
                  @click="log.tapFilter = 'todo'"
                  small
                >
                  {{ log.tap.todo.length }}
                  <q-tooltip anchor="bottom middle" self="top middle">
                    ToDo
                  </q-tooltip>
                </q-btn>
                <q-btn
                  color="warning"
                  :flat="log.tapFilter != 'skipped'"
                  @click="log.tapFilter = 'skipped'"
                  small
                >
                  {{ log.tap.skipped.length }}
                  <q-tooltip anchor="bottom middle" self="top middle">
                    Skipped
                  </q-tooltip>
                </q-btn>
              </td>
              <td class="text-center" width="15%">
                <q-chip
                  :color="
                    log.expectedFailure
                      ? 'amber-9'
                      : log.skipped
                        ? 'warning'
                        : log.success
                          ? 'green'
                          : 'negative'
                  "
                  text-color="white"
                  dense
                  class="text-weight-bolder text-capitalize"
                  square
                >
                  {{
                    log.expectedFailure
                      ? 'expected fail'
                      : log.skipped
                        ? 'skipped'
                        : log.success
                          ? 'done'
                          : 'failed'
                  }}
                </q-chip>
              </td>
            </tr>
            <template v-if="log.tap">
              <tr v-for="tap in tapFilter(log, search)" :key="tap.test_name">
                <td
                  colspan="4"
                  style="padding-left: 3rem; word-break: break-all"
                >
                  {{ tap.test_name }}
                </td>
                <td class="text-center">
                  <q-chip
                    :color="testTapStatus.color[tap.status]"
                    text-color="white"
                    dense
                    class="text-weight-bolder text-capitalize"
                    square
                  >
                    {{ testTapStatus.text[tap.status] }}
                  </q-chip>
                </td>
              </tr>
            </template>
          </template>
          <tmt-results
            v-if="test.tmt"
            :tmt="test.tmt"
            :search="search"
            :status="statusFilter.value"
            @view-log="onView"
          />
          <tr v-else-if="test.component && test.noResults">
            <td colspan="5" class="text-center text-grey-7">No tmt results</td>
          </tr>
        </template>
      </tbody>
      <tbody v-if="!tests || tests.length == 0">
        <tr>
          <td colspan="4" class="text-center text-blue-7">
            <h6>Nothing here yet</h6>
          </td>
        </tr>
      </tbody>
    </table>
  </div>

  <log-view ref="openLogView" :logText="logText" />
</template>

<script>
  import axios from 'axios'
  import {defineComponent} from 'vue'
  import {TestStatus, TestTapStatus} from '../constants.js'
  import logView from 'components/LogView.vue'
  import TmtResults from 'components/TmtResults.vue'
  import {
    TMT_STAGE,
    componentTaskStatus,
    configWebUrl,
    describeComponentTask,
    isComponentTestTask,
    parseTmtResult,
  } from '../packageTests.js'
  import {Loading} from 'quasar'

  export default defineComponent({
    data() {
      return {
        logText: '',
        selectedLog: null,
        tests: [],
        taps: null,
        testTapStatus: TestTapStatus,
        cancelledStatus: TestStatus.CANCELLED,
        testsStatusFilterLabels: [
          {label: 'All', value: 'all'},
          {label: 'Done', value: true},
          {label: 'Fail', value: false},
        ],
        statusFilter: {label: 'All', value: 'all'},
        search: '',
        test_options: [
          'initialize_terraform',
          'start_environment',
          'initial_provision',
          'system_info',
          'install_package',
          'tests',
          'package_integrity_tests',
          'third_party',
          TMT_STAGE,
          'uninstall_package',
          'stop_environment',
        ],
      }
    },
    props: {
      taskId: String,
      buildId: String,
    },
    created() {
      this.loadLogsList()
    },
    methods: {
      filterLogs(regex) {
        return this.logs.filter((artifact) => regex.test(artifact.name))
      },
      getTaps(id, tap_name) {
        let tap_results = this.taps.filter(
          (tap) => tap.id === id && tap.log_name.includes(tap_name)
        )[0]
        if (!tap_results)
          return {
            total: [],
            failed: [],
            done: [],
            todo: [],
            skipped: [],
          }
        tap_results = tap_results.tap_results
        return {
          total: tap_results,
          failed: tap_results.filter(
            (res) => res.status === TestTapStatus.FAILED
          ),
          done: tap_results.filter((res) => res.status === TestTapStatus.DONE),
          todo: tap_results.filter((res) => res.status === TestTapStatus.TODO),
          skipped: tap_results.filter(
            (res) => res.status === TestTapStatus.SKIPPED
          ),
        }
      },
      loadLogsList() {
        Loading.show()
        this.$api.get(`/tests/${this.taskId}/latest`).then((response) => {
          this.$api.get(`/tests/${this.taskId}/logs`).then((logs) => {
            Loading.hide()
            this.taps = logs.data
            response.data.forEach((test) => {
              let parsed_test = {
                id: test.id,
                full_package_name: `${test.package_name}-${test.package_version}-${test.package_release}`,
                status: test.status,
                revision: test.revision,
                result: [],
              }
              const component = isComponentTestTask(test)
              if (component) {
                parsed_test.tmt = parseTmtResult(test)
                parsed_test.component = describeComponentTask(test)
                parsed_test.configUrl =
                  parsed_test.tmt?.configUrl ||
                  configWebUrl(
                    parsed_test.component.url,
                    parsed_test.component.commit
                  )
                parsed_test.componentStatus = componentTaskStatus(
                  test,
                  parsed_test.tmt
                )
              }
              if (parsed_test.status < TestStatus.COMPLETED) {
                parsed_test.running = true
                this.tests.push(parsed_test)
                return
              }
              const result = test.alts_response?.result ?? {}
              const resultLogs = result.logs ?? []
              parsed_test.noResults = component && !result.logs

              const alts_log = resultLogs.find((log) =>
                log.name.includes('alts')
              )
              if (alts_log) {
                parsed_test.alts_log = {
                  short_name: 'alts_logs',
                  name: alts_log.name,
                }
              }
              const stages = this.test_options.filter((opt) => result[opt])
              // Component skips are shown with the tmt results
              if (!component && stages.length) {
                for (const testName of result.skipped_tests ?? []) {
                  parsed_test.result.push({
                    skipped: true,
                    name: 'Skipped test',
                    short_name: testName,
                  })
                }
              }
              stages.forEach((opt) => {
                const stage = result[opt]
                if (['tests', 'third_party'].includes(opt)) {
                  for (const item in stage) {
                    const res = {
                      success: stage[item].success,
                      short_name: item,
                    }
                    if (opt === 'tests') {
                      res.tapFilter = 'failed'
                      res.tap = this.getTaps(test.id, item)
                    }
                    const log = resultLogs.find((log) =>
                      log.name.includes(item)
                    )
                    if (log) {
                      res.name = log.name
                    }
                    parsed_test.result.push(res)
                  }
                } else {
                  const expectedFailure =
                    opt === TMT_STAGE
                      ? parsed_test.tmt?.stageExpectedFailure
                      : null
                  const res = {
                    success: expectedFailure ? true : stage.success,
                    short_name: opt,
                    expectedFailure,
                  }
                  const log = resultLogs.find((log) => log.name.includes(opt))
                  if (log) {
                    res.name = log.name
                  }
                  parsed_test.result.push(res)
                }
              })
              parsed_test.result.sort((a, b) => {
                return (
                  this.test_options.indexOf(a.short_name) -
                  this.test_options.indexOf(b.short_name)
                )
              })
              this.tests.push(parsed_test)
            })
          })
        })
      },
      testsStatusFilter(tests, status) {
        if (status.value === 'all') return tests

        return tests.filter((test) => test.success === status.value)
      },
      testsFilter(tests, searchQuery) {
        let re = new RegExp(searchQuery, 'i')
        return tests.filter((test) => {
          if (test.tap) {
            let tap = test.tap.total.filter((tap) => tap.test_name.match(re))
            if (tap.length) return tap
          }
          return test.short_name.match(re)
        })
      },
      tapFilter(log, searchQuery) {
        let re = new RegExp(searchQuery, 'i')
        if (searchQuery) {
          return log.tap.total.filter((tap) => tap.test_name.match(re))
        } else {
          return log.tap[log.tapFilter]
        }
      },
      onView(log) {
        if (log.text !== undefined) {
          // A tmt test without a log file: what ALTS put in the result
          this.logText = log.text
          this.$refs.openLogView.open()
        } else if (log.name === 'Skipped test') {
          this.logText =
            'This test was marked to be skipped specifically for this project and platform'
          this.$refs.openLogView.open()
        } else {
          let logUrl = `${window.origin}/pulp/content/test_logs/build-${this.buildId}-test_log/${log.name}`
          this.selectedLog = log.name
          axios.get(logUrl).then((response) => {
            this.logText = response.data
            this.$refs.openLogView.open()
          })
        }
      },
    },
    components: {
      logView,
      TmtResults,
    },
  })
</script>
