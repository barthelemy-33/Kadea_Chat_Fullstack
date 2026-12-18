import { randomUUID } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { mkdir, rm } from 'node:fs/promises'
import { Readable } from 'node:stream'
import app from '@adonisjs/core/services/app'
import type { MultipartFile } from '@adonisjs/core/bodyparser'
import env from '#start/env'
import cloudinary from '#services/cloudinary'

/**
 * Formats acceptés pour les fichiers joints
 */
export const IMAGE_EXTNAMES = ['jpg', 'jpeg', 'png', 'gif', 'webp']
export const DOCUMENT_EXTNAMES = [
  'pdf',
  'doc',
  'docx',
  'xls',
  'xlsx',
  'ppt',
  'pptx',
  'odt',
  'ods',
  'txt',
  'csv',
  'zip',
]
export const FILE_EXTNAMES = [...IMAGE_EXTNAMES, ...DOCUMENT_EXTNAMES]
export const MAX_FILE_SIZE = '10mb'

/**
 * Types que le navigateur peut afficher sans risque (les autres sont toujours téléchargés)
 */
const INLINE_MIMES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'application/pdf']

export function isImage(extname: string | undefined) {
  return !!extname && IMAGE_EXTNAMES.includes(extname.toLowerCase())
}

export function canDisplayInline(mime: string | null) {
  return !!mime && INLINE_MIMES.includes(mime)
}

/**
 * Avec Cloudinary configuré (production), les fichiers y sont stockés en mode
 * « authenticated » : ils n'ont pas d'adresse publique. Sinon (développement),
 * ils sont rangés dans le dossier storage/uploads du projet.
 */
function useCloudinary() {
  return !!(
    env.get('CLOUDINARY_CLOUD_NAME') &&
    env.get('CLOUDINARY_API_KEY') &&
    env.get('CLOUDINARY_API_SECRET')
  )
}

const uploadsDir = () => app.makePath('storage/uploads')

/**
 * Enregistre un fichier reçu et renvoie où il est rangé
 */
export async function saveFile(file: MultipartFile) {
  // Nom aléatoire : le nom d'origine n'est jamais utilisé pour ranger le fichier
  const name = `${randomUUID()}.${file.extname}`

  if (useCloudinary()) {
    const result = await cloudinary.uploader.upload(file.tmpPath!, {
      resource_type: 'raw',
      type: 'authenticated',
      public_id: `kadea-chat/files/${name}`,
    })
    return { storage: 'cloudinary', key: result.public_id }
  }

  await mkdir(uploadsDir(), { recursive: true })
  await file.move(uploadsDir(), { name })
  return { storage: 'local', key: name }
}

/**
 * Lit un fichier stocké, sous forme de flux (le serveur le transmet au navigateur)
 */
export async function readFile(storage: string, key: string): Promise<Readable> {
  if (storage === 'cloudinary') {
    // Lien signé, valable 5 minutes, utilisé uniquement par le serveur
    const url = cloudinary.utils.private_download_url(key, '', {
      resource_type: 'raw',
      type: 'authenticated',
      expires_at: Math.floor(Date.now() / 1000) + 300,
    })
    const response = await fetch(url)
    if (!response.ok || !response.body) {
      throw new Error(`Cloudinary a répondu ${response.status}`)
    }
    return Readable.fromWeb(response.body as any)
  }

  // Le nom est généré par nous (uuid.ext) : on refuse tout autre format par prudence
  if (!/^[0-9a-f-]{36}\.[a-z0-9]{1,5}$/.test(key)) {
    throw new Error('Clé de fichier invalide')
  }
  return createReadStream(`${uploadsDir()}/${key}`)
}

/**
 * Supprime un fichier stocké (message supprimé). Une erreur ici n'est pas bloquante.
 */
export async function deleteFile(storage: string, key: string) {
  if (storage === 'cloudinary') {
    await cloudinary.uploader.destroy(key, { resource_type: 'raw', type: 'authenticated' })
    return
  }
  if (/^[0-9a-f-]{36}\.[a-z0-9]{1,5}$/.test(key)) {
    await rm(`${uploadsDir()}/${key}`, { force: true })
  }
}
