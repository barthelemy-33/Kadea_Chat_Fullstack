/*
|--------------------------------------------------------------------------
| Routes file
|--------------------------------------------------------------------------
|
| The routes file is used for defining the HTTP routes.
|
*/

import { middleware } from '#start/kernel'
import { controllers } from '#generated/controllers'
import router from '@adonisjs/core/services/router'
import transmit from '@adonisjs/transmit/services/main'

/**
 * Les identifiants dans les adresses doivent être des nombres entiers d'au plus 9 chiffres
 * (un entier PostgreSQL s'arrête à 2 147 483 647) : « /conversations/abc » ou un nombre
 * trop grand donnent une page 404 au lieu d'une erreur de base de données
 */
const idMatcher = { match: /^\d{1,9}$/, cast: (value: string) => Number(value) }
router.where('id', idMatcher)
router.where('userId', idMatcher)

router.on('/').render('pages/home').as('home')

router
  .group(() => {
    router.get('signup', [controllers.NewAccount, 'create'])
    router.post('signup', [controllers.NewAccount, 'store'])

    router.get('login', [controllers.Session, 'create'])
    router.post('login', [controllers.Session, 'store'])
    router
      .post('forgot-password', [controllers.ForgotPasswords, 'store'])
      .as('forgot_password.store')
    router
      .get('forgot-password', [controllers.ForgotPasswords, 'create'])
      .as('forgot_password.create')

    router
      .get('resend-verification', [controllers.VerifyEmails, 'create'])
      .as('verify_email.resend')
    router
      .post('resend-verification', [controllers.VerifyEmails, 'store'])
      .as('verify_email.resend.store')
  })
  .use(middleware.guest())

router.get('verify-email/:token', [controllers.VerifyEmails, 'handle'])
router
  .get('reset-password/:token', [controllers.ResetPasswords, 'create'])
  .as('reset_password.create')
router
  .post('reset-password/:token', [controllers.ResetPasswords, 'store'])
  .as('reset_password.store')
router
  .group(() => {
    router.get('/dashboard', [controllers.Conversations, 'index']).as('dashboard')
    router.post('logout', [controllers.Session, 'destroy'])
    router.post('conversations', [controllers.Conversations, 'store']).as('conversations.store')
    router.get('conversations/:id', [controllers.Conversations, 'show']).as('conversations.show')
    router.post('conversations/:id/messages', [controllers.Messages, 'store']).as('messages.store')
    router.post('messages/:id/delete', [controllers.Messages, 'destroy']).as('messages.destroy')
    router.post('groups', [controllers.Conversations, 'storeGroup']).as('groups.store')
    router
      .post('conversations/:id/members', [controllers.GroupMembers, 'store'])
      .as('members.store')
    router
      .post('conversations/:id/members/:userId/remove', [controllers.GroupMembers, 'destroy'])
      .as('members.destroy')
    router.post('conversations/:id/leave', [controllers.GroupMembers, 'leave']).as('members.leave')
    router.post('messages/:id/update', [controllers.Messages, 'update']).as('messages.update')
    router.get('profile', [controllers.Profile, 'show']).as('profile.show')
    router.post('profile/name', [controllers.Profile, 'updateName']).as('profile.name')
    router.post('profile/password', [controllers.Profile, 'updatePassword']).as('profile.password')
    router.post('profile/avatar', [controllers.Profile, 'updateAvatar']).as('profile.avatar')
    router.get('users', [controllers.Conversations, 'directory']).as('users.index')
    router.get('groups/new', [controllers.Conversations, 'newGroup']).as('groups.new')
    router
      .post('conversations/:id/read', [controllers.Conversations, 'markRead'])
      .as('conversations.read')
    router.get('search', [controllers.Searches, 'index']).as('search')
    router
      .get('conversations/:id/reads', [controllers.Conversations, 'reads'])
      .as('conversations.reads')
    router
      .post('conversations/:id/typing', [controllers.Conversations, 'typing'])
      .as('conversations.typing')
    router.post('presence', [controllers.Presences, 'beat']).as('presence.beat')
    router.post('deliveries', [controllers.Presences, 'deliver']).as('deliveries.store')
    router.get('attachments/:id', [controllers.Attachments, 'show']).as('attachments.show')
    router.post('users/:id/block', [controllers.Blocks, 'store']).as('blocks.store')
    router.post('users/:id/unblock', [controllers.Blocks, 'destroy']).as('blocks.destroy')
  })
  .use(middleware.auth())

transmit.registerRoutes((route) => {
  if (route.getPattern() === '__transmit/subscribe') {
    route.middleware(middleware.auth())
  }
})
router.get('/health', ({ response }) => response.ok({ status: 'ok' }))
