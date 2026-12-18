import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected tableName = 'user_blocks'

  async up() {
    this.schema.createTable(this.tableName, (table) => {
      table.increments('id').notNullable()
      // Celui qui bloque
      table.integer('blocker_id').unsigned().notNullable()
      table.foreign('blocker_id').references('users.id').onDelete('CASCADE')
      // Celui qui est bloqué
      table.integer('blocked_id').unsigned().notNullable()
      table.foreign('blocked_id').references('users.id').onDelete('CASCADE')
      table.timestamp('created_at').notNullable()

      // On ne bloque une même personne qu'une seule fois
      table.unique(['blocker_id', 'blocked_id'])
      // Accélère « qui m'a bloqué ? »
      table.index(['blocked_id'])
    })
  }

  async down() {
    this.schema.dropTable(this.tableName)
  }
}
