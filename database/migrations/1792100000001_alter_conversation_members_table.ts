import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected tableName = 'conversation_members'

  async up() {
    this.schema.alterTable(this.tableName, (table) => {
      // Dernier message arrivé sur l'appareil du membre (statut « reçu », ✓✓ gris)
      table.integer('last_delivered_message_id').unsigned().nullable()
      table.foreign('last_delivered_message_id').references('messages.id').onDelete('SET NULL')
    })
  }

  async down() {
    this.schema.alterTable(this.tableName, (table) => {
      table.dropForeign(['last_delivered_message_id'])
      table.dropColumn('last_delivered_message_id')
    })
  }
}
