import ForbiddenException from '#exceptions/forbidden_exception'
import type { HttpContext } from '@adonisjs/core/http'
import User from '#models/user'
import Conversation from '#models/conversation'
import Message from '#models/message'
import { groupValidator, userIdValidator } from '#validators/conversation'
import { buildConversationItems } from '#services/conversation_list'
import transmit from '@adonisjs/transmit/services/main'
import UserBlock from '#models/user_block'
import { deliveredAtLeast } from '#services/delivery'
import { attachmentOf } from '#services/message_payload'
import { FILE_EXTNAMES } from '#services/file_storage'

export default class ConversationsController {
  async index({ auth, view, request }: HttpContext) {
    const q = String(request.input('q', '')).trim()
    let results: User[] = []

    if (q.length >= 2) {
      results = await User.query()
        .whereNot('id', auth.user!.id)
        .whereNotNull('emailVerifiedAt')
        .where((query) => {
          query.whereILike('fullName', `%${q}%`).orWhereILike('email', `%${q}%`)
        })
        .orderBy('fullName')
        .limit(10)
    }

    const conversationItems = await buildConversationItems(auth.user!)

    return view.render('pages/dashboard', { conversationItems, results, q })
  }

  async newGroup({ auth, view }: HttpContext) {
    const users = await User.query()
      .whereNot('id', auth.user!.id)
      .whereNotNull('emailVerifiedAt')
      .orderBy('fullName')

    const conversationItems = await buildConversationItems(auth.user!)

    return view.render('pages/groups/new', { users, conversationItems })
  }

  async directory({ auth, view, request }: HttpContext) {
    const q = String(request.input('q', '')).trim()

    const query = User.query()
      .whereNot('id', auth.user!.id)
      .whereNotNull('emailVerifiedAt')
      .orderBy('fullName')

    if (q.length >= 1) {
      query.where((builder) => {
        builder.whereILike('fullName', `%${q}%`).orWhereILike('email', `%${q}%`)
      })
    }

    const users = await query
    const conversationItems = await buildConversationItems(auth.user!)

    return view.render('pages/users', { users, conversationItems, q })
  }

  async store({ auth, request, response, session }: HttpContext) {
    const me = auth.user!
    const { userId } = await request.validateUsing(userIdValidator)
    const other = await User.find(userId)

    if (!other || other.id === me.id) {
      session.flash('error', 'Une erreur est survenue, réessaie.')
      return response.redirect().toRoute('dashboard')
    }

    const conversation = await Conversation.findOrCreatePrivate(me, other)
    await conversation.notifyMembers(me.id)

    return response.redirect().toRoute('conversations.show', { id: conversation.id })
  }

  async show({ auth, view, params }: HttpContext) {
    const conversation = await Conversation.findOrFail(params.id)
    if (!(await conversation.isMember(auth.user!))) {
      throw new ForbiddenException()
    }

    const messages = await conversation
      .related('messages')
      .query()
      .preload('sender')
      .orderBy('createdAt', 'asc')

    // J'ouvre la conversation : tout est lu jusqu'au dernier message
    if (messages.length > 0) {
      const lastId = messages[messages.length - 1].id

      await conversation
        .related('members')
        .pivotQuery()
        .where('user_id', auth.user!.id)
        .update({
          last_read_message_id: lastId,
          last_delivered_message_id: deliveredAtLeast(lastId),
        })

      // Les autres voient leurs coches passer à « lu »
      transmit.broadcast(`conversations/${conversation.id}/messages`, {
        type: 'read',
        userId: auth.user!.id,
        upTo: lastId,
      })
      await conversation.notifyMembers(auth.user!.id)
    }

    const members = await conversation
      .related('members')
      .query()
      .whereNull('conversation_members.left_at')
      .orderBy('fullName')

    const memberItems = []
    let title = conversation.name || 'Groupe'

    for (const member of members) {
      memberItems.push({
        id: member.id,
        name: member.fullName || member.email,
        role: member.$extras.pivot_role,
      })

      if (conversation.type === 'private' && member.id !== auth.user!.id) {
        title = member.fullName || member.email
      }
    }

    // Où en sont la réception et la lecture des autres membres ?
    const { reads: readMap, delivered: deliveredMap } = this.progressOf(members, auth.user!.id)
    const minRead = this.minOf(readMap)
    const minDelivered = this.minOf(deliveredMap)

    // Blocage, seulement pour une conversation privée
    const partnerId = conversation.partnerId(auth.user!.id)
    const block = partnerId
      ? await UserBlock.between(auth.user!.id, partnerId)
      : { iBlocked: false, blockedMe: false, any: false }

    const currentIds = []
    for (const item of memberItems) {
      currentIds.push(item.id)
    }

    const candidates = await User.query()
      .whereNotNull('emailVerifiedAt')
      .whereNotIn('id', currentIds)
      .orderBy('fullName')

    const isAdmin = await conversation.isAdmin(auth.user!)
    const conversationItems = await buildConversationItems(auth.user!)

    let current = null
    for (const item of conversationItems) {
      if (item.id === conversation.id) {
        current = item
      }
    }

    return view.render('pages/conversations/show', {
      conversation,
      messages,
      me: auth.user!.id,
      title,
      memberItems,
      isAdmin,
      candidates,
      conversationItems,
      current,
      minRead,
      minDelivered,
      partnerId,
      block,
      readJson: JSON.stringify(readMap),
      deliveredJson: JSON.stringify(deliveredMap),
      attachmentOf,
      acceptedFiles: FILE_EXTNAMES.map((ext) => '.' + ext).join(','),
    })
  }

  /**
   * Marque la conversation comme lue (appelée quand un message arrive
   * pendant que la conversation est ouverte)
   */
  async markRead({ auth, params, response }: HttpContext) {
    const conversation = await Conversation.findOrFail(params.id)
    if (!(await conversation.isMember(auth.user!))) {
      throw new ForbiddenException()
    }

    const last = await Message.query()
      .where('conversationId', conversation.id)
      .orderBy('id', 'desc')
      .first()

    if (last) {
      await conversation
        .related('members')
        .pivotQuery()
        .where('user_id', auth.user!.id)
        .update({
          last_read_message_id: last.id,
          last_delivered_message_id: deliveredAtLeast(last.id),
        })

      transmit.broadcast(`conversations/${conversation.id}/messages`, {
        type: 'read',
        userId: auth.user!.id,
        upTo: last.id,
      })
    }
    await conversation.notifyMembers(auth.user!.id)

    return response.noContent()
  }

  async storeGroup({ auth, request, response }: HttpContext) {
    const { name, memberIds } = await request.validateUsing(groupValidator)
    const conversation = await Conversation.createGroup(auth.user!, name, memberIds)
    await conversation.notifyMembers(auth.user!.id)

    return response.redirect().toRoute('conversations.show', { id: conversation.id })
  }

  async reads({ auth, params, response }: HttpContext) {
    const conversation = await Conversation.findOrFail(params.id)
    if (!(await conversation.isMember(auth.user!))) {
      throw new ForbiddenException()
    }

    const members = await conversation
      .related('members')
      .query()
      .whereNull('conversation_members.left_at')

    return response.json(this.progressOf(members, auth.user!.id))
  }

  /**
   * Pour chaque autre membre : dernier message lu et dernier message reçu
   * (un message lu est forcément reçu)
   */
  private progressOf(members: User[], meId: number) {
    const reads: Record<number, number> = {}
    const delivered: Record<number, number> = {}

    for (const member of members) {
      if (member.id === meId) {
        continue
      }
      const read = member.$extras.pivot_last_read_message_id || 0
      const received = member.$extras.pivot_last_delivered_message_id || 0
      reads[member.id] = read
      delivered[member.id] = Math.max(read, received)
    }

    return { reads, delivered }
  }

  /**
   * Le plus petit identifiant : un message est lu (ou reçu) quand TOUS les autres l'ont lu (ou reçu)
   */
  private minOf(map: Record<number, number>) {
    const values = Object.values(map)
    return values.length > 0 ? Math.min(...values) : 0
  }

  async typing({ auth, params, response }: HttpContext) {
    const conversation = await Conversation.findOrFail(params.id)
    if (!(await conversation.isMember(auth.user!))) {
      throw new ForbiddenException()
    }

    const partnerId = conversation.partnerId(auth.user!.id)
    if (partnerId) {
      const block = await UserBlock.between(auth.user!.id, partnerId)
      if (block.any) {
        return response.noContent()
      }
    }

    transmit.broadcast(`conversations/${conversation.id}/messages`, {
      type: 'typing',
      userId: auth.user!.id,
      name: auth.user!.fullName || auth.user!.email,
    })

    return response.noContent()
  }
}
