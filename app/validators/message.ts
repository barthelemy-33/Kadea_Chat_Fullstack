import vine from '@vinejs/vine'
import { FILE_EXTNAMES, MAX_FILE_SIZE } from '#services/file_storage'

export const messageValidator = vine.create({
  content: vine.string().trim().minLength(1).maxLength(2000),
})

/**
 * Message avec un fichier joint (image ou document) et une légende facultative.
 * L'extension est vérifiée d'après le contenu réel du fichier quand il est reconnaissable
 * (un .exe renommé en .png est refusé).
 */
export const attachmentValidator = vine.create({
  file: vine.file({ size: MAX_FILE_SIZE, extnames: FILE_EXTNAMES }),
  content: vine.string().trim().maxLength(2000).optional(),
})
