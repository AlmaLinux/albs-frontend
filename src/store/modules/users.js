import {
  Cookies,
  LocalStorage,
  Notify,
} from 'quasar'
import { api } from 'boot/api'


// Before the session cookie, the stored user carried the token itself.
// Such a session isn't valid any longer: forget it and its token.
function storedUser () {
  let user = LocalStorage.getItem('user')
  if (user && (user.jwt_token || !user.expires_at)) {
    LocalStorage.remove('user')
    LocalStorage.remove('isAdmin')
    return null
  }
  return user
}

export const UsersModule = {
  state: () => ({
    self: storedUser(),
    users: [],
    isAdmin: LocalStorage.getItem('isAdmin')
  }),
  mutations: {
    updateSelf (state, self) {
      state.self = { ...self }
      LocalStorage.set('user', self)
    },
    updateUsersList (state, users) {
      state.users.splice(0, state.users.length)
      for (let user of users) {
        state.users.push(user)
      }
    },
    updateIsAdmin (state, isAdmin) {
      state.isAdmin = isAdmin
      LocalStorage.set('isAdmin', isAdmin)
    },
    onLogout (state) {
      LocalStorage.remove('user')
      LocalStorage.remove('isAdmin')
      // Logins on older versions of the login page may have left it
      Cookies.remove('albs', {path: '/'})
      state.self = null
    }
  },
  getters: {
  },
  actions: {
    // Scripts can't clear the HttpOnly session cookie: the API does
    logout ({ commit }) {
      return api.post('/auth/session/logout/')
        .catch(() => {})
        .then(() => commit('onLogout'))
    },
    loadUsersList ({ commit, state }) {
      return api.get('/users/all_users')
        .then(response => {
          commit('updateUsersList', response.data)
          return response.data
        })
        .catch(error => {
          Notify.create({
            message: 'Cannot load users list',
            type: 'negative',
            actions: [
              { label: 'Dismiss', color: 'white', handler: () => {} }
            ]
          })
        })
    },
    async setIsAdmin ({ dispatch, commit, state }) {
      if (state.self != null) {
        let users = await dispatch('loadUsersList')
        let currentUser = users.find(u => u.id == state.self.user_id)
        // ALBS-653: Ensure isAdmin is either false or true
        // If for whatever reason, is_superuser is undefined,
        // we must return false. Because if we pass undefined to
        // updateIsAdmin, the string 'undefined' is stored as the
        // value of isAdmin in localStorage, which evaluates to true
        let isAdmin = currentUser.is_superuser !== undefined?
          currentUser.is_superuser:
          false
        commit('updateIsAdmin', isAdmin)
        return isAdmin
      }
    }
  },
  namespaced: true
}
