
const routes = [
  {
    path: '/',
    component: () => import('src/layouts/UnProtected.vue'),
    children: [
      { path: '', component: () => import('pages/Index.vue') }
    ]
  },
  {
    path: '/portfolio',
    component: () => import('src/layouts/UnProtected.vue'),
    children: [
      { path: '', component: () => import('src/pages/Portfolio.vue') }
    ]
  },
  {
    path: '/',
    component: () => import('layouts/Legal.vue'),
    children: [
      { path: 'politica-de-privacidade', component: () => import('pages/PrivacyPolicy.vue') },
      { path: 'termos-de-utilizacao', component: () => import('pages/TermsOfUse.vue') }
    ]
  },
  {
    path: '/caparica',
    component: () => import('layouts/Protected.vue'),
    children: [
      { path: '', component: () => import('pages/Cam4.vue') }
    ]
  },
  {
    path: '/membros',
    component: () => import('layouts/Protected.vue'),
    children: [
      { path: '', component: () => import('pages/Members.vue') }
    ]
  },
  // Old shared links keep working; the hash (camera) and query are kept.
  { path: '/cam', redirect: '/caparica' },
  { path: '/login', redirect: '/caparica' },

  // Always leave this as last one,
  // but you can also remove it
  {
    path: '*',
    component: () => import('pages/Error404.vue')
  }
]

export default routes
