import { DateTime } from 'luxon'
import mail from '@adonisjs/mail/services/main'
import env from '#start/env'
import type User from '#models/user'
import UserToken from '#models/user_token'
import VerifyEmailNotification from '#mails/verify_email_notification'

/**
 * Délai minimal entre deux envois du lien de confirmation, pour éviter
 * qu'on inonde une boîte mail (ou le service d'envoi) en cliquant en boucle
 */
export const RESEND_DELAY_SECONDS = 60

/**
 * Nombre de secondes à attendre avant de pouvoir renvoyer un lien
 * (0 si l'envoi est possible tout de suite)
 */
export async function secondsBeforeResend(user: User) {
  const last = await UserToken.query()
    .where('userId', user.id)
    .where('type', 'verify_email')
    .orderBy('createdAt', 'desc')
    .first()

  if (!last) {
    return 0
  }

  const elapsed = DateTime.now().diff(last.createdAt, 'seconds').seconds
  return Math.max(0, Math.ceil(RESEND_DELAY_SECONDS - elapsed))
}

/**
 * Crée un nouveau lien de confirmation et l'envoie par e-mail.
 * Les anciens liens encore valides sont désactivés : seul le dernier fonctionne.
 */
export async function sendVerificationEmail(user: User) {
  await UserToken.query()
    .where('userId', user.id)
    .where('type', 'verify_email')
    .whereNull('usedAt')
    .update({ usedAt: DateTime.now().toSQL() })

  const token = await UserToken.generate(user, 'verify_email')
  const verifyUrl = `${env.get('APP_URL')}/verify-email/${token}`
  await mail.send(new VerifyEmailNotification(user, verifyUrl))
}
