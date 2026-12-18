import vine from '@vinejs/vine'

/**
 * Identifiant d'une ligne en base : entier positif qui tient dans un entier PostgreSQL
 */
const id = () => vine.number().withoutDecimals().min(1).max(2147483647)

export const groupValidator = vine.create({
  name: vine.string().trim().minLength(2).maxLength(100),
  memberIds: vine.array(id()).minLength(1),
})

/**
 * Choix d'un utilisateur (nouvelle conversation, ajout à un groupe)
 */
export const userIdValidator = vine.create({
  userId: id(),
})
