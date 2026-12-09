import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react'
import {
  AlertCircle,
  Bold,
  ChevronLeft,
  ChevronRight,
  Eye,
  FileText,
  Image,
  Inbox,
  Italic,
  Link2,
  List,
  ListOrdered,
  Mail,
  Paperclip,
  RefreshCw,
  Save,
  Search,
  Send,
  Trash2,
  Underline,
  X,
} from 'lucide-react'
import { ApiError, api } from '../api'
import type {
  OutgoingEmail,
  OutgoingEmailAttachment,
  OutgoingEmailDraft,
  Paginated,
  SystemConfiguration,
} from '../types'
import {
  EmptyState,
  ErrorState,
  LoadingState,
  Modal,
  PageHeading,
  StatusPill,
} from '../components/ui'
import { formatDateTime } from '../utils'
import './SendEmailPage.css'

const EMAIL_LOGO_URL =
  'https://admin.kalitusi.com/Kalitusi_Nature_Resort_Sunset_Logo.png'
const EMAIL_WEBSITE_URL = 'https://www.kalitusi.com'
const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024
const MAX_TOTAL_FILE_SIZE_BYTES = 25 * 1024 * 1024
const MAX_ATTACHMENTS = 10
const ALLOWED_ATTACHMENT_TYPES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'text/plain',
  'text/csv',
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp',
])
const ALLOWED_ATTACHMENT_EXTENSIONS =
  /\.(pdf|doc|docx|xls|xlsx|ppt|pptx|txt|csv|jpe?g|png|gif|webp)$/i
const ALLOWED_RICH_TEXT_TAGS = new Set([
  'a',
  'b',
  'blockquote',
  'br',
  'div',
  'em',
  'h2',
  'h3',
  'i',
  'li',
  'ol',
  'p',
  'strong',
  'u',
  'ul',
])

type EmailInput = {
  to: string[]
  cc: string[]
  bcc: string[]
  subject: string
  body_html: string
  body_text: string
}
type LocalAttachment = {
  key: string
  file: File
}
type EmailTab = 'compose' | 'sent' | 'drafts'
type RestoredDraft = {
  recipients?: { to?: string; cc?: string; bcc?: string }
  subject?: string
  body_html?: string
  draft_id?: number | null
  removed_attachment_ids?: number[]
}

const emailAddressPattern = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function parseRecipients(value: string): string[] {
  return value
    .split(/[,\s;]+/)
    .map((email) => email.trim())
    .filter(Boolean)
}

function sanitizeEmailHtml(value: string): string {
  const parsed = new DOMParser().parseFromString(value, 'text/html')

  const copyNode = (node: Node, target: Node): void => {
    if (node.nodeType === Node.TEXT_NODE) {
      target.appendChild(document.createTextNode(node.textContent ?? ''))
      return
    }

    if (!(node instanceof Element)) return
    const tag = node.tagName.toLowerCase()
    if (['script', 'style', 'iframe', 'object', 'embed', 'svg', 'math'].includes(tag)) {
      return
    }
    if (!ALLOWED_RICH_TEXT_TAGS.has(tag)) {
      node.childNodes.forEach((child) => copyNode(child, target))
      return
    }

    const cleanElement = document.createElement(tag)
    if (tag === 'a') {
      const href = node.getAttribute('href')?.trim() ?? ''
      if (href && /^(https?:|mailto:)/i.test(href)) {
        cleanElement.setAttribute('href', href)
        cleanElement.setAttribute('rel', 'noopener noreferrer')
        cleanElement.setAttribute('target', '_blank')
      }
    }
    node.childNodes.forEach((child) => copyNode(child, cleanElement))
    target.appendChild(cleanElement)
  }

  const safeBody = document.createElement('div')
  parsed.body.childNodes.forEach((child) => copyNode(child, safeBody))
  return safeBody.innerHTML
}

function emailHtmlToText(value: string): string {
  const container = document.createElement('div')
  container.innerHTML = sanitizeEmailHtml(value)
  return (container.innerText || container.textContent || '')
    .replace(/\u00a0/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function formatFileSize(size: number): string {
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`
  return `${(size / (1024 * 1024)).toFixed(1)} MB`
}

function fileIsPermitted(file: File): boolean {
  const extensionIsPermitted = ALLOWED_ATTACHMENT_EXTENSIONS.test(file.name)
  const typeIsPermitted = !file.type
    || file.type === 'application/octet-stream'
    || ALLOWED_ATTACHMENT_TYPES.has(file.type)
  return extensionIsPermitted && typeIsPermitted
}

function emailErrorMessage(error: unknown, fallback: string): string {
  return error instanceof ApiError
    ? error.message
    : error instanceof Error
      ? error.message
      : fallback
}

function readRestoredDraft(storageKey: string): RestoredDraft | null {
  try {
    const saved = window.sessionStorage.getItem(storageKey)
    if (!saved) return null
    const parsed: unknown = JSON.parse(saved)
    if (!isRecord(parsed)) {
      throw new Error('The saved email draft has an invalid format.')
    }
    const storedRecipients = isRecord(parsed.recipients) ? parsed.recipients : {}
    return {
      recipients: {
        to: typeof storedRecipients.to === 'string' ? storedRecipients.to : undefined,
        cc: typeof storedRecipients.cc === 'string' ? storedRecipients.cc : undefined,
        bcc: typeof storedRecipients.bcc === 'string' ? storedRecipients.bcc : undefined,
      },
      subject: typeof parsed.subject === 'string' ? parsed.subject : undefined,
      body_html: typeof parsed.body_html === 'string' ? parsed.body_html : undefined,
      draft_id: typeof parsed.draft_id === 'number' || parsed.draft_id === null
        ? parsed.draft_id
        : undefined,
      removed_attachment_ids: Array.isArray(parsed.removed_attachment_ids)
        ? parsed.removed_attachment_ids.filter(
          (id): id is number => typeof id === 'number' && Number.isInteger(id) && id > 0,
        )
        : undefined,
    }
  } catch (error) {
    console.error('Could not restore the saved email draft.', error)
    return null
  }
}

function buildEmailInput(
  recipients: { to: string; cc: string; bcc: string },
  subject: string,
  bodyHtml: string,
): EmailInput {
  const safeHtml = sanitizeEmailHtml(bodyHtml)
  return {
    to: parseRecipients(recipients.to),
    cc: parseRecipients(recipients.cc),
    bcc: parseRecipients(recipients.bcc),
    subject: subject.trim(),
    body_html: safeHtml,
    body_text: emailHtmlToText(safeHtml),
  }
}

function buildEmailFormData(
  input: EmailInput,
  attachments: LocalAttachment[],
  removeAttachmentIds: number[] = [],
): FormData {
  const body = new FormData()
  body.set('to', JSON.stringify(input.to))
  body.set('cc', JSON.stringify(input.cc))
  body.set('bcc', JSON.stringify(input.bcc))
  body.set('subject', input.subject)
  body.set('body_html', input.body_html)
  body.set('body_text', input.body_text)
  attachments.forEach(({ file }) => body.append('attachments', file, file.name))
  if (removeAttachmentIds.length) {
    body.set('remove_attachment_ids', JSON.stringify(removeAttachmentIds))
  }
  return body
}

function validateEmailInput(input: EmailInput): string {
  const recipients = [...input.to, ...input.cc, ...input.bcc]
  if (input.to.length === 0) return 'Add at least one recipient in the To field.'
  if (recipients.length > 50) return 'A maximum of 50 recipients is allowed.'
  if (recipients.some((email) => !emailAddressPattern.test(email))) {
    return 'Enter valid email addresses, separated by commas, spaces, or semicolons.'
  }
  if (new Set(recipients.map((email) => email.toLowerCase())).size !== recipients.length) {
    return 'Recipient addresses must be unique across To, CC and BCC.'
  }
  if (!input.subject) return 'Enter a subject before sending.'
  if (!input.body_text) return 'Write a message before sending.'
  if (input.subject.length > 250) return 'The subject must be 250 characters or fewer.'
  if (input.body_text.length > 100_000 || input.body_html.length > 100_000) {
    return 'The email message must be 100,000 characters or fewer.'
  }
  return ''
}

function EmailBrandPreview({
  subject,
  bodyHtml,
  configuration,
}: {
  subject: string
  bodyHtml: string
  configuration: SystemConfiguration | null
}) {
  const phone = configuration?.business_phone

  return (
    <div className="send-email-brand-preview">
      <header className="send-email-brand-preview-header">
        <img src={EMAIL_LOGO_URL} alt="Kalitusi Nature Resort logo" />
        <div>
          <strong>Kalitusi Nature Resort</strong>
          <span>NATURE RESORT</span>
        </div>
      </header>
      <div className="send-email-brand-preview-body">
        {subject && <strong>{subject}</strong>}
        {bodyHtml ? (
          <div
            className="send-email-message-preview"
            dangerouslySetInnerHTML={{ __html: sanitizeEmailHtml(bodyHtml) }}
          />
        ) : (
          <span>Your composed message will appear here.</span>
        )}
      </div>
      <footer className="send-email-brand-preview-footer">
        <strong>Kalitusi Nature Resort</strong>
        {' · '}
        <a href={EMAIL_WEBSITE_URL} target="_blank" rel="noopener noreferrer">{EMAIL_WEBSITE_URL}</a>
        {' · '}
        <a href="mailto:info@kalitusi.com">info@kalitusi.com</a>
        {phone && <> · {phone}</>}
        <br />
        With kind regards,
        <br />
        Kalitusi Nature Resort
      </footer>
    </div>
  )
}

export function SendEmailPage({
  token,
  notify,
  draftKey,
  configuration,
}: {
  token: string
  notify: (message: string) => void
  draftKey: string
  configuration: SystemConfiguration | null
}) {
  const storageKey = `kalitusi-send-email-draft:${draftKey || 'staff'}`
  const [restoredDraft] = useState(() => readRestoredDraft(storageKey))
  const [activeTab, setActiveTab] = useState<EmailTab>('compose')
  const [recipients, setRecipients] = useState({
    to: restoredDraft?.recipients?.to ?? '',
    cc: restoredDraft?.recipients?.cc ?? '',
    bcc: restoredDraft?.recipients?.bcc ?? '',
  })
  const [showCc, setShowCc] = useState(Boolean(restoredDraft?.recipients?.cc))
  const [showBcc, setShowBcc] = useState(Boolean(restoredDraft?.recipients?.bcc))
  const [subject, setSubject] = useState(restoredDraft?.subject ?? '')
  const [bodyHtml, setBodyHtml] = useState(() => sanitizeEmailHtml(restoredDraft?.body_html ?? ''))
  const [attachments, setAttachments] = useState<LocalAttachment[]>([])
  const [savedAttachments, setSavedAttachments] = useState<OutgoingEmailAttachment[]>([])
  const [removedAttachmentIds, setRemovedAttachmentIds] = useState<number[]>(
    restoredDraft?.removed_attachment_ids ?? [],
  )
  const [draftId, setDraftId] = useState<number | null>(restoredDraft?.draft_id ?? null)
  const [draftList, setDraftList] = useState<Paginated<OutgoingEmailDraft> | null>(null)
  const [emailList, setEmailList] = useState<Paginated<OutgoingEmail> | null>(null)
  const [selectedEmail, setSelectedEmail] = useState<OutgoingEmail | null>(null)
  const [showPreview, setShowPreview] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [isDraftsLoading, setIsDraftsLoading] = useState(true)
  const [isSavingDraft, setIsSavingDraft] = useState(false)
  const [isSending, setIsSending] = useState(false)
  const [isRetrying, setIsRetrying] = useState(false)
  const [error, setError] = useState('')
  const [draftError, setDraftError] = useState('')
  const [sentError, setSentError] = useState('')
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | 'sent' | 'failed'>('all')
  const [page, setPage] = useState(1)
  const [refreshKey, setRefreshKey] = useState(0)
  const editorRef = useRef<HTMLDivElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const sendLockRef = useRef(false)
  const sendAttemptRef = useRef<{ fingerprint: string; requestId: string } | null>(null)
  const selectedEmailRequestRef = useRef(0)
  const draftRevisionRef = useRef(0)
  const saveInProgressRef = useRef(false)
  const lastAutoSavedSnapshotRef = useRef('')
  const latestAutoDraftSnapshotRef = useRef('')
  const saveDraftRef = useRef<(automatic?: boolean) => Promise<void>>(async () => {})

  const emailInput = useMemo(
    () => buildEmailInput(recipients, subject, bodyHtml),
    [bodyHtml, recipients, subject],
  )
  const autoDraftSnapshot = JSON.stringify({
    to: emailInput.to,
    cc: emailInput.cc,
    bcc: emailInput.bcc,
    subject: emailInput.subject,
    body_html: emailInput.body_html,
    removed_attachment_ids: removedAttachmentIds,
  })
  useEffect(() => {
    latestAutoDraftSnapshotRef.current = autoDraftSnapshot
  }, [autoDraftSnapshot])
  const validationError = validateEmailInput(emailInput)
  const draftHasContent = Boolean(
    recipients.to.trim()
    || recipients.cc.trim()
    || recipients.bcc.trim()
    || subject.trim()
    || emailHtmlToText(bodyHtml),
  )

  const resetCompose = useCallback(() => {
    setRecipients({ to: '', cc: '', bcc: '' })
    setShowCc(false)
    setShowBcc(false)
    setSubject('')
    setBodyHtml('')
    setAttachments([])
    setSavedAttachments([])
    setRemovedAttachmentIds([])
    setDraftId(null)
    setError('')
    setDraftError('')
    sendAttemptRef.current = null
    draftRevisionRef.current += 1
    if (editorRef.current) editorRef.current.innerHTML = ''
    window.sessionStorage.removeItem(storageKey)
  }, [storageKey])

  const loadDraft = useCallback((draft: OutgoingEmailDraft) => {
    setDraftId(draft.id)
    setRecipients({
      to: draft.to.join(', '),
      cc: draft.cc.join(', '),
      bcc: draft.bcc.join(', '),
    })
    setShowCc(draft.cc.length > 0)
    setShowBcc(draft.bcc.length > 0)
    setSubject(draft.subject)
    const safeHtml = sanitizeEmailHtml(draft.body_html)
    setBodyHtml(safeHtml)
    setAttachments([])
    setSavedAttachments(draft.attachments)
    setRemovedAttachmentIds([])
    setActiveTab('compose')
    setError('')
    setDraftError('')
    lastAutoSavedSnapshotRef.current = JSON.stringify({
      to: draft.to,
      cc: draft.cc,
      bcc: draft.bcc,
      subject: draft.subject,
      body_html: safeHtml,
      removed_attachment_ids: [],
    })
    if (editorRef.current) editorRef.current.innerHTML = safeHtml
  }, [])

  const loadDrafts = useCallback(async () => {
    setIsDraftsLoading(true)
    try {
      const response = await api.outgoingEmailDrafts(token, { page: 1 })
      setDraftList(response)
      setDraftError('')
    } catch (requestError: unknown) {
      setDraftError(emailErrorMessage(requestError, 'Could not load saved drafts.'))
    } finally {
      setIsDraftsLoading(false)
    }
  }, [token])

  const loadEmails = useCallback(async () => {
    setIsLoading(true)
    setSentError('')
    try {
      const response = await api.outgoingEmails(token, {
        q: search.trim() || undefined,
        status: statusFilter === 'all' ? undefined : statusFilter,
        page,
        page_size: 25,
      })
      setEmailList(response)
    } catch (requestError: unknown) {
      setSentError(emailErrorMessage(requestError, 'Could not load sent emails.'))
    } finally {
      setIsLoading(false)
    }
  }, [page, search, statusFilter, token])

  useEffect(() => {
    let active = true
    api.outgoingEmailDrafts(token, { page: 1 })
      .then((response) => {
        if (!active) return
        setDraftList(response)
        setDraftError('')
      })
      .catch((requestError: unknown) => {
        if (active) {
          setDraftError(emailErrorMessage(requestError, 'Could not load saved drafts.'))
        }
      })
      .finally(() => {
        if (active) setIsDraftsLoading(false)
      })
    return () => {
      active = false
    }
  }, [token])

  useEffect(() => {
    if (activeTab !== 'sent') return
    const timer = window.setTimeout(() => {
      void loadEmails()
    }, search ? 250 : 0)
    return () => window.clearTimeout(timer)
  }, [activeTab, loadEmails, refreshKey, search])

  useEffect(() => {
    if (activeTab !== 'drafts') return
    const timer = window.setTimeout(() => {
      void loadDrafts()
    }, 0)
    return () => window.clearTimeout(timer)
  }, [activeTab, loadDrafts, refreshKey])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (!draftHasContent) {
        window.sessionStorage.removeItem(storageKey)
        return
      }
      window.sessionStorage.setItem(storageKey, JSON.stringify({
        recipients,
        subject,
        body_html: sanitizeEmailHtml(bodyHtml),
        draft_id: draftId,
        removed_attachment_ids: removedAttachmentIds,
      }))
    }, 250)
    return () => window.clearTimeout(timer)
  }, [bodyHtml, draftHasContent, draftId, recipients, removedAttachmentIds, storageKey, subject])

  useEffect(() => {
    if (!draftHasContent) return
    const timer = window.setTimeout(() => {
      void saveDraftRef.current(true)
    }, 900)
    return () => window.clearTimeout(timer)
  }, [autoDraftSnapshot, draftHasContent])

  useEffect(() => {
    if (
      editorRef.current
      && document.activeElement !== editorRef.current
      && editorRef.current.innerHTML !== bodyHtml
    ) {
      editorRef.current.innerHTML = bodyHtml
    }
  }, [bodyHtml])

  const onRecipientChange = (field: keyof typeof recipients, value: string) => {
    setRecipients((current) => ({ ...current, [field]: value }))
    draftRevisionRef.current += 1
  }

  const onEditorInput = () => {
    if (!editorRef.current) return
    setBodyHtml(sanitizeEmailHtml(editorRef.current.innerHTML))
    draftRevisionRef.current += 1
  }

  const applyEditorCommand = (
    command: string,
    value?: string,
  ) => {
    editorRef.current?.focus()
    document.execCommand(command, false, value)
    onEditorInput()
  }

  const insertLink = () => {
    const url = window.prompt('Enter the link URL (https:// or mailto:).')
    if (!url) return
    if (!/^(https?:\/\/|mailto:)/i.test(url.trim())) {
      setError('Links must use https:// or mailto:.')
      return
    }
    setError('')
    applyEditorCommand('createLink', url.trim())
  }

  const handleAttachmentSelection = (event: ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(event.target.files ?? [])
    event.target.value = ''
    if (!selected.length) return
    const currentBytes = attachments.reduce((total, item) => total + item.file.size, 0)
      + savedAttachments
        .filter((attachment) => !removedAttachmentIds.includes(attachment.id))
        .reduce((total, attachment) => total + attachment.size_bytes, 0)
    const currentCount = attachments.length
      + savedAttachments.filter((attachment) => !removedAttachmentIds.includes(attachment.id)).length
    const accepted: LocalAttachment[] = []
    const fileErrors: string[] = []
    let nextBytes = currentBytes
    let nextCount = currentCount

    for (const file of selected) {
      if (!fileIsPermitted(file)) {
        fileErrors.push(`${file.name} is not an allowed attachment type.`)
        continue
      }
      if (file.size > MAX_FILE_SIZE_BYTES) {
        fileErrors.push(`${file.name} exceeds the 10 MB per-file limit.`)
        continue
      }
      if (nextCount >= MAX_ATTACHMENTS) {
        fileErrors.push(`You can attach up to ${MAX_ATTACHMENTS} files.`)
        break
      }
      if (nextBytes + file.size > MAX_TOTAL_FILE_SIZE_BYTES) {
        fileErrors.push('Attachments cannot exceed 25 MB in total.')
        continue
      }
      accepted.push({
        key: `${file.name}:${file.size}:${file.lastModified}:${Math.random()}`,
        file,
      })
      nextBytes += file.size
      nextCount += 1
    }

    if (accepted.length) {
      setAttachments((current) => [...current, ...accepted])
    }
    setError(fileErrors.join(' '))
  }

  const removeAttachment = (key: string) => {
    setAttachments((current) => current.filter((attachment) => attachment.key !== key))
  }

  const removeSavedAttachment = (attachmentId: number) => {
    setRemovedAttachmentIds((current) => [...current, attachmentId])
    setSavedAttachments((current) => current.filter(({ id }) => id !== attachmentId))
  }

  const saveDraft = useCallback(async (automatic = false) => {
    if (
      saveInProgressRef.current
      || (automatic && autoDraftSnapshot === lastAutoSavedSnapshotRef.current)
      || (!draftHasContent && !draftId)
    ) return
    const currentRevision = draftRevisionRef.current
    saveInProgressRef.current = true
    setIsSavingDraft(true)
    setDraftError('')
    try {
      const result = await api.saveOutgoingEmailDraft(
        token,
        draftId,
        automatic
          ? buildEmailFormData(emailInput, [], removedAttachmentIds)
          : buildEmailFormData(emailInput, attachments, removedAttachmentIds),
      )
      setDraftId(result.id)
      setSavedAttachments(result.attachments)
      if (!automatic) {
        setAttachments([])
      }
      if (removedAttachmentIds.length > 0) setRemovedAttachmentIds([])
      lastAutoSavedSnapshotRef.current = JSON.stringify({
        to: emailInput.to,
        cc: emailInput.cc,
        bcc: emailInput.bcc,
        subject: emailInput.subject,
        body_html: emailInput.body_html,
        removed_attachment_ids: [],
      })
      if (!automatic && currentRevision === draftRevisionRef.current) notify('Draft saved.')
      setRefreshKey((value) => value + 1)
    } catch (requestError: unknown) {
      const message = emailErrorMessage(requestError, 'Could not save this draft.')
      setDraftError(message)
      if (!automatic) notify(`Draft could not be saved. ${message}`)
    } finally {
      saveInProgressRef.current = false
      setIsSavingDraft(false)
      if (
        latestAutoDraftSnapshotRef.current !== autoDraftSnapshot
        && latestAutoDraftSnapshotRef.current !== lastAutoSavedSnapshotRef.current
      ) {
        window.setTimeout(() => void saveDraftRef.current(true), 250)
      }
    }
  }, [
    attachments,
    autoDraftSnapshot,
    draftHasContent,
    draftId,
    emailInput,
    notify,
    removedAttachmentIds,
    token,
  ])
  useEffect(() => {
    saveDraftRef.current = saveDraft
  }, [saveDraft])

  const sendEmail = async () => {
    if (sendLockRef.current || validationError) return
    sendLockRef.current = true
    setIsSending(true)
    setError('')
    try {
      const fingerprint = JSON.stringify({
        input: emailInput,
        draftId,
        attachments: activeAttachments.map(({ key, filename, size }) => ({
          key,
          filename,
          size,
        })),
      })
      const requestId = sendAttemptRef.current?.fingerprint === fingerprint
        ? sendAttemptRef.current.requestId
        : globalThis.crypto.randomUUID()
      sendAttemptRef.current = { fingerprint, requestId }
      await api.sendOutgoingEmail(
        token,
        buildEmailFormData(emailInput, attachments, removedAttachmentIds),
        requestId,
        draftId,
      )
      sendAttemptRef.current = null
      if (draftId) {
        window.sessionStorage.removeItem(storageKey)
      }
      resetCompose()
      setShowPreview(false)
      setActiveTab('sent')
      setPage(1)
      setRefreshKey((value) => value + 1)
      notify('Email sent successfully.')
    } catch (requestError: unknown) {
      const message = emailErrorMessage(requestError, 'The email could not be sent.')
      setError(message)
      notify(`Email could not be sent. ${message}`)
    } finally {
      sendLockRef.current = false
      setIsSending(false)
    }
  }

  const cancelCompose = async () => {
    if (draftHasContent && !window.confirm('Discard this email draft?')) return
    if (draftId) {
      try {
        await api.deleteOutgoingEmailDraft(token, draftId)
      } catch (requestError: unknown) {
        const message = emailErrorMessage(requestError, 'Could not delete the saved draft.')
        setDraftError(message)
        notify(`The saved draft could not be deleted. ${message}`)
        return
      }
    }
    resetCompose()
    notify('Draft discarded.')
    setRefreshKey((value) => value + 1)
  }

  const openEmail = async (email: OutgoingEmail) => {
    const requestId = selectedEmailRequestRef.current + 1
    selectedEmailRequestRef.current = requestId
    setSelectedEmail(email)
    try {
      const detail = await api.outgoingEmail(token, email.id)
      if (requestId === selectedEmailRequestRef.current) setSelectedEmail(detail)
    } catch (requestError: unknown) {
      if (requestId === selectedEmailRequestRef.current) {
        notify(`Could not load the full email. ${emailErrorMessage(requestError, 'Try again.')}`)
      }
    }
  }

  const closeSelectedEmail = () => {
    selectedEmailRequestRef.current += 1
    setSelectedEmail(null)
  }

  const retryEmail = async (emailId: number) => {
    if (isRetrying) return
    setIsRetrying(true)
    try {
      await api.retryOutgoingEmail(token, emailId)
      notify('Email retry submitted.')
      closeSelectedEmail()
      setRefreshKey((value) => value + 1)
    } catch (requestError: unknown) {
      const message = emailErrorMessage(requestError, 'The email could not be retried.')
      setSentError(message)
      notify(`Retry failed. ${message}`)
    } finally {
      setIsRetrying(false)
    }
  }

  const downloadAttachment = async (
    emailId: number,
    attachment: OutgoingEmailAttachment,
  ) => {
    try {
      const file = await api.downloadOutgoingEmailAttachment(
        token,
        emailId,
        attachment.id,
      )
      const objectUrl = URL.createObjectURL(file)
      const link = document.createElement('a')
      link.href = objectUrl
      link.download = attachment.file_name
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)
    } catch (requestError: unknown) {
      notify(`Attachment could not be downloaded. ${emailErrorMessage(requestError, 'Try again.')}`)
    }
  }

  const loadSelectedDraft = async (draft: OutgoingEmailDraft) => {
    try {
      const detail = await api.outgoingEmailDraft(token, draft.id)
      loadDraft(detail)
    } catch (requestError: unknown) {
      setDraftError(emailErrorMessage(requestError, 'Could not open this draft.'))
    }
  }

  const pageCount = Math.max(1, Math.ceil((emailList?.count ?? 0) / 25))
  const displayedEmails = emailList?.results ?? []
  const displayedDrafts = draftList?.results ?? []
  const activeAttachments: Array<{
    id: number | null
    key: string
    filename: string
    size: number
    content_type: string
  }> = [
    ...savedAttachments
      .filter(({ id }) => !removedAttachmentIds.includes(id))
      .map((attachment) => ({
        id: attachment.id,
        key: `saved-${attachment.id}`,
        filename: attachment.file_name,
        size: attachment.size_bytes,
        content_type: attachment.content_type,
      })),
    ...attachments.map(({ key, file }) => ({
      id: null as number | null,
      key,
      filename: file.name,
      size: file.size,
      content_type: file.type,
    })),
  ]

  return (
    <div className="send-email-page">
      <PageHeading
        eyebrow="CUSTOMER COMMUNICATION"
        title="Send Email"
        description="Compose branded messages and manage staff-sent email from one secure workspace."
        action={(
          <button
            type="button"
            className="button button-outline"
            disabled={activeTab === 'compose' ? isSavingDraft || isSending : isLoading}
            onClick={() => setRefreshKey((value) => value + 1)}
          >
            <RefreshCw size={15} aria-hidden="true" />
            Refresh
          </button>
        )}
      />

      <div className="send-email-workspace">
        <main className="send-email-main">
          <nav className="send-email-tabs" aria-label="Email workspace">
            <button
              type="button"
              className="send-email-tab"
              aria-selected={activeTab === 'compose'}
              onClick={() => setActiveTab('compose')}
            >
              <Mail size={15} aria-hidden="true" />
              Compose
            </button>
            <button
              type="button"
              className="send-email-tab"
              aria-selected={activeTab === 'sent'}
              onClick={() => setActiveTab('sent')}
            >
              <Inbox size={15} aria-hidden="true" />
              Sent emails
            </button>
            <button
              type="button"
              className="send-email-tab"
              aria-selected={activeTab === 'drafts'}
              onClick={() => setActiveTab('drafts')}
            >
              <FileText size={15} aria-hidden="true" />
              Drafts
            </button>
          </nav>

          {activeTab === 'compose' && (
            <section className="panel send-email-compose" aria-labelledby="email-compose-title">
              <div className="send-email-compose-heading">
                <div>
                  <h2 id="email-compose-title">New message</h2>
                  <p>Messages are sent from the official Kalitusi Nature Resort address.</p>
                </div>
              </div>

              <div className="send-email-from">
                <span className="send-email-from-icon"><Mail size={17} aria-hidden="true" /></span>
                <div className="send-email-from-copy">
                  <strong>Kalitusi Nature Resort</strong>
                  <span>info@kalitusi.com</span>
                </div>
                <span className="send-email-from-note">Verified sender</span>
              </div>

              <div className="send-email-fields">
                <label className="send-email-field">
                  <span>To</span>
                  <div className="send-email-recipient-row">
                    <input
                      type="text"
                      autoComplete="email"
                      value={recipients.to}
                      placeholder="name@example.com, another@example.com"
                      onChange={(event) => onRecipientChange('to', event.target.value)}
                    />
                    <div className="send-email-recipient-actions">
                      {!showCc && (
                        <button type="button" className="send-email-text-button" onClick={() => setShowCc(true)}>
                          CC
                        </button>
                      )}
                      {!showBcc && (
                        <button type="button" className="send-email-text-button" onClick={() => setShowBcc(true)}>
                          BCC
                        </button>
                      )}
                    </div>
                  </div>
                </label>
                {showCc && (
                  <label className="send-email-field">
                    <span>CC</span>
                    <input
                      type="text"
                      value={recipients.cc}
                      placeholder="Copied recipients"
                      onChange={(event) => onRecipientChange('cc', event.target.value)}
                    />
                  </label>
                )}
                {showBcc && (
                  <label className="send-email-field">
                    <span>BCC</span>
                    <input
                      type="text"
                      value={recipients.bcc}
                      placeholder="Hidden copied recipients"
                      onChange={(event) => onRecipientChange('bcc', event.target.value)}
                    />
                  </label>
                )}
                <label className="send-email-field">
                  <span>Subject</span>
                  <input
                    type="text"
                    maxLength={250}
                    value={subject}
                    placeholder="Enter the email subject"
                    onChange={(event) => {
                      setSubject(event.target.value)
                      draftRevisionRef.current += 1
                    }}
                  />
                </label>
                <div className="send-email-field">
                  <span>Email message</span>
                  <div className="send-email-editor-wrap">
                    <div className="send-email-editor-toolbar" role="toolbar" aria-label="Message formatting">
                      <button type="button" title="Bold" aria-label="Bold" onMouseDown={(event) => event.preventDefault()} onClick={() => applyEditorCommand('bold')}>
                        <Bold size={15} aria-hidden="true" />
                      </button>
                      <button type="button" title="Italic" aria-label="Italic" onMouseDown={(event) => event.preventDefault()} onClick={() => applyEditorCommand('italic')}>
                        <Italic size={15} aria-hidden="true" />
                      </button>
                      <button type="button" title="Underline" aria-label="Underline" onMouseDown={(event) => event.preventDefault()} onClick={() => applyEditorCommand('underline')}>
                        <Underline size={15} aria-hidden="true" />
                      </button>
                      <button type="button" title="Paragraph" aria-label="Paragraph" onMouseDown={(event) => event.preventDefault()} onClick={() => applyEditorCommand('formatBlock', 'p')}>P</button>
                      <button type="button" title="Heading" aria-label="Heading" onMouseDown={(event) => event.preventDefault()} onClick={() => applyEditorCommand('formatBlock', 'h2')}>H2</button>
                      <button type="button" title="Subheading" aria-label="Subheading" onMouseDown={(event) => event.preventDefault()} onClick={() => applyEditorCommand('formatBlock', 'h3')}>H3</button>
                      <button type="button" title="Bulleted list" aria-label="Bulleted list" onMouseDown={(event) => event.preventDefault()} onClick={() => applyEditorCommand('insertUnorderedList')}>
                        <List size={15} aria-hidden="true" />
                      </button>
                      <button type="button" title="Numbered list" aria-label="Numbered list" onMouseDown={(event) => event.preventDefault()} onClick={() => applyEditorCommand('insertOrderedList')}>
                        <ListOrdered size={15} aria-hidden="true" />
                      </button>
                      <button type="button" title="Insert link" aria-label="Insert link" onMouseDown={(event) => event.preventDefault()} onClick={insertLink}>
                        <Link2 size={15} aria-hidden="true" />
                      </button>
                    </div>
                    <div
                      ref={editorRef}
                      className="send-email-editor"
                      contentEditable
                      role="textbox"
                      aria-label="Email message"
                      aria-multiline="true"
                      data-placeholder="Write your email message…"
                      onInput={onEditorInput}
                      suppressContentEditableWarning
                    />
                  </div>
                  <p className="send-email-editor-help">Use paragraphs, headings, lists, emphasis and links to format your message.</p>
                </div>

                <div className="send-email-attachments">
                  <div className="send-email-section-heading">
                    <div>
                      <span className="send-email-field"><span>Attachments</span></span>
                    </div>
                    <button
                      type="button"
                      className="button button-outline"
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <Paperclip size={14} aria-hidden="true" />
                      Add files
                    </button>
                    <input
                      ref={fileInputRef}
                      className="send-email-file-input"
                      type="file"
                      multiple
                      accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.jpg,.jpeg,.png,.gif,.webp"
                      onChange={handleAttachmentSelection}
                    />
                  </div>
                  <span className="send-email-attachment-help">
                    PDF, Word, Excel, PowerPoint, text, CSV and common image files. Up to 10 files, 10 MB each and 25 MB total.
                  </span>
                  {activeAttachments.length > 0 && (
                    <div className="send-email-attachment-list">
                      {activeAttachments.map((attachment) => (
                        <div
                          key={attachment.id ?? attachment.key}
                          className="send-email-attachment"
                        >
                          <span className="send-email-attachment-icon">
                            {attachment.content_type.startsWith('image/')
                              ? <Image size={15} aria-hidden="true" />
                              : <FileText size={15} aria-hidden="true" />}
                          </span>
                          <div className="send-email-attachment-copy">
                            <strong>{attachment.filename}</strong>
                            <span>{formatFileSize(attachment.size)}</span>
                          </div>
                          <button
                            type="button"
                            className="send-email-remove-attachment"
                            aria-label={`Remove ${attachment.filename}`}
                            onClick={() => attachment.id
                              ? removeSavedAttachment(attachment.id)
                              : removeAttachment(attachment.key)}
                          >
                            <X size={15} aria-hidden="true" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {error && <div className="send-email-error" role="alert">{error}</div>}
              {draftError && <div className="send-email-error" role="alert">{draftError}</div>}

              <div className="send-email-actions">
                <button
                  type="button"
                  className="button button-outline"
                  disabled={!draftHasContent || isSavingDraft || isSending}
                  onClick={() => void saveDraft()}
                >
                  <Save size={14} aria-hidden="true" />
                  {isSavingDraft ? 'Saving…' : 'Save draft'}
                </button>
                <div className="send-email-action-group">
                  <button
                    type="button"
                    className="button button-outline"
                    disabled={isSending || isSavingDraft}
                    onClick={() => setShowPreview(true)}
                  >
                    <Eye size={14} aria-hidden="true" />
                    Preview
                  </button>
                  <button
                    type="button"
                    className="button button-primary"
                    disabled={Boolean(validationError) || isSending || isSavingDraft}
                    onClick={() => setShowPreview(true)}
                  >
                    <Send size={14} aria-hidden="true" />
                    Review & send
                  </button>
                  <button
                    type="button"
                    className="button button-outline"
                    disabled={isSending || isSavingDraft}
                    onClick={() => void cancelCompose()}
                  >
                    Cancel
                  </button>
                </div>
              </div>
              {validationError && (
                <div className="send-email-editor-help" role="status">{validationError}</div>
              )}
            </section>
          )}

          {activeTab === 'drafts' && (
            <section className="panel send-email-history">
              <div className="send-email-history-heading">
                <div>
                  <h2>Saved drafts</h2>
                  <p>Open a draft to continue composing or remove one you no longer need.</p>
                </div>
                <span>{draftList?.count ?? 0} drafts</span>
              </div>
              {draftError ? (
                <ErrorState message={draftError} retry={() => setRefreshKey((value) => value + 1)} />
              ) : isDraftsLoading ? (
                <LoadingState label="Loading saved drafts…" />
              ) : displayedDrafts.length === 0 ? (
                <EmptyState title="No saved drafts" description="Save a message to continue working on it later." />
              ) : (
                <div className="send-email-history-list">
                  {displayedDrafts.map((draft) => (
                    <div key={draft.id} className="send-email-history-row">
                      <button
                        type="button"
                        className="send-email-history-main"
                        onClick={() => void loadSelectedDraft(draft)}
                      >
                        <span className="send-email-history-icon"><FileText size={16} aria-hidden="true" /></span>
                        <span className="send-email-history-copy">
                          <strong>{draft.subject || '(No subject)'}</strong>
                          <small>{draft.to.join(', ') || 'No recipients'} · Updated {formatDateTime(draft.updated_at)}</small>
                        </span>
                      </button>
                      <div className="send-email-history-actions">
                        <StatusPill status="draft" />
                        <button
                          type="button"
                          className="send-email-remove-attachment"
                          aria-label={`Delete draft ${draft.subject || ''}`}
                          onClick={async () => {
                            if (!window.confirm('Delete this saved draft?')) return
                            try {
                              await api.deleteOutgoingEmailDraft(token, draft.id)
                              notify('Draft deleted.')
                              setRefreshKey((value) => value + 1)
                            } catch (requestError: unknown) {
                              setDraftError(emailErrorMessage(requestError, 'Could not delete this draft.'))
                            }
                          }}
                        >
                          <Trash2 size={15} aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {activeTab === 'sent' && (
            <section className="panel send-email-history">
              <div className="send-email-history-heading">
                <div>
                  <h2>Sent emails</h2>
                  <p>Review delivery status, recipients, message content and attachments.</p>
                </div>
                <span>{emailList?.count ?? 0} emails</span>
              </div>
              <div className="send-email-history-toolbar">
                <label className="send-email-search">
                  <span>Search sent mail</span>
                  <span className="send-email-search-field">
                    <Search size={15} aria-hidden="true" />
                    <input
                      type="search"
                      value={search}
                      placeholder="Search recipients or subject"
                      onChange={(event) => {
                        setSearch(event.target.value)
                        setPage(1)
                      }}
                    />
                  </span>
                </label>
                <label className="send-email-filter">
                  <span>Delivery status</span>
                  <select
                    value={statusFilter}
                    onChange={(event) => {
                      setStatusFilter(event.target.value as typeof statusFilter)
                      setPage(1)
                    }}
                  >
                    <option value="all">All email</option>
                    <option value="sent">Sent</option>
                    <option value="failed">Failed</option>
                  </select>
                </label>
                <button
                  type="button"
                  className="button button-outline"
                  disabled={isLoading}
                  onClick={() => setRefreshKey((value) => value + 1)}
                >
                  <RefreshCw size={14} aria-hidden="true" />
                  Refresh
                </button>
              </div>
              {sentError ? (
                <ErrorState message={sentError} retry={() => setRefreshKey((value) => value + 1)} />
              ) : isLoading ? (
                <LoadingState label="Loading sent emails…" />
              ) : displayedEmails.length === 0 ? (
                <EmptyState
                  title="No sent emails found"
                  description="Sent messages and delivery failures will appear here."
                />
              ) : (
                <div className="send-email-history-list">
                  {displayedEmails.map((email) => (
                    <button
                      type="button"
                      key={email.id}
                      className="send-email-history-row"
                      onClick={() => void openEmail(email)}
                    >
                      <span className="send-email-history-main">
                        <span className="send-email-history-icon"><Mail size={16} aria-hidden="true" /></span>
                        <span className="send-email-history-copy">
                          <strong>{email.subject || '(No subject)'}</strong>
                          <small>To: {email.to.join(', ') || 'No recipients'}{email.attachments.length ? ` · ${email.attachments.length} attachment(s)` : ''}</small>
                        </span>
                      </span>
                      <span className="send-email-history-meta">
                        <StatusPill status={email.status} />
                        <span>{formatDateTime(email.sent_at || email.created_at)}</span>
                      </span>
                    </button>
                  ))}
                </div>
              )}
              {emailList && emailList.count > 25 && (
                <div className="send-email-pagination">
                  <span>Page {page} of {pageCount}</span>
                  <div className="send-email-action-group">
                    <button
                      type="button"
                      className="button button-outline"
                      disabled={page <= 1 || isLoading}
                      onClick={() => setPage((value) => Math.max(1, value - 1))}
                    >
                      <ChevronLeft size={14} aria-hidden="true" />
                      Previous
                    </button>
                    <button
                      type="button"
                      className="button button-outline"
                      disabled={page >= pageCount || isLoading}
                      onClick={() => setPage((value) => Math.min(pageCount, value + 1))}
                    >
                      Next
                      <ChevronRight size={14} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              )}
            </section>
          )}
        </main>

        <aside className="send-email-sidebar">
          <section className="panel">
            <div className="send-email-section-heading">
              <div>
                <strong>Email preview</strong>
                <p className="send-email-editor-help">This branded layout is included in outgoing messages.</p>
              </div>
            </div>
            <EmailBrandPreview
              subject={subject}
              bodyHtml={bodyHtml}
              configuration={configuration}
            />
          </section>
          <section className="panel">
            <div className="send-email-security-note">
              <AlertCircle size={16} aria-hidden="true" />
              <span>
                Messages are sent through Kalitusi’s verified email service. Recipient addresses and attachments are validated on the server.
              </span>
            </div>
            <div className="send-email-security-note">
              <Paperclip size={16} aria-hidden="true" />
              <span>
                Drafts are automatically stored securely so you can continue editing later. Save to include new attachments.
              </span>
            </div>
          </section>
        </aside>
      </div>

      {showPreview && (
        <Modal
          title="Review email before sending"
          subtitle="Check the recipients, subject, attachments and message before confirming."
          onClose={() => !isSending && setShowPreview(false)}
          className="send-email-preview-modal"
        >
          <div className="send-email-modal-content">
            {validationError && <div className="send-email-error" role="alert">{validationError}</div>}
            <div className="send-email-modal-recipients">
              <span><strong>From:</strong> Kalitusi Nature Resort &lt;info@kalitusi.com&gt;</span>
              <span><strong>To:</strong> {emailInput.to.join(', ') || 'No recipients'}</span>
              {emailInput.cc.length > 0 && <span><strong>CC:</strong> {emailInput.cc.join(', ')}</span>}
              {emailInput.bcc.length > 0 && <span><strong>BCC:</strong> {emailInput.bcc.join(', ')}</span>}
            </div>
            <div className="send-email-modal-subject">{emailInput.subject || '(No subject)'}</div>
            <div className="send-email-preview-shell">
              <EmailBrandPreview
                subject=""
                bodyHtml={emailInput.body_html}
                configuration={configuration}
              />
            </div>
            {activeAttachments.length > 0 && (
              <div className="send-email-attachment-list" aria-label="Attachments">
                {activeAttachments.map((attachment) => (
                  <div key={attachment.id ?? attachment.key} className="send-email-attachment">
                    <span className="send-email-attachment-icon"><Paperclip size={14} aria-hidden="true" /></span>
                    <div className="send-email-attachment-copy">
                      <strong>{attachment.filename}</strong>
                      <span>{formatFileSize(attachment.size)}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
            {error && <div className="send-email-error" role="alert">{error}</div>}
            <div className="send-email-modal-footer">
              <button
                type="button"
                className="button button-outline"
                disabled={isSending}
                onClick={() => setShowPreview(false)}
              >
                Back to edit
              </button>
              <button
                type="button"
                className="button button-primary"
                disabled={Boolean(validationError) || isSending}
                onClick={() => void sendEmail()}
              >
                <Send size={14} aria-hidden="true" />
                {isSending ? 'Sending…' : 'Confirm & send'}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {selectedEmail && (
        <Modal
          title={selectedEmail.subject || '(No subject)'}
          subtitle={`${selectedEmail.status === 'failed' ? 'Delivery failed' : selectedEmail.status === 'sent' ? 'Sent' : 'Email record'} · ${formatDateTime(selectedEmail.sent_at || selectedEmail.created_at)}`}
          onClose={closeSelectedEmail}
        >
          <div className="send-email-modal-content">
            <div className="send-email-modal-recipients">
              <span><strong>From:</strong> Kalitusi Nature Resort &lt;info@kalitusi.com&gt;</span>
              <span><strong>To:</strong> {selectedEmail.to.join(', ')}</span>
              {selectedEmail.cc.length > 0 && <span><strong>CC:</strong> {selectedEmail.cc.join(', ')}</span>}
              {selectedEmail.bcc.length > 0 && <span><strong>BCC:</strong> {selectedEmail.bcc.join(', ')}</span>}
            </div>
            {selectedEmail.last_error && (
              <div className="send-email-error" role="alert">{selectedEmail.last_error}</div>
            )}
            <div className="send-email-preview-shell">
              <EmailBrandPreview
                subject=""
                bodyHtml={selectedEmail.body_html}
                configuration={configuration}
              />
            </div>
            {selectedEmail.attachments.length > 0 && (
              <div className="send-email-attachment-list" aria-label="Sent attachments">
                {selectedEmail.attachments.map((attachment) => (
                  <button
                    key={attachment.id}
                    type="button"
                    className="send-email-attachment"
                    onClick={() => void downloadAttachment(selectedEmail.id, attachment)}
                  >
                    <span className="send-email-attachment-icon"><Paperclip size={14} aria-hidden="true" /></span>
                    <span className="send-email-attachment-copy">
                      <strong>{attachment.file_name}</strong>
                      <span>{formatFileSize(attachment.size_bytes)} · Download</span>
                    </span>
                  </button>
                ))}
              </div>
            )}
            <div className="send-email-modal-footer">
              {selectedEmail.status === 'failed' && (
                <button
                  type="button"
                  className="button button-primary"
                  disabled={isRetrying}
                  onClick={() => void retryEmail(selectedEmail.id)}
                >
                  <RefreshCw size={14} aria-hidden="true" />
                  {isRetrying ? 'Retrying…' : 'Retry failed email'}
                </button>
              )}
              <button
                type="button"
                className="button button-outline"
                onClick={closeSelectedEmail}
              >
                Close
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}
