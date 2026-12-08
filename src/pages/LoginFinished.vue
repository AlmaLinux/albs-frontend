<template>
  <div />
</template>

<script>
  import {defineComponent} from 'vue'
  import {Cookies, LocalStorage, Notify} from 'quasar'

  export default defineComponent({
    name: 'PostLogin-page',

    created() {
      // The login also hands the token over in this cookie, readable by
      // scripts, for older versions of this page. The session cookie
      // carries it out of their reach, so drop this one unread.
      Cookies.remove('albs', {path: '/'})
      this.$api
        .get('/auth/session/')
        .then((response) => {
          let user = {
            user_id: String(response.data.user_id),
            expires_at: response.data.expires_at,
          }
          this.$store.commit('users/updateSelf', user)
          let redirectPath = LocalStorage.getItem('redirectPath') || '/'
          if (redirectPath.startsWith('/auth')) redirectPath = '/'

          this.$store.dispatch('users/setIsAdmin').then((isAdmin) => {
            this.$router.push(redirectPath)
          })
        })
        .catch((err) => {
          console.log(err)
          Notify.create({
            message: 'Authorization error: no session',
            type: 'negative',
            actions: [{label: 'Dismiss', color: 'white', handler: () => {}}],
          })
          this.$router.push('/')
        })
    },
  })
</script>
