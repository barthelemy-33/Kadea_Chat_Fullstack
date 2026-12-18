import User from '#models/user'
import { signupValidator } from '#validators/user'
import type { HttpContext } from '@adonisjs/core/http'
import { sendVerificationEmail } from '#services/email_verification'

export default class NewAccountController {
  /**
   * Display the signup page
   */
  async create({ view }: HttpContext) {
    return view.render('pages/auth/signup')
  }

  /**
   * Create a new user account and send a confirmation email
   */
  async store({ request, response, session, logger }: HttpContext) {
    const { fullName, email, password } = await request.validateUsing(signupValidator)
    const user = await User.create({ fullName, email, password })

    // Le compte est créé même si l'e-mail ne part pas : l'utilisateur pourra redemander le lien
    try {
      await sendVerificationEmail(user)
    } catch (error) {
      logger.error({ err: error }, "Échec de l'envoi du lien de confirmation à l'inscription")
      session.flash(
        'error',
        "Ton compte est créé, mais l'e-mail de confirmation n'a pas pu partir. Demande un nouveau lien."
      )
      return response.redirect().toRoute('verify_email.resend', {}, { qs: { email: user.email } })
    }

    session.flash(
      'success',
      'Compte créé ! Vérifie ta boîte mail pour confirmer ton adresse (pense aux spams).'
    )
    return response.redirect().toRoute('session.create')
  }
}
