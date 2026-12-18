import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected tableName = 'messages'

  async up() {
    this.schema.alterTable(this.tableName, (table) => {
      // Fichier joint au message (type « image » ou « file »)
      table.string('file_name', 255).nullable() // nom d'origine, affiché
      table.string('file_mime', 120).nullable() // type détecté d'après le contenu
      table.integer('file_size').unsigned().nullable() // en octets
      table.string('file_storage', 20).nullable() // « cloudinary » ou « local »
      table.string('file_key', 255).nullable() // emplacement dans le stockage
    })
  }

  async down() {
    this.schema.alterTable(this.tableName, (table) => {
      table.dropColumn('file_name')
      table.dropColumn('file_mime')
      table.dropColumn('file_size')
      table.dropColumn('file_storage')
      table.dropColumn('file_key')
    })
  }
}
