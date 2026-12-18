import type { HttpContext } from '@adonisjs/core/http'
import db from '@adonisjs/lucid/services/db'
import { touch, isOnline } from '#services/presence'
import { markDelivered } from '#services/delivery'
import UserBlock from '#models/user_block'

export default class PresenceController {
  async beat({ auth, response }: HttpContext) {
    const me = auth.user!.id
    touch(me)

    // Mon navigateur est ouvert : les messages qu'on m'a envoyés sont reçus
    await markDelivered(me)

    // Les autres membres de mes conversations privées
    const rows = await db
      .from('conversation_members as mine')
      .join('conversation_members as theirs', 'theirs.conversation_id', 'mine.conversation_id')
      .join('conversations', 'conversations.id', 'mine.conversation_id')
      .where('mine.user_id', me)
      .whereNull('mine.left_at')
      .where('theirs.user_id', '!=', me)
      .whereNull('theirs.left_at')
      .where('conversations.type', 'private')
      .select('theirs.user_id as userId')

    // Pas de « en ligne » entre deux personnes dont l'une a bloqué l'autre
    const blocked = await UserBlock.relatedIds(me)

    const online: number[] = []
    for (const row of rows) {
      if (isOnline(row.userId) && !blocked.has(row.userId)) {
        online.push(row.userId)
      }
    }

    return response.json(online)
  }

  /**
   * Appelé par le navigateur dès qu'un nouveau message arrive :
   * il est aussitôt marqué comme reçu (✓✓ gris chez l'expéditeur)
   */
  async deliver({ auth, response }: HttpContext) {
    await markDelivered(auth.user!.id)
    return response.noContent()
  }
}
