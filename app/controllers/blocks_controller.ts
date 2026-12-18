import type { HttpContext } from '@adonisjs/core/http'
import transmit from '@adonisjs/transmit/services/main'
import User from '#models/user'
import UserBlock from '#models/user_block'
import Conversation from '#models/conversation'

export default class BlocksController {
  /**
   * Bloquer un utilisateur : il ne peut plus m'envoyer de nouveaux messages
   */
  async store({ auth, params, response, session }: HttpContext) {
    const me = auth.user!
    const other = await User.find(params.id)

    if (!other || other.id === me.id) {
      session.flash('error', 'Utilisateur introuvable.')
      return response.redirect().back()
    }

    const existing = await UserBlock.query()
      .where('blockerId', me.id)
      .where('blockedId', other.id)
      .first()

    if (!existing) {
      await UserBlock.create({ blockerId: me.id, blockedId: other.id })
      await this.notifyConversation(me, other)
    }

    session.flash(
      'success',
      `Tu as bloqué ${other.fullName || other.email}. Tu peux le débloquer depuis ton profil.`
    )
    return response.redirect().back()
  }

  /**
   * Débloquer un utilisateur (depuis le profil ou la conversation)
   */
  async destroy({ auth, params, response, session }: HttpContext) {
    const me = auth.user!
    const other = await User.find(params.id)

    if (!other) {
      session.flash('error', 'Utilisateur introuvable.')
      return response.redirect().back()
    }

    const existing = await UserBlock.query()
      .where('blockerId', me.id)
      .where('blockedId', other.id)
      .first()

    if (existing) {
      await existing.delete()
      await this.notifyConversation(me, other)
    }

    session.flash('success', `Tu as débloqué ${other.fullName || other.email}.`)
    return response.redirect().back()
  }

  /**
   * Si la conversation privée entre nous deux est ouverte chez l'autre,
   * sa page se met à jour (zone de saisie affichée ou masquée)
   */
  private async notifyConversation(me: User, other: User) {
    const ids = [me.id, other.id].sort((a, b) => a - b)
    const conversation = await Conversation.findBy('privateKey', `${ids[0]}:${ids[1]}`)

    if (conversation) {
      transmit.broadcast(`conversations/${conversation.id}/messages`, {
        type: 'block_changed',
        by: me.id,
      })
    }
  }
}
