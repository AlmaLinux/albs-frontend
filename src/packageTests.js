// Component test tasks: the tmt tests of git.almalinux.org/tests/<package>
// that ALBS runs once per build, platform and architecture, next to the
// test tasks of the binary packages.
//
// What the API gives for such a test task (GET /tests/<build task>/latest):
//   kind: 'component'
//   package_tests: {url, commit, packages, tmt: {plans, ...}}
//   alts_response.result.tmt_tests: the tmt stage of ALTS: success, url,
//     commit, plans [{name, counts} or {name, error}], counts, excluded_plans,
//     installed_packages, tmt_exit_code
//   alts_response.result.tmt: {tmt_test_<name>[@<plan>]: {name, plan,
//     result, success, duration, note, output}}
//   alts_response.result.skipped_tests: tmt_test_<name> of skipped tests,
//     or tmt_tests if the whole stage was skipped
//   alts_response.tests_config: the config the result was judged by: url,
//     commit, error, skipped [{test, reason}], expected_failures [{test,
//     reason}], unexpected_passes, tmt {summary: {<outcome>: <count>}}
//
// Every plan the config lists is required: a failed tmt test fails the
// task, unless the config expects it to fail; warn and skip don't.

export const COMPONENT_TEST_TASK = 'component'
export const TMT_TEST_PREFIX = 'tmt_test_'
// The tmt stage of ALTS, and the name of the whole stage in skip rules
export const TMT_STAGE = 'tmt_tests'
// A skip rule without tests
const ALL_TESTS = 'all'

// pass, info and warn don't fail a test task, skip isn't a result at all
const NOT_FAILED_OUTCOMES = ['pass', 'info', 'warn', 'skip']

export const TmtOutcomeColor = {
  pass: 'green',
  fail: 'negative',
  error: 'red-10',
  warn: 'deep-orange',
  info: 'blue-grey',
  skip: 'grey-6',
  pending: 'purple-5',
}

// Counters of a plan, in the order and colors of the TAP counters of the
// package tests: what each lists, see planTestGroups()
export const TMT_PLAN_FILTERS = [
  {key: 'total', label: 'Total', color: 'grey'},
  {key: 'failed', label: 'Failed', color: 'negative'},
  {key: 'done', label: 'Passed', color: 'green'},
  {key: 'warn', label: 'Warn', color: 'deep-orange'},
  {key: 'skipped', label: 'Skipped', color: 'warning'},
]

// Test task statuses, as in TestStatus of constants.js
const CREATED = 1
const STARTED = 2
const COMPLETED = 3
const FAILED = 4
const CANCELLED = 5

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function asList(value) {
  return Array.isArray(value) ? value : []
}

export function isComponentTestTask(task) {
  return task?.kind === COMPONENT_TEST_TASK
}

export function shortCommit(commit) {
  return typeof commit === 'string' ? commit.slice(0, 7) : ''
}

// https://git.almalinux.org/tests/grep.git -> https://git.almalinux.org/tests/grep
export function testsRepoWebUrl(url) {
  if (typeof url !== 'string' || !url) return null
  return url.replace(/\/+$/, '').replace(/\.git$/, '')
}

// https://git.almalinux.org/tests/grep.git -> tests/grep
export function testsRepoName(url) {
  const webUrl = testsRepoWebUrl(url)
  if (!webUrl) return null
  const path = webUrl.replace(/^[a-z+]+:\/\/[^/]+\//i, '')
  return path.split('/').filter(Boolean).slice(-2).join('/') || null
}

export function commitWebUrl(url, commit) {
  const webUrl = testsRepoWebUrl(url)
  if (!webUrl || !commit) return null
  return `${webUrl}/commit/${commit}`
}

export function configWebUrl(url, commit) {
  const webUrl = testsRepoWebUrl(url)
  if (!webUrl || !commit) return null
  return `${webUrl}/src/commit/${commit}/alts.yaml`
}

// fnmatch.fnmatchcase of Python, which ALBS matches the rules with
export function globToRegExp(pattern) {
  let re = ''
  for (let i = 0; i < pattern.length; i++) {
    const char = pattern[i]
    if (char === '*') {
      re += '.*'
    } else if (char === '?') {
      re += '.'
    } else if (char === '[') {
      let end = i + 1
      if (pattern[end] === '!') end++
      if (pattern[end] === ']') end++
      while (end < pattern.length && pattern[end] !== ']') end++
      if (end >= pattern.length) {
        re += '\\['
      } else {
        let set = pattern.slice(i + 1, end).replace(/\\/g, '\\\\')
        if (set[0] === '!') set = '^' + set.slice(1)
        else if (set[0] === '^') set = '\\' + set
        re += `[${set}]`
        i = end
      }
    } else {
      re += char.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')
    }
  }
  return new RegExp(`^${re}$`, 's')
}

// Whether a test named in the config covers a tmt check of the result,
// as alws.utils.package_tests.selects does
export function ruleSelects(test, check) {
  if (typeof test !== 'string' || typeof check !== 'string') return false
  if (test === ALL_TESTS) return true
  if (test === TMT_STAGE) {
    return check === TMT_STAGE || check.startsWith(TMT_TEST_PREFIX)
  }
  if (test.startsWith(TMT_TEST_PREFIX)) return globToRegExp(test).test(check)
  return test === check
}

// Base name of the log ALTS uploads for a result key, see
// get_log_file_base_name of ALTS: tmt_test_/Sanity/foo -> tmt_test__Sanity_foo
export function tmtLogBaseName(key) {
  const name = String(key)
    .replace(/[^A-Za-z0-9._+-]+/g, '_')
    .replace(/^_+|_+$/g, '')
  return name || 'log'
}

// The log file of a tmt test: <base name>_<ALTS task id>.log
export function findTmtLog(logs, key) {
  const base = tmtLogBaseName(key).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const re = new RegExp(`^${base}_[0-9A-Za-z-]+\\.log$`)
  const log = asList(logs).find((item) => item && re.test(item.name))
  return log ? log.name : null
}

function testOutcome(item) {
  const outcome = item.result ?? item.outcome
  if (typeof outcome === 'string' && outcome) return outcome.toLowerCase()
  return item.success ? 'pass' : 'fail'
}

export function isFailedOutcome(outcome) {
  return !NOT_FAILED_OUTCOMES.includes(outcome)
}

// Failures, then expected failures, then the rest
function failureRank(test) {
  if (!test.failed) return 2
  return test.expectedFailure ? 1 : 0
}

function countOutcomes(tests) {
  const counts = {}
  tests.forEach((test) => {
    counts[test.outcome] = (counts[test.outcome] || 0) + 1
  })
  return counts
}

// What the UI shows in the title row of a component test task
export function describeComponentTask(task) {
  const packageTests = isObject(task?.package_tests) ? task.package_tests : {}
  const result = task?.alts_response?.result
  const stage = isObject(result?.[TMT_STAGE]) ? result[TMT_STAGE] : {}
  const url = packageTests.url || stage.url || null
  const commit = packageTests.commit || stage.commit || null
  const repo = testsRepoName(url) || `tests/${task?.package_name || ''}`
  return {
    repo,
    url,
    commit,
    shortCommit: shortCommit(commit),
    title: commit ? `tmt: ${repo}@${shortCommit(commit)}` : `tmt: ${repo}`,
    commitUrl: commitWebUrl(url, commit),
    repoUrl: testsRepoWebUrl(url),
    plans: asList(packageTests.tmt?.plans),
    packages: asList(packageTests.packages),
  }
}

// The tmt results of a component test task, null when it has none yet
export function parseTmtResult(task) {
  const response = task?.alts_response
  const result = response?.result
  if (!isObject(result)) return null
  const section = isObject(result.tmt) ? result.tmt : {}
  const stage = isObject(result[TMT_STAGE]) ? result[TMT_STAGE] : null
  const skippedKeys = asList(result.skipped_tests).filter(
    (key) =>
      typeof key === 'string' &&
      (key === TMT_STAGE || key.startsWith(TMT_TEST_PREFIX))
  )
  const hasResults = !!stage || Object.keys(section).length > 0
  if (!hasResults && !skippedKeys.length) return null
  const config = isObject(response.tests_config) ? response.tests_config : {}
  const expectedReasons = {}
  asList(config.expected_failures).forEach((item) => {
    if (isObject(item) && !(item.test in expectedReasons)) {
      expectedReasons[item.test] = item.reason || ''
    }
  })
  const unexpectedPasses = asList(config.unexpected_passes)

  const tests = Object.entries(section)
    .filter(([, item]) => isObject(item))
    .map(([key, item]) => {
      const outcome = testOutcome(item)
      const name =
        typeof item.name === 'string' && item.name
          ? item.name
          : key.replace(TMT_TEST_PREFIX, '')
      const expected = key in expectedReasons
      return {
        key,
        name,
        plan: typeof item.plan === 'string' && item.plan ? item.plan : null,
        outcome,
        failed: isFailedOutcome(outcome),
        duration: item.duration || '',
        note: item.note || '',
        output: typeof item.output === 'string' ? item.output : '',
        logName: findTmtLog(result.logs, key),
        expectedFailure: expected,
        expectedReason: expected ? expectedReasons[key] : '',
        unexpectedPass: unexpectedPasses.includes(key),
      }
    })

  // Plans in the order ALTS ran them, then those only ALBS asked for, then
  // any other a test reports
  const stagePlans = asList(stage?.plans).filter(
    (plan) => isObject(plan) && plan.name
  )
  const planNames = [
    ...stagePlans.map((plan) => plan.name),
    ...(hasResults ? asList(task?.package_tests?.tmt?.plans) : []),
    ...tests.map((test) => test.plan || ''),
  ].filter((name, index, names) => names.indexOf(name) === index)
  const excludedPlans = asList(stage?.excluded_plans)
    .map((plan) => (isObject(plan) ? plan : {name: plan, reason: ''}))
    .filter((plan) => plan.name)
  const excludedNames = excludedPlans.map((plan) => plan.name)

  const plans = planNames
    .filter((name) => !excludedNames.includes(name))
    .map((name) => {
      // What fails first, then in the order of the result
      const planTests = tests
        .filter((test) => (test.plan || '') === name)
        .map((test, index) => ({test, index}))
        .sort(
          (a, b) =>
            failureRank(a.test) - failureRank(b.test) || a.index - b.index
        )
        .map(({test}) => test)
      // Of the tests the result has, so that every counter lists them; the
      // tests skipped by tmt or by the config are listed apart
      const counts = countOutcomes(planTests)
      const failures = planTests.filter(
        (test) => test.failed && !test.expectedFailure
      )
      const error = stagePlans.find((plan) => plan.name === name)?.error
      return {
        name: name || 'Unknown plan',
        error,
        counts,
        tests: planTests,
        failures: failures.length,
        expectedFailures: planTests.filter(
          (test) => test.failed && test.expectedFailure
        ).length,
        empty: !error && !planTests.length,
      }
    })
    .filter((plan) => plan.name !== 'Unknown plan' || plan.tests.length)

  const taskSkipRules = asList(task?.skipped_tests)
  const skipRules = asList(config.skipped).filter(isObject)
  const skipped = skippedKeys
    .filter((key, index, keys) => keys.indexOf(key) === index)
    .map((key) => {
      const rule = skipRules.find((item) => ruleSelects(item.test, key))
      const byConfig =
        key === TMT_STAGE ||
        !!rule ||
        taskSkipRules.some((test) => ruleSelects(test, key))
      return {
        key,
        name: key === TMT_STAGE ? key : key.replace(TMT_TEST_PREFIX, ''),
        byConfig,
        reason: rule?.reason || '',
      }
    })

  const failed = tests.filter((test) => test.failed && !test.expectedFailure)
  return {
    // The log of the tmt stage: the whole tmt output, plan by plan
    stageLogName: findTmtLog(result.logs, TMT_STAGE),
    tests,
    plans,
    excludedPlans,
    skipped,
    counts: isObject(stage?.counts) ? stage.counts : countOutcomes(tests),
    // false: tmt didn't run all plans, e.g. the tests didn't clone
    stageSucceeded: stage?.success !== false,
    stageExpectedFailure:
      stage?.success === false && TMT_STAGE in expectedReasons
        ? {reason: expectedReasons[TMT_STAGE]}
        : null,
    exitCode: stage?.tmt_exit_code ?? null,
    installedPackages: asList(stage?.installed_packages),
    failures: failed,
    expectedFailures: tests.filter(
      (test) => test.failed && test.expectedFailure
    ),
    configUrl: config.url || null,
    configError: config.error || null,
  }
}

// The tests of a plan for its counters: total, failed (expected failures
// too), done (pass, info), warn and skipped
export function planTestGroups(plan) {
  const tests = asList(plan?.tests)
  return {
    total: tests,
    failed: tests.filter((test) => test.failed),
    done: tests.filter((test) => ['pass', 'info'].includes(test.outcome)),
    warn: tests.filter((test) => test.outcome === 'warn'),
    skipped: tests.filter((test) => test.outcome === 'skip'),
  }
}

// Status chip of a plan row, like those of the ALTS stages
export function planStatus(plan) {
  if (plan.error || plan.failures) {
    return {text: 'failed', color: 'negative', tooltip: ''}
  }
  if (plan.empty) {
    return {text: 'no tests', color: 'grey-6', tooltip: 'No tests ran in it'}
  }
  return {text: 'done', color: 'green', tooltip: ''}
}

// Status of a component test task for its title row
export function componentTaskStatus(task, tmt) {
  const status = task?.status
  if (status === FAILED) {
    let tooltip = 'The tests of the build fail because of this task'
    if (tmt && !tmt.stageSucceeded) {
      tooltip = 'The tmt stage did not complete, see its log'
    } else if (tmt?.failures.length) {
      const count = tmt.failures.length
      tooltip = `${count} ${count === 1 ? 'test' : 'tests'} failed`
    }
    return {text: 'failed', color: 'negative', tooltip}
  }
  if (status === COMPLETED) {
    return {text: 'passed', color: 'green', tooltip: ''}
  }
  if (status === CANCELLED) {
    return {text: 'cancelled', color: 'warning', tooltip: ''}
  }
  return {
    text: status === STARTED ? 'running' : 'queued',
    color: 'grey-6',
    tooltip: '',
  }
}

// The tmt line under the test status of a build task on the build page and
// in the build feed, from the kind GET /builds/<id>/ gives each test task.
// Null without a component test task in the latest revision of the tests,
// as with an older ALBS that gives no kind. Colors are those of getTaskCSS
// for the test statuses.
export function buildTaskTmtStatus(testTasks) {
  const tasks = asList(testTasks)
  if (!tasks.length) return null
  const revision = Math.max(...tasks.map((t) => t.revision))
  const task = tasks.find(
    (t) => t.revision === revision && isComponentTestTask(t)
  )
  if (!task) return null
  switch (task.status) {
    case COMPLETED:
      return {text: 'tmt: passed', css: ['text-green-7']}
    case FAILED:
      return {text: 'tmt: failed', css: ['text-negative']}
    case CANCELLED:
      return {text: 'tmt: cancelled', css: ['text-negative']}
    case STARTED:
      return {text: 'tmt: running', css: []}
    case CREATED:
    default:
      return {text: 'tmt: queued', css: []}
  }
}

// Whether a tmt test is shown under the status filter of the test logs
// page: 'all', true (passed) or false (failed)
export function tmtTestMatchesStatus(test, status) {
  if (status === 'all' || status === undefined) return true
  const failed = test.failed && !test.expectedFailure
  return status ? !failed : failed
}
