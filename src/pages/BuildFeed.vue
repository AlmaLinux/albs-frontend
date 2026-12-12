<template>
  <q-page class="q-px-lg q-pt-lg">
    <div>
      <BuildFeedItem
        v-for="build in builds"
        :key="build._id"
        :build="build"
        :loading="loading"
        :selected="isSelected(build)"
        :selectable="selectionMode"
        style="margin-top: 1vw"
        @sign="onSign"
        @toggleSelect="toggleSelect"
      />
    </div>
    <div class="q-pa-lg flex flex-center">
      <q-pagination
        input
        :max="totalPages"
        v-model="currentPage"
        :disable="loading"
        id="bfe-qp-pagination"
      />
    </div>
    <q-page-sticky
      v-if="userAuthenticated()"
      position="bottom-right"
      :offset="[18, 18]"
    >
      <q-btn
        v-if="!selectionMode"
        no-caps
        color="primary"
        icon="playlist_add_check"
        label="Select for release"
        class="shadow-4"
        id="bfe-qb-selection-mode"
        @click="selectionMode = true"
      >
        <q-tooltip>
          Pick the builds to release, then go to the release form
        </q-tooltip>
      </q-btn>
      <div
        v-else
        class="row items-center q-gutter-sm q-pa-sm bg-white shadow-4 rounded-borders"
      >
        <span class="text-grey-8">
          {{ selectedBuilds.length }} build(s) selected
        </span>
        <q-btn
          flat
          dense
          no-caps
          color="grey-8"
          icon="close"
          label="Cancel"
          id="bfe-qb-cancel-selection"
          @click="cancelSelection()"
        />
        <q-btn
          no-caps
          color="primary"
          icon="cloud_upload"
          label="Create release"
          :disable="!selectedBuilds.length"
          id="bfe-qb-create-release"
          @click="toNewRelease()"
        />
      </div>
    </q-page-sticky>
    <sign-build-dialog ref="signBuildDialog" @signed="onBuildSigned" />
  </q-page>
</template>

<script>
  import {defineComponent, markRaw, ref} from 'vue'
  import BuildFeedItem from 'components/BuildFeedItem.vue'
  import SignBuildDialog from 'components/SignBuildDialog.vue'
  import {Loading} from 'quasar'
  import {BuildStatus, SignStatus, TestStatus} from 'src/constants'
  import {buildTaskTmtStatus} from 'src/packageTests'
  import {isEqual} from 'lodash'

  export default defineComponent({
    name: 'BuildFeed',
    data() {
      return {
        builds: [],
        totalPages: ref(1),
        loading: false,
        // Turned on by the "Select for release" button: only then the feed
        // items show their selection checkbox.
        selectionMode: false,
        // Builds picked for a release, kept across pagination so that a
        // release can be assembled from builds shown on different pages.
        selectedBuilds: [],
        // query of the request in flight, see loadFeedPage()
        pendingQuery: null,
      }
    },
    created() {
      this.updateFilter()
      this.loadFeedPage()
      this.checkAuthorize()
    },
    computed: {
      buildFeedQuery() {
        return this.$store.getters['buildsFeed/buildFeedQuery']
      },
      currentPage: {
        get() {
          return this.$store.state.buildsFeed.pageNumber
        },
        set(value) {
          this.loading = true
          this.$store.commit('buildsFeed/setPageNumber', value)
        },
      },
    },
    watch: {
      buildFeedQuery() {
        this.loadFeedPage()
      },
      '$route.query': 'updateFilter',
    },
    methods: {
      userAuthenticated() {
        return this.$store.getters.isAuthenticated
      },
      isSelected(build) {
        return this.selectedBuilds.some((selected) => selected.id === build.id)
      },
      toggleSelect(build) {
        if (this.isSelected(build)) {
          this.selectedBuilds = this.selectedBuilds.filter(
            (selected) => selected.id !== build.id
          )
        } else {
          this.selectedBuilds.push(build)
        }
      },
      cancelSelection() {
        this.selectionMode = false
        this.selectedBuilds = []
      },
      toNewRelease() {
        this.$router.push({
          path: '/release/create',
          query: {builds: this.selectedBuilds.map((b) => b.id).join(',')},
        })
      },
      onSign(build) {
        this.$refs.signBuildDialog.open(build)
      },
      onBuildSigned({buildId, signTask}) {
        let build = this.builds.find((item) => item.id === buildId)
        if (!build) return

        build.sign_tasks.push({id: signTask.id, status: signTask.status})
        this.getReleaseStatus(build)
      },
      checkAuthorize() {
        if (this.$store.getters.isAuthenticated) {
          if (!this.$store.getters.isUserValid) {
            this.$store.commit('users/onLogout')
            this.$router.go()
          }
        }
      },
      updateFilter() {
        this.$store.dispatch(
          'buildsFeed/updateFilter',
          this.queryToFilter(this.$route.query)
        )
      },
      toBoolOrNull(value) {
        let bool = null
        if (value === 'true') bool = true
        if (value === 'false') bool = false
        return bool
      },
      queryToFilter(query) {
        if (!query) {
          return undefined
        }
        let filter = JSON.parse(JSON.stringify(query))
        for (let item in filter) {
          switch (item) {
            case 'signed':
              filter.signed = this.toBoolOrNull(filter.signed)
              break
            case 'released':
              filter.released = this.toBoolOrNull(filter.released)
              break
          }
        }
        return filter
      },
      getReleaseStatus(build) {
        if (build.released) {
          build.releaseStatus = 'released'
          return
        }

        if (build.sign_tasks.length) {
          let signs = build.sign_tasks
          build.releaseStatus = SignStatus.text[signs[signs.length - 1].status]
        }
      },
      loadTestsInfo(task) {
        // No test workers for the architecture, so no test tasks
        if (task.tests_skipped) {
          task.status = BuildStatus.TEST_SKIPPED
          return
        }
        let count_failed = 0
        let tests_failed = false
        let test_started = false
        let latest_revision = Math.max(
          ...task.test_tasks.map((t) => t.revision)
        )
        let latest_test_tasks = task.test_tasks.filter(
          (t) => t.revision === latest_revision
        )
        latest_test_tasks.forEach((test) => {
          switch (test.status) {
            case TestStatus.STARTED:
              test_started = true
              break
            case TestStatus.FAILED:
              count_failed += 1
              tests_failed = true
              break
            case TestStatus.COMPLETED:
              task.status = BuildStatus.TEST_COMPLETED
              break
            case TestStatus.CANCELLED:
              task.status = BuildStatus.TEST_CANCELLED
              break
          }
        })
        if (tests_failed) {
          if (count_failed === latest_test_tasks.length) {
            task.status = BuildStatus.ALL_TESTS_FAILED
          } else {
            task.status = BuildStatus.TEST_FAILED
          }
        }
        if (test_started) task.status = BuildStatus.TEST_STARTED
        // the tmt tests of the component test task, apart from the package
        // tests (they still count in the status above)
        const tmtStatus = buildTaskTmtStatus(task.test_tasks)
        if (tmtStatus) task.tmtStatus = tmtStatus
      },
      loadFeedPage() {
        // raw, so the identity check below compares the object itself
        const query = markRaw({...this.buildFeedQuery})
        // opening the page and applying a search change the filter twice
        // in a row (directly and through the route), so don't send the
        // same request again while it is still running
        if (isEqual(query, this.pendingQuery)) return
        this.pendingQuery = query
        this.loading = true
        Loading.show()
        this.$api
          .get(`/builds/`, {params: query})
          .then((response) => {
            // a newer request was sent meanwhile, its result will be shown
            if (this.pendingQuery !== query) return
            this.pendingQuery = null
            this.builds = response.data['builds']
            this.builds.forEach((build) => {
              this.getReleaseStatus(build)
              build.tasks.forEach((task) => {
                if (task.status === BuildStatus.COMPLETED) {
                  this.loadTestsInfo(task)
                }
              })
            })
            this.totalPages = Math.ceil(response.data['total_builds'] / 10)
            Loading.hide()
            this.loading = false
          })
          .catch((error) => {
            if (this.pendingQuery !== query) return
            this.pendingQuery = null
            this.loading = false
            Loading.hide()
            // TODO: add error here
          })
      },
    },
    components: {
      BuildFeedItem,
      SignBuildDialog,
    },
  })
</script>
