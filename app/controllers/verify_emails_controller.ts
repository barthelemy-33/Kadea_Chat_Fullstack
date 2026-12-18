import type { HttpContext } from '@adonisjs/core/http'
import { DateTime } from 'luxon'
import User from '#models/user'
import UserToken from '#models/user_token'
import { resendVerificationValidator } from '#validators/user'
import { secondsBeforeResend, sendVerificationEmail } from '#services/email_verification'

export default class VerifyEmailsController {
  /**
   * Confirmation de l'adresse quand on clique sur le lien reçu
   */
  async handle({ params, response, session }: HttpContext) {
    const userToken = await UserToken.findValid(params.token, 'verify_email')

    if (!userToken) {
      session.flash(
        'error',
        'Ce lien est invalide ou a expiré. Demande un nouveau lien de confirmation.'
      )
      return response.redirect().toRoute('verify_email.resend')
    }

    // Confirmation de l'utilisateur
    const user = userToken.user
    user.emailVerifiedAt = DateTime.now()
    await user.save()

    // Marquer le token comme utilisé
    userToken.usedAt = DateTime.now()
    await userToken.save()

    session.flash('success', 'Ton adresse e-mail est confirmée, tu peux te connecter.')
    return response.redirect().toRoute('session.create')
  }

  /**
   * Page « Renvoyer le lien de confirmation »
   */
  async create({ view, request }: HttpContext) {
    return view.render('pages/auth/resend_verification', {
      email: String(request.input('email', '')),
    })
  }

  /**
   * Envoi d'un nouveau lien de confirmation
   */
  async store({ request, response, session, logger }: HttpContext) {
    const { email } = await request.validateUsing(resendVerificationValidator)
    const user = await User.findBy('email', email)

    // On n'envoie rien si le compte n'existe pas ou est déjà confirmé,
    // mais le message est le même : on ne révèle pas quelles adresses sont inscrites
    if (user && !user.emailVerifiedAt) {
      const wait = await secondsBeforeResend(user)
      if (wait > 0) {
        session.flash(
          'error',
          `Un lien vient déjà d'être envoyé. Patiente ${wait} seconde${wait > 1 ? 's' : ''} avant de réessayer.`
        )
        return response.redirect().toRoute('verify_email.resend', {}, { qs: { email } })
      }

      try {
        await sendVerificationEmail(user)
      } catch (error) {
        logger.error({ err: error }, "Échec de l'envoi du lien de confirmation")
        session.flash('error', "L'envoi de l'e-mail a échoué, réessaie dans un instant.")
        return response.redirect().toRoute('verify_email.resend', {}, { qs: { email } })
      }
    }

    session.flash(
      'success',
      "Si cette adresse attend une confirmation, un nouveau lien vient d'être envoyé. Pense à regarder dans les spams."
    )
    return response.redirect().toRoute('session.create')
  }
}
