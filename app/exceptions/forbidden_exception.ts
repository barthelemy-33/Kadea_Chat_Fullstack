import { Exception } from '@adonisjs/core/exceptions'

/**
 * Levée quand un utilisateur tente d'accéder à une ressource
 * qui ne lui appartient pas (conversation, message, groupe).
 * Affiche la page 403 en production.
 */
export default class ForbiddenException extends Exception {
  static status = 403
  static code = 'E_FORBIDDEN'
  static message = 'Accès refusé'
}
