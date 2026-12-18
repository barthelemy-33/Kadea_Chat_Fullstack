import ForbiddenException from '#exceptions/forbidden_exception'
import Conversation from '#models/conversation'
import type { HttpContext } from '@adonisjs/core/http'
import { messageValidator, attachmentValidator } from '#validators/message'
import { saveFile, deleteFile, isImage } from '#services/file_storage'
import { messagePayload } from '#services/message_payload'
import Message from '#models/message'
import { DateTime } from 'luxon'
import transmit from '@adonisjs/transmit/services/main'
import UserBlock from '#models/user_block'
import type User from '#models/user'

/**
 * Message d'erreur si l'envoi est impossible à cause d'un blocage, sinon null
 */
async function blockedReason(conversation: Conversation, me: User) {
  const partnerId = conversation.partnerId(me.id)
  if (!partnerId) {
    return null
  }

  const block = await UserBlock.between(me.id, partnerId)
  if (block.iBlocked) {
    return 'Tu as bloqué cette personne. Débloque-la pour lui écrire.'
  }
  if (block.blockedMe) {
    return 'Tu ne peux plus envoyer de messages à cette personne.'
  }
  return null
}

export default class MessagesController {
  async store({ request, response, params, auth, session, logger }: HttpContext) {
    const wantsJson = !!request.header('accept')?.includes('application/json')

    // Recherche de la conversation

    const conversation = await Conversation.findOrFail(params.id)

    // Verification d'user s'il fait partir une conversation

    if (!(await conversation.isMember(auth.user!))) {
      throw new ForbiddenException()
    }

    // Pas d'envoi entre deux personnes dont l'une a bloqué l'autre

    const blocked = await blockedReason(conversation, auth.user!)
    if (blocked) {
      if (wantsJson) {
        return response.forbidden({ message: blocked })
      }
      session.flash('error', blocked)
      return response.redirect().toRoute('conversations.show', { id: conversation.id })
    }

    let message: Message

    if (request.file('file')) {
      // Message avec un fichier joint : type et taille vérifiés, légende facultative
      const { file, content } = await request.validateUsing(attachmentValidator)

      let stored: { storage: string; key: string }
      try {
        stored = await saveFile(file)
      } catch (error) {
        logger.error({ err: error }, "Échec de l'enregistrement d'un fichier joint")
        const failure = "L'envoi du fichier a échoué, réessaie."
        if (wantsJson) {
          return response.status(502).json({ message: failure })
        }
        session.flash('error', failure)
        return response.redirect().toRoute('conversations.show', { id: conversation.id })
      }

      message = await Message.create({
        conversationId: conversation.id,
        senderId: auth.user!.id,
        content: content || null,
        type: isImage(file.extname) ? 'image' : 'file',
        fileName: file.clientName.slice(0, 255),
        fileMime:
          file.type && file.subtype ? `${file.type}/${file.subtype}` : 'application/octet-stream',
        fileSize: file.size,
        fileStorage: stored.storage,
        fileKey: stored.key,
      })
    } else {
      // Message texte
      const { content } = await request.validateUsing(messageValidator)

      message = await Message.create({
        conversationId: conversation.id,
        senderId: auth.user!.id,
        content,
      })
    }

    conversation.lastMessageAt = DateTime.now()
    await conversation.save()

    // Envoi du message à tous les abonnés du canal de cette conversation
    const payload = messagePayload(message, auth.user!)
    transmit.broadcast(`conversations/${conversation.id}/messages`, payload)

    await conversation.notifyMembers(auth.user!.id)

    // Envoi depuis la page (sans rechargement) : on répond en JSON
    if (wantsJson) {
      return response.status(201).json(payload)
    }

    return response.redirect().toRoute('conversations.show', { id: conversation.id })
  }
  async destroy({ response, params, auth, logger }: HttpContext) {
    const message = await Message.findOrFail(params.id)
    const conversation = await Conversation.findOrFail(message.conversationId)

    if (message.senderId !== auth.user!.id || !(await conversation.isMember(auth.user!))) {
      throw new ForbiddenException()
    }

    const deletedAt = DateTime.now()
    message.deletedAt = deletedAt

    // Le fichier joint est effacé du stockage : il n'est plus accessible à personne
    if (message.fileStorage && message.fileKey) {
      try {
        await deleteFile(message.fileStorage, message.fileKey)
        message.fileKey = null
      } catch (error) {
        logger.error({ err: error }, "Échec de la suppression d'un fichier joint")
      }
    }
    await message.save()

    transmit.broadcast(`conversations/${message.conversationId}/messages`, {
      type: 'deleted',
      id: message.id,
      deletedAt: deletedAt.toFormat('dd/MM à HH:mm'),
    })
    await conversation.notifyMembers(auth.user!.id)

    return response.redirect().toRoute('conversations.show', { id: message.conversationId })
  }

  async update({ params, request, response, auth, session }: HttpContext) {
    const message = await Message.findOrFail(params.id)
    const conversation = await Conversation.findOrFail(message.conversationId)

    // Seul l'auteur, sur un message non supprimé, et encore membre
    if (
      message.senderId !== auth.user!.id ||
      message.deletedAt ||
      !(await conversation.isMember(auth.user!))
    ) {
      throw new ForbiddenException()
    }

    // Modifier un message revient à envoyer un nouveau texte : interdit en cas de blocage
    const blocked = await blockedReason(conversation, auth.user!)
    if (blocked) {
      session.flash('error', blocked)
      return response.redirect().toRoute('conversations.show', { id: conversation.id })
    }

    const { content } = await request.validateUsing(messageValidator)

    message.content = content
    message.editedAt = DateTime.now()
    await message.save()

    transmit.broadcast(`conversations/${conversation.id}/messages`, {
      type: 'edited',
      id: message.id,
      content: message.content,
    })
    await conversation.notifyMembers(auth.user!.id)

    return response.redirect().toRoute('conversations.show', { id: conversation.id })
  }
}
