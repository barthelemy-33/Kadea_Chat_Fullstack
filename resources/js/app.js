import { Transmit } from '@adonisjs/transmit-client'
import Alpine from 'alpinejs'

// Affiche le sous-titre de l'en-tête : « écrit… », « en ligne » ou le texte normal
function renderSubtitle() {
  const sub = document.querySelector('.kc-conv__sub')
  if (!sub) {
    return
  }

  sub.classList.remove('kc-typing', 'kc-online-text')

  if (sub.dataset.typing) {
    sub.textContent = sub.dataset.typing
    sub.classList.add('kc-typing')
  } else if (sub.dataset.online === '1') {
    sub.textContent = 'en ligne'
    sub.classList.add('kc-online-text')
  } else {
    sub.textContent = sub.dataset.default || ''
  }
}

// --- Fichiers joints -------------------------------------------------------

// Mêmes règles que le serveur (qui revérifie tout) : on prévient tout de suite l'utilisateur
const FILE_EXTNAMES = [
  'jpg',
  'jpeg',
  'png',
  'gif',
  'webp',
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
const MAX_FILE_BYTES = 10 * 1024 * 1024

const ICON_FILE =
  '<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/></svg>'
const ICON_DOWNLOAD =
  '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/></svg>'

function formatSize(bytes) {
  if (bytes < 1024) return bytes + ' o'
  if (bytes < 1024 * 1024) return Math.round(bytes / 1024) + ' Ko'
  return (bytes / (1024 * 1024)).toFixed(1).replace('.', ',') + ' Mo'
}

// Même rendu que resources/views/partials/attachment.edge (les textes sont posés comme du texte)
function buildAttachment(attachment, onImageLoad) {
  if (!attachment) {
    return null
  }

  if (attachment.isImage) {
    const link = document.createElement('a')
    link.className = 'kc-attach-img'
    link.setAttribute('data-attachment', '')
    link.href = attachment.url
    link.target = '_blank'
    link.rel = 'noopener'
    const img = document.createElement('img')
    img.src = attachment.url
    img.alt = attachment.name
    img.loading = 'lazy'
    if (onImageLoad) {
      img.addEventListener('load', onImageLoad, { once: true })
    }
    link.append(img)
    return link
  }

  const card = document.createElement('div')
  card.className = 'kc-file'
  card.setAttribute('data-attachment', '')

  const icon = document.createElement('span')
  icon.className = 'kc-file__icon'
  icon.innerHTML = ICON_FILE

  const info = document.createElement('a')
  info.className = 'kc-file__info'
  info.href = attachment.url
  info.target = '_blank'
  info.rel = 'noopener'
  const name = document.createElement('span')
  name.className = 'kc-file__name'
  name.textContent = attachment.name
  const meta = document.createElement('span')
  meta.className = 'kc-file__meta'
  meta.textContent = attachment.extname + ' · ' + attachment.size
  info.append(name, meta)

  const download = document.createElement('a')
  download.className = 'kc-file__dl'
  download.href = attachment.downloadUrl
  download.setAttribute('download', '')
  download.setAttribute('aria-label', 'Télécharger ' + attachment.name)
  download.innerHTML = ICON_DOWNLOAD

  card.append(icon, info, download)
  return card
}

Alpine.data('alert', function () {
  return {
    isVisible: false,
    dismiss() {
      this.isVisible = false
    },
    init() {
      setTimeout(() => {
        this.isVisible = true
      }, 80)
      setTimeout(() => {
        this.dismiss()
      }, 5000)
    },
  }
})

Alpine.data('themeToggle', function () {
  return {
    theme: 'light',
    init() {
      this.theme = this.$el.dataset.initialTheme || 'light'
    },
    toggle() {
      const next = this.theme === 'dark' ? 'light' : 'dark'
      this.theme = next
      document.documentElement.setAttribute('data-theme', next)
      document.cookie = `app_theme=${next}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`
    },
  }
})

Alpine.data('chatRoom', function (channel, csrfToken, me, isGroup, initialReads, initialDelivered) {
  return {
    reads: initialReads || {},
    delivered: initialDelivered || {},
    sending: false,
    async init() {
      // 1. Se placer sur le bon message (protégé : une erreur ici ne bloque rien)
      try {
        const input = document.querySelector('.kc-composer input[name="content"]')
        if (input) {
          input.addEventListener('input', () => this.notifyTyping())
        }
        const composer = document.querySelector('.kc-composer')
        if (composer) {
          composer.addEventListener('submit', (event) => this.send(event))

          // Le bouton d'envoi ne doit pas faire perdre le focus au champ (clavier ouvert)
          const sendButton = composer.querySelector('.kc-send')
          if (sendButton) {
            sendButton.addEventListener('mousedown', (event) => event.preventDefault())
          }
        }
        this.setupAttachments()

        const wanted = window.location.hash
          ? document.getElementById(window.location.hash.slice(1))
          : null

        // Les images s'affichent après le défilement initial : on redescend quand elles arrivent
        if (!wanted) {
          for (const img of this.$refs.list.querySelectorAll('.kc-attach-img img')) {
            if (!img.complete) {
              img.addEventListener('load', () => this.scrollDown(), { once: true })
            }
          }
        }

        if (wanted) {
          this.$nextTick(() => {
            wanted.scrollIntoView({ block: 'center' })
            wanted.classList.add('kc-msg--flash')
            setTimeout(() => wanted.classList.remove('kc-msg--flash'), 2600)
          })
        } else {
          this.scrollDown()
        }
      } catch (error) {
        console.error('Kadea : défilement', error)
      }

      // 2. L'abonnement aux messages : le plus important, avant tout le reste
      const transmit = new Transmit({
        baseUrl: window.location.origin,
        beforeSubscribe: (request) => {
          request.headers.set('X-CSRF-TOKEN', csrfToken)
        },
        beforeUnsubscribe: (request) => {
          request.headers.set('X-CSRF-TOKEN', csrfToken)
        },
      })
      const subscription = transmit.subscription(channel)
      await subscription.create()
      console.log('Kadea : abonné au canal', channel)

      subscription.onMessage((data) => {
        try {
          if (data.type === 'deleted') {
            this.markDeleted(data)
          } else if (data.type === 'edited') {
            this.markEdited(data)
          } else if (data.type === 'read') {
            this.onRead(data)
          } else if (data.type === 'delivered') {
            this.onDelivered(data)
          } else if (data.type === 'block_changed') {
            // Blocage ou déblocage par l'autre personne : la zone de saisie change
            if (data.by !== me) {
              window.location.reload()
            }
          } else if (data.type === 'typing') {
            this.onTyping(data)
          } else if (data.type === 'member_added' || data.type === 'member_removed') {
            this.membersChanged(data)
          } else {
            this.addMessage(data)
          }
        } catch (error) {
          console.error('Kadea : événement ignoré', data, error)
        }
      })

      // 3. Les options de confort, protégées : elles ne bloquent jamais les messages
      try {
        this.refreshReads()
      } catch (error) {
        console.error('Kadea : options de confort', error)
      }
    },

    setupAttachments() {
      const composer = document.querySelector('.kc-composer')
      const input = composer && composer.querySelector('[data-attach-input]')
      if (!input) {
        return
      }

      input.addEventListener('change', () => {
        const file = input.files[0]
        this.showError('')
        if (!file) {
          this.clearAttachment()
          return
        }

        const extname = (file.name.split('.').pop() || '').toLowerCase()
        if (!FILE_EXTNAMES.includes(extname)) {
          this.clearAttachment()
          this.showError(
            'Format non accepté. Envoie une image (JPG, PNG, GIF, WebP) ou un document (PDF, Word, Excel, PowerPoint, OpenDocument, TXT, CSV, ZIP).'
          )
          return
        }
        if (file.size > MAX_FILE_BYTES) {
          this.clearAttachment()
          this.showError('Le fichier est trop lourd (maximum 10 Mo).')
          return
        }

        composer.querySelector('[data-attach-name]').textContent = file.name
        composer.querySelector('[data-attach-size]').textContent = formatSize(file.size)
        composer.querySelector('[data-attach-preview]').hidden = false
        this.refreshExtra()
        composer.querySelector('input[name="content"]').placeholder =
          'Ajoute une légende (facultatif)'
      })

      composer.querySelector('[data-attach-clear]').addEventListener('click', () => {
        this.clearAttachment()
      })
    },

    clearAttachment() {
      const composer = document.querySelector('.kc-composer')
      if (!composer) {
        return
      }
      composer.querySelector('[data-attach-input]').value = ''
      composer.querySelector('[data-attach-preview]').hidden = true
      composer.querySelector('input[name="content"]').placeholder = 'Écris un message'
      this.refreshExtra()
    },

    showError(message) {
      const el = document.querySelector('[data-composer-error]')
      if (!el) {
        return
      }
      el.textContent = message
      el.hidden = !message
      this.refreshExtra()
    },

    refreshExtra() {
      const extra = document.querySelector('[data-composer-extra]')
      if (extra) {
        const preview = extra.querySelector('[data-attach-preview]')
        const error = extra.querySelector('[data-composer-error]')
        extra.hidden = preview.hidden && error.hidden
      }
    },

    scrollDown() {
      this.$nextTick(() => {
        const box = this.$refs.scroller
        if (box) {
          box.scrollTop = box.scrollHeight
        }
      })
    },

    async refreshReads() {
      try {
        const id = channel.split('/')[1]
        const response = await fetch('/conversations/' + id + '/reads', {
          credentials: 'same-origin',
          headers: { Accept: 'application/json' },
        })
        if (!response.ok) {
          return
        }

        const fresh = await response.json()
        for (const userId of Object.keys(fresh.reads || {})) {
          this.reads[userId] = Math.max(this.reads[userId] || 0, fresh.reads[userId])
        }
        for (const userId of Object.keys(fresh.delivered || {})) {
          this.delivered[userId] = Math.max(this.delivered[userId] || 0, fresh.delivered[userId])
        }
        this.updateTicks()
      } catch (error) {
        // Pas grave : les coches seront mises à jour au prochain événement
      }
    },

    onRead(data) {
      // Mes propres lectures ne concernent pas mes coches
      if (data.userId === me) {
        return
      }
      const previous = this.reads[data.userId] || 0
      this.reads[data.userId] = Math.max(previous, data.upTo)
      // Un message lu est forcément reçu
      this.delivered[data.userId] = Math.max(this.delivered[data.userId] || 0, data.upTo)
      this.updateTicks()
    },

    onDelivered(data) {
      if (data.userId === me) {
        return
      }
      this.delivered[data.userId] = Math.max(this.delivered[data.userId] || 0, data.upTo)
      this.updateTicks()
    },

    updateTicks() {
      // Un message est reçu (ou lu) quand TOUS les autres membres l'ont reçu (ou lu)
      const minOf = (map) => {
        const values = Object.values(map)
        return values.length > 0 ? Math.min(...values) : 0
      }
      const minRead = minOf(this.reads)
      const minDelivered = Math.max(minRead, minOf(this.delivered))

      const ticks = this.$refs.list.querySelectorAll('[data-ticks]')
      for (const el of ticks) {
        const id = Number(el.getAttribute('data-id'))
        const read = id <= minRead
        const delivered = id <= minDelivered

        // ✓ envoyé, ✓✓ gris reçu, ✓✓ bleu lu
        el.textContent = delivered ? '✓✓' : '✓'
        el.title = read ? 'Lu' : delivered ? 'Reçu' : 'Envoyé'
        el.classList.toggle('kc-ticks--read', read)
      }
    },
    markRead() {
      const id = channel.split('/')[1]
      fetch('/conversations/' + id + '/read', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'X-CSRF-TOKEN': csrfToken },
      }).catch(() => {})
    },

    notifyTyping() {
      const now = Date.now()
      if (now - (this.lastTyping || 0) < 2500) {
        return
      }
      this.lastTyping = now

      const id = channel.split('/')[1]
      fetch('/conversations/' + id + '/typing', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'X-CSRF-TOKEN': csrfToken },
      }).catch(() => {})
    },

    onTyping(data) {
      if (data.userId === me) {
        return
      }

      // Dans l'en-tête
      const sub = document.querySelector('.kc-conv__sub')
      if (sub) {
        sub.dataset.typing = isGroup ? data.name + ' écrit…' : 'écrit…'
        renderSubtitle()
      }

      // Dans une bulle, en bas de la discussion
      const bubble = this.$refs.typing
      if (bubble) {
        const box = this.$refs.scroller
        const nearBottom = box ? box.scrollHeight - box.scrollTop - box.clientHeight < 140 : true

        bubble.querySelector('.kc-typing__who').textContent = isGroup ? data.name : ''
        bubble.hidden = false

        if (nearBottom) {
          this.scrollDown()
        }
      }

      clearTimeout(this.typingTimer)
      this.typingTimer = setTimeout(() => this.stopTyping(), 3500)
    },

    stopTyping() {
      const sub = document.querySelector('.kc-conv__sub')
      if (sub) {
        delete sub.dataset.typing
        renderSubtitle()
      }

      if (this.$refs.typing) {
        this.$refs.typing.hidden = true
      }
    },

    addMessage(data) {
      // Déjà affiché : la réponse d'envoi et l'événement temps réel arrivent tous les deux
      if (document.getElementById('message-' + data.id)) {
        return
      }

      const box = this.$refs.scroller
      const nearBottom = box ? box.scrollHeight - box.scrollTop - box.clientHeight < 140 : true
      const mine = data.senderId === me

      if (this.$refs.empty) {
        this.$refs.empty.remove()
      }

      const row = mine ? this.buildOwnRow(data) : this.buildIncomingRow(data)
      this.$refs.list.appendChild(row)

      if (nearBottom || mine) {
        this.scrollDown()
      }

      if (mine) {
        this.updateTicks()
        // Ma liste de conversations doit afficher mon nouveau dernier message
        window.dispatchEvent(new CustomEvent('kc:refresh-list'))
      } else {
        this.markRead()
        this.stopTyping()
      }
    },

    markDeleted(data) {
      const block = document.getElementById('message-' + data.id)
      if (!block) {
        return
      }

      // Même rendu que celui du serveur pour un message supprimé
      const body = block.querySelector('[data-body]')
      const indication = document.createElement('em')
      indication.className = 'kc-deleted'
      indication.textContent = 'Ce message a été supprimé le ' + data.deletedAt
      body.replaceChildren(indication)

      body.classList.remove('kc-msg__text--empty')

      // Plus de fichier, de menu, de formulaire de modification, de mention « (modifié) » ni de coches
      for (const selector of [
        '[data-attachment]',
        '[data-delete]',
        '.kc-edit',
        '[data-edited]',
        '[data-ticks]',
      ]) {
        const el = block.querySelector(selector)
        if (el) {
          el.remove()
        }
      }

      // Le formulaire de modification était peut-être ouvert
      if (block._x_dataStack) {
        Alpine.$data(block).editing = false
      }
    },

    markEdited(data) {
      const block = document.getElementById('message-' + data.id)
      if (!block) {
        return
      }

      const body = block.querySelector('[data-body]')
      body.textContent = data.content
      body.classList.toggle('kc-msg__text--empty', !data.content)

      // Mon propre formulaire de modification garde le nouveau texte
      const field = block.querySelector('.kc-edit input[name="content"]')
      if (field) {
        field.value = data.content
      }

      if (!block.querySelector('[data-edited]')) {
        const mention = document.createElement('small')
        mention.setAttribute('data-edited', '')
        mention.textContent = '(modifié)'
        const edit = block.querySelector('.kc-edit')
        ;(edit || body).after(mention)
      }
    },

    membersChanged(data) {
      // Si c'est moi qui ai fait l'action, ma page se recharge déjà
      if (data.by === me) {
        return
      }

      // Si c'est moi qui suis retiré, je quitte la conversation
      if (data.type === 'member_removed' && data.userId === me) {
        window.location.href = '/dashboard'
        return
      }

      // Sinon, la liste des membres a changé : on recharge la page
      window.location.reload()
    },

    scrollIfNearBottom() {
      const box = this.$refs.scroller
      if (box && box.scrollHeight - box.scrollTop - box.clientHeight < 400) {
        this.scrollDown()
      }
    },

    buildIncomingRow(data) {
      const row = document.createElement('div')
      row.id = 'message-' + data.id
      row.className = 'kc-msg kc-msg--in'

      const bubble = document.createElement('div')
      bubble.className = 'kc-bubble'

      if (isGroup) {
        const author = document.createElement('div')
        author.className = 'kc-msg__author'
        author.textContent = data.senderName
        bubble.append(author)
      }

      const text = document.createElement('p')
      text.className = 'kc-msg__text' + (data.content ? '' : ' kc-msg__text--empty')
      text.setAttribute('data-body', '')
      text.textContent = data.content

      const meta = document.createElement('div')
      meta.className = 'kc-msg__meta'
      meta.textContent = data.time

      const attachment = buildAttachment(data.attachment, () => this.scrollIfNearBottom())
      if (attachment) {
        bubble.append(attachment)
      }
      bubble.append(text, meta)
      row.append(bubble)
      return row
    },

    buildOwnRow(data) {
      const row = document.createElement('div')
      row.id = 'message-' + data.id
      row.className = 'kc-msg kc-msg--out'
      row.setAttribute('x-data', '{ editing: false }')

      // Même structure que celle que le serveur affiche pour mes messages
      row.innerHTML = `
    <div data-delete class="kc-tools">
      <details class="kc-menu">
        <summary aria-label="Options du message">
          <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/></svg>
        </summary>
        <div class="kc-menu__panel">
          <button type="button" x-on:click="editing = true; $el.closest('details').open = false">Modifier</button>
          <form method="POST" action="/messages/${Number(data.id)}/delete">
            <input type="hidden" name="_csrf" />
            <button type="submit" class="kc-danger">Supprimer</button>
          </form>
        </div>
      </details>
    </div>
    <div class="kc-bubble">
      <p class="kc-msg__text" data-body x-show="!editing"></p>
      <div class="kc-edit" x-show="editing" x-cloak>
        <form method="POST" action="/messages/${Number(data.id)}/update">
          <input type="hidden" name="_csrf" />
          <input type="text" name="content" autocomplete="off" required maxlength="2000" />
          <div class="kc-edit__actions">
            <button type="button" x-on:click="editing = false">Annuler</button>
            <button type="submit" class="kc-edit__ok">Enregistrer</button>
          </div>
        </form>
      </div>
      <div class="kc-msg__meta">
        <span data-time></span>
        <span class="kc-ticks" data-ticks data-id="${Number(data.id)}">✓</span>
      </div>
    </div>
  `

      // Les textes venant de l'utilisateur sont posés comme du texte, jamais comme du code
      const body = row.querySelector('[data-body]')
      body.textContent = data.content
      if (!data.content) {
        body.classList.add('kc-msg__text--empty')
      }
      const attachment = buildAttachment(data.attachment, () => this.scrollDown())
      if (attachment) {
        body.before(attachment)
      }
      row.querySelector('input[name="content"]').value = data.content
      row.querySelector('[data-time]').textContent = data.time
      for (const field of row.querySelectorAll('input[name="_csrf"]')) {
        field.value = csrfToken
      }

      return row
    },

    async send(event) {
      event.preventDefault()

      const form = event.target
      const input = form.querySelector('input[name="content"]')
      const fileInput = form.querySelector('[data-attach-input]')
      const file = fileInput && fileInput.files[0]
      const content = input.value.trim()

      if ((!content && !file) || this.sending) {
        return
      }
      this.sending = true
      this.showError('')

      const sendButton = form.querySelector('.kc-send')
      if (sendButton) {
        sendButton.disabled = true
      }
      if (file) {
        input.placeholder = 'Envoi du fichier…'
      }

      try {
        let options
        if (file) {
          // Fichier joint : formulaire multipart (fichier + légende éventuelle)
          const body = new FormData()
          body.append('file', file)
          if (content) {
            body.append('content', content)
          }
          options = { body, headers: { 'Accept': 'application/json', 'X-CSRF-TOKEN': csrfToken } }
        } else {
          options = {
            body: JSON.stringify({ content }),
            headers: {
              'Accept': 'application/json',
              'Content-Type': 'application/json',
              'X-CSRF-TOKEN': csrfToken,
            },
          }
        }

        const response = await fetch(form.action, {
          method: 'POST',
          credentials: 'same-origin',
          ...options,
        })

        if (response.ok) {
          input.value = ''
          this.clearAttachment()
          this.addMessage(await response.json())
          input.focus()
        } else if (response.status === 403) {
          // Blocage ou accès retiré : la page rechargée affiche la situation
          window.location.reload()
        } else {
          // Fichier refusé, trop lourd, envoi échoué… : on explique sans rien perdre
          let message = "L'envoi a échoué, réessaie."
          try {
            const data = await response.json()
            message =
              (data.errors && data.errors[0] && data.errors[0].message) || data.message || message
          } catch (error) {
            // Réponse non JSON : message générique
          }
          if (response.status === 413) {
            message = 'Le fichier est trop lourd (maximum 10 Mo).'
          }
          this.showError(message)
        }
      } catch (error) {
        this.showError("L'envoi a échoué. Vérifie ta connexion et réessaie.")
      } finally {
        this.sending = false
        if (sendButton) {
          sendButton.disabled = false
        }
        input.placeholder =
          fileInput && fileInput.files[0] ? 'Ajoute une légende (facultatif)' : 'Écris un message'
      }
    },
  }
})

Alpine.data('sidebarLive', function (userId, csrfToken) {
  return {
    online: [],
    filter: 'all',
    unreadCount: 0,

    async init() {
      this.countUnread()

      // Quand on envoie un message, la liste doit se mettre à jour
      window.addEventListener('kc:refresh-list', () => this.refreshList())

      if (!userId) {
        return
      }

      // Présence : un signal tout de suite, puis toutes les 25 secondes
      this.beat()
      setInterval(() => this.beat(), 25000)

      const transmit = new Transmit({
        baseUrl: window.location.origin,
        beforeSubscribe: (request) => {
          request.headers.set('X-CSRF-TOKEN', csrfToken)
        },
        beforeUnsubscribe: (request) => {
          request.headers.set('X-CSRF-TOKEN', csrfToken)
        },
      })
      const subscription = transmit.subscription('users/' + userId)
      await subscription.create()

      subscription.onMessage(() => {
        // Un événement arrive : les nouveaux messages sont reçus sur cet appareil
        this.acknowledge()
        this.refreshList()
      })
    },

    acknowledge() {
      fetch('/deliveries', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'X-CSRF-TOKEN': csrfToken },
      }).catch(() => {})
    },

    setFilter(value) {
      this.filter = value
      const list = document.querySelector('.kc-list')
      if (list) {
        list.classList.toggle('kc-list--unread', value === 'unread')
      }
    },

    countUnread() {
      this.unreadCount = document.querySelectorAll('.kc-list .kc-row--has-unread').length
    },

    async beat() {
      try {
        const response = await fetch('/presence', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'X-CSRF-TOKEN': csrfToken, 'Accept': 'application/json' },
        })
        if (!response.ok) {
          return
        }
        this.online = await response.json()
        this.applyPresence()
      } catch (error) {
        // Pas grave : le prochain signal réessaiera
      }
    },

    applyPresence() {
      const rows = document.querySelectorAll('.kc-list [data-user-id]')
      for (const row of rows) {
        const id = Number(row.dataset.userId)
        row.classList.toggle('kc-online', id > 0 && this.online.includes(id))
      }

      const sub = document.querySelector('.kc-conv__sub')
      if (sub && sub.dataset.presenceUser) {
        const id = Number(sub.dataset.presenceUser)
        sub.dataset.online = this.online.includes(id) ? '1' : '0'
        renderSubtitle()
      }
    },

    async refreshList() {
      // On ne touche pas à la liste si une recherche est en cours
      const search = document.querySelector('.kc-search input')
      if (search && search.value.trim().length >= 2) {
        return
      }

      try {
        const response = await fetch('/dashboard', { credentials: 'same-origin' })
        if (!response.ok) {
          return
        }

        const html = await response.text()
        const doc = new DOMParser().parseFromString(html, 'text/html')
        const fresh = doc.querySelector('.kc-list')
        const current = document.querySelector('.kc-list')
        if (!fresh || !current) {
          return
        }

        current.innerHTML = fresh.innerHTML

        // La conversation ouverte : mise en évidence, et jamais de « non lu »
        const match = window.location.pathname.match(/^\/conversations\/(\d+)/)
        if (match) {
          const row = current.querySelector('a[href="/conversations/' + match[1] + '"]')
          if (row) {
            row.classList.add('kc-row--active')
            row.classList.remove('kc-row--has-unread')

            const badge = row.querySelector('.kc-unread')
            if (badge) {
              badge.remove()
            }
            const date = row.querySelector('.kc-row__date--unread')
            if (date) {
              date.classList.remove('kc-row__date--unread')
            }
            const preview = row.querySelector('.kc-row__preview--unread')
            if (preview) {
              preview.classList.remove('kc-row__preview--unread')
            }
          }
        }

        this.countUnread()
        this.applyPresence()
      } catch (error) {
        console.error('Kadea : impossible de rafraîchir la liste', error)
      }
    },
  }
})
// Ferme le menu d'un message quand on touche le fond ou la touche Échap
document.addEventListener('click', (event) => {
  document.querySelectorAll('details.kc-menu[open]').forEach((menu) => {
    if (!menu.contains(event.target) || event.target === menu) {
      menu.removeAttribute('open')
    }
  })
})
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    document.querySelectorAll('details.kc-menu[open]').forEach((menu) => {
      menu.removeAttribute('open')
    })
  }
})

Alpine.start()
