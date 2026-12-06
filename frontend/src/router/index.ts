import { createRouter, createWebHistory } from 'vue-router'

import AlarmLocateView from '@/views/AlarmLocateView.vue'
import Overview from '@/views/Overview.vue'
import WorkbenchView from '@/views/WorkbenchView.vue'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', name: 'overview', component: Overview },
    { path: '/locate', name: 'alarm-locate', component: AlarmLocateView },
    { path: '/:moduleKey', name: 'module', component: WorkbenchView, props: true },
  ],
})

export default router
