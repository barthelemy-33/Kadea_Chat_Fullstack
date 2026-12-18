import type { HttpContext } from '@adonisjs/core/http'
import Message from '#models/message'
import Conversation from '#models/conversation'
import ForbiddenException from '#exceptions/forbidden_exception'
import { readFile, canDisplayInline } from '#services/file_storage'

export default class AttachmentsController {
  /**
   * Affiche ou télécharge le fichier joint d'un message.
   * Seuls les membres de la conversation y ont accès, même avec le lien.
   */
  async show({ params, request, response, auth, logger }: HttpContext) {
    const message = await Message.findOrFail(params.id)
    const conversation = await Conversation.findOrFail(message.conversationId)

    if (!(await conversation.isMember(auth.user!))) {
      throw new ForbiddenException()
    }

    if (message.deletedAt || !message.fileStorage || !message.fileKey || !message.fileName) {
      return response.notFound('Ce fichier n’existe plus.')
    }

    let stream
    try {
      stream = await readFile(message.fileStorage, message.fileKey)
    } catch (error) {
      logger.error({ err: error }, "Lecture impossible d'un fichier joint")
      return response.notFound('Ce fichier est introuvable.')
    }

    // Les images et les PDF s'ouvrent dans le navigateur, le reste est téléchargé
    const inline = canDisplayInline(message.fileMime) && !request.input('download')
    const asciiName = message.fileName.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_')
    const disposition = `${inline ? 'inline' : 'attachment'}; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(message.fileName)}`

    response.header('Content-Type', inline ? message.fileMime! : 'application/octet-stream')
    response.header('Content-Disposition', disposition)
    response.header('X-Content-Type-Options', 'nosniff')
    // Même ouverte dans un onglet, une image ne peut exécuter aucun script.
    // (Pas de « sandbox » pour les PDF : Chrome refuserait de les afficher.)
    if (message.fileMime !== 'application/pdf') {
      response.header(
        'Content-Security-Policy',
        "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox"
      )
    }
    response.header('Cache-Control', 'private, max-age=3600')
    if (message.fileSize) {
      response.header('Content-Length', String(message.fileSize))
    }

    return response.stream(stream)
  }
}
