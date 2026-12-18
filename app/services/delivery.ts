import db from '@adonisjs/lucid/services/db'
import transmit from '@adonisjs/transmit/services/main'

/**
 * Statut « reçu » (✓✓ gris) : les messages sont arrivés sur l'appareil du destinataire.
 *
 * Appelé quand le navigateur d'un utilisateur est ouvert sur l'application
 * (au chargement, à chaque signal de présence et à chaque nouvel événement) :
 * tous les messages des autres, dans toutes ses conversations, sont alors reçus.
 * Les expéditeurs sont prévenus en temps réel.
 */
export async function markDelivered(userId: number) {
  const result = await db.rawQuery(
    `
    UPDATE conversation_members AS cm
    SET last_delivered_message_id = latest.max_id
    FROM (
      SELECT m.conversation_id, MAX(m.id) AS max_id
      FROM messages AS m
      JOIN conversation_members AS mine
        ON mine.conversation_id = m.conversation_id
        AND mine.user_id = ?
        AND mine.left_at IS NULL
      WHERE m.sender_id <> ?
      GROUP BY m.conversation_id
    ) AS latest
    WHERE cm.conversation_id = latest.conversation_id
      AND cm.user_id = ?
      AND (cm.last_delivered_message_id IS NULL OR cm.last_delivered_message_id < latest.max_id)
    RETURNING cm.conversation_id, cm.last_delivered_message_id
    `,
    [userId, userId, userId]
  )

  const changed: { conversation_id: number; last_delivered_message_id: number }[] = result.rows
  if (changed.length === 0) {
    return
  }

  for (const row of changed) {
    // Les coches de la conversation ouverte passent à ✓✓
    transmit.broadcast(`conversations/${row.conversation_id}/messages`, {
      type: 'delivered',
      userId,
      upTo: row.last_delivered_message_id,
    })
  }

  // Les listes de conversations des autres membres affichent le nouveau statut
  const others = await db
    .from('conversation_members')
    .whereIn(
      'conversation_id',
      changed.map((row) => row.conversation_id)
    )
    .whereNot('user_id', userId)
    .whereNull('left_at')
    .distinct('user_id')

  for (const other of others) {
    transmit.broadcast(`users/${other.user_id}`, { type: 'conversations_changed' })
  }
}

/**
 * Valeur SQL pour « reçu » quand on marque un message comme lu :
 * un message lu est forcément reçu
 */
export function deliveredAtLeast(messageId: number) {
  return db.raw('GREATEST(last_delivered_message_id, ?)', [messageId])
}
