import { UserBlockSchema } from '#database/schema'
import { belongsTo } from '@adonisjs/lucid/orm'
import type { BelongsTo } from '@adonisjs/lucid/types/relations'
import User from '#models/user'

export default class UserBlock extends UserBlockSchema {
  @belongsTo(() => User, { foreignKey: 'blockerId' })
  declare blocker: BelongsTo<typeof User>

  @belongsTo(() => User, { foreignKey: 'blockedId' })
  declare blocked: BelongsTo<typeof User>

  /**
   * Situation de blocage entre moi et une autre personne :
   * - iBlocked : j'ai bloqué cette personne
   * - blockedMe : cette personne m'a bloqué
   */
  static async between(meId: number, otherId: number) {
    const rows = await this.query()
      .where((q) => q.where('blockerId', meId).where('blockedId', otherId))
      .orWhere((q) => q.where('blockerId', otherId).where('blockedId', meId))

    let iBlocked = false
    let blockedMe = false
    for (const row of rows) {
      if (row.blockerId === meId) {
        iBlocked = true
      } else {
        blockedMe = true
      }
    }

    return { iBlocked, blockedMe, any: iBlocked || blockedMe }
  }

  /**
   * Identifiants de toutes les personnes avec qui j'ai un blocage, dans un sens ou dans l'autre
   */
  static async relatedIds(meId: number) {
    const rows = await this.query().where('blockerId', meId).orWhere('blockedId', meId)

    const ids = new Set<number>()
    for (const row of rows) {
      ids.add(row.blockerId === meId ? row.blockedId : row.blockerId)
    }
    return ids
  }
}
