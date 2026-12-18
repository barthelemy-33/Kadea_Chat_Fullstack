import type Message from '#models/message'
import type User from '#models/user'

/**
 * Taille lisible : « 850 Ko », « 2,4 Mo »
 */
export function formatSize(bytes: number | null) {
  if (!bytes) return ''
  if (bytes < 1024) return `${bytes} o`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} Ko`
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} Mo`
}

/**
 * Fichier joint d'un message, tel que l'affichent la page et le JavaScript
 */
export function attachmentOf(message: Message) {
  if (!message.fileName || message.deletedAt) {
    return null
  }
  const extname = message.fileName.split('.').pop()?.toUpperCase() || ''
  return {
    name: message.fileName,
    size: formatSize(message.fileSize),
    extname,
    isImage: message.type === 'image',
    url: `/attachments/${message.id}`,
    downloadUrl: `/attachments/${message.id}?download=1`,
  }
}

/**
 * Données d'un nouveau message envoyées au navigateur (réponse JSON et temps réel)
 */
export function messagePayload(message: Message, sender: User) {
  return {
    type: 'new',
    id: message.id,
    senderId: sender.id,
    content: message.content || '',
    senderName: sender.fullName || sender.email,
    time: message.createdAt.toFormat('HH:mm'),
    attachment: attachmentOf(message),
  }
}
