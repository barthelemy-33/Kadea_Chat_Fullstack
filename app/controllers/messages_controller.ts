import ForbiddenException from '#exceptions/forbidden_exception'
import Conversation from '#models/conversation'
import type { HttpContext } from '@adonisjs/core/http'
import { messageValidator } from '#validators/message'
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
  async store({ request, response, params, auth, session }: HttpContext) {
    // Recherche de la conversation

    const conversation = await Conversation.findOrFail(params.id)

    // Verification d'user s'il fait partir une conversation

    if (!(await conversation.isMember(auth.user!))) {
      throw new ForbiddenException()
    }

    // Pas d'envoi entre deux personnes dont l'une a bloqué l'autre

    const blocked = await blockedReason(conversation, auth.user!)
    if (blocked) {
      if (request.header('accept')?.includes('application/json')) {
        return response.forbidden({ message: blocked })
      }
      session.flash('error', blocked)
      return response.redirect().toRoute('conversations.show', { id: conversation.id })
    }

    // Verification du message

    const { content } = await request.validateUsing(messageValidator)

    // Creation du message

    const message = await Message.create({
      conversationId: conversation.id,
      senderId: auth.user!.id,
      content,
    })

    conversation.lastMessageAt = DateTime.now()
    await conversation.save()

    // Envoi du message à tous les abonnés du canal de cette conversation
    transmit.broadcast(`conversations/${conversation.id}/messages`, {
      type: 'new',
      id: message.id,
      senderId: auth.user!.id,
      content: message.content,
      senderName: auth.user!.fullName || auth.user!.email,
      time: message.createdAt.toFormat('HH:mm'),
    })

    await conversation.notifyMembers(auth.user!.id)

    // Envoi depuis la page (sans rechargement) : on répond en JSON
    if (request.header('accept')?.includes('application/json')) {
      return response.status(201).json({
        id: message.id,
        senderId: auth.user!.id,
        content: message.content,
        senderName: auth.user!.fullName || auth.user!.email,
        time: message.createdAt.toFormat('HH:mm'),
      })
    }

    return response.redirect().toRoute('conversations.show', { id: conversation.id })
  }
  async destroy({ response, params, auth }: HttpContext) {
    const message = await Message.findOrFail(params.id)
    const conversation = await Conversation.findOrFail(message.conversationId)

    if (message.senderId !== auth.user!.id || !(await conversation.isMember(auth.user!))) {
      throw new ForbiddenException()
    }

    const deletedAt = DateTime.now()
    message.deletedAt = deletedAt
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
