import {boot} from 'quasar/wrappers'
import axios from 'axios'
import store from '../store/index'
import router from '../router/index'
import {LocalStorage, Notify} from 'quasar'

// The session lives in an HttpOnly cookie the browser sends along with
// every API request: scripts can't read the token. The API accepts the
// cookie only with this header, which other sites can't add to the
// requests they make the browser send.
const api = axios.create({
  baseURL: '/api/v1',
  headers: {'X-Requested-With': 'XMLHttpRequest'},
})

api.interceptors.response.use(
  (response) => {
    return response
  },
  (error) => {
    if (error.response.status === 401) {
      LocalStorage.set('redirectPath', router.currentRoute._value.href)
      store.commit('users/onLogout')
      router.push('/auth/login')
    }
    if (error.response.status === 403) {
      Notify.create({
        message: 'Access Denied',
        type: 'negative',
        actions: [{label: 'Dismiss', color: 'white', handler: () => {}}],
      })
    }
    return Promise.reject(error)
  }
)

export default boot(({app}) => {
  app.config.globalProperties.$api = api
})

export {api}
