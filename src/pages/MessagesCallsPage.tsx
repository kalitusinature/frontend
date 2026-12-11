import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import {
  ArrowDown,
  Check,
  CheckCheck,
  ChevronDown,
  LoaderCircle,
  MessageSquare,
  Search,
  Send,
  Settings2,
  Trash2,
  UsersRound,
} from 'lucide-react'
import { api } from '../api'
import type {
  StaffCommunicationAdminConversation,
  StaffCommunicationConversation,
  StaffCommunicationMessage,
  StaffCommunicationPreferences,
  StaffCommunicationPresence,
  StaffCommunicationSettings,
  StaffCommunicationUser,
} from '../types'
import { EmptyState, ErrorState, LoadingState, PageHeading } from '../components/ui'
import { formatDateTime } from '../utils'
import { STAFF_COMMUNICATION_EVENT, type StaffCommunicationRealtimeEvent } from '../staffCommunicationRealtime'
import './MessagesCallsPage.css'

interface MessagesCallsPageProps {
  token: string
  connectionState: string
  connectionError: string
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

export function MessagesCallsPage({
  token,
  connectionState,
  connectionError,
}: MessagesCallsPageProps) {
  const [settings, setSettings] = useState<StaffCommunicationSettings | null>(null)
  const [preferences, setPreferences] = useState<StaffCommunicationPreferences | null>(null)
  const [presence, setPresence] = useState<StaffCommunicationPresence | null>(null)
  const [directory, setDirectory] = useState<StaffCommunicationUser[]>([])
  const [conversations, setConversations] = useState<StaffCommunicationConversation[]>([])
  const [adminConversations, setAdminConversations] = useState<StaffCommunicationAdminConversation[]>([])
  const [selectedConversationId, setSelectedConversationId] = useState('')
  const [messages, setMessages] = useState<StaffCommunicationMessage[]>([])
  const [hasOlderMessages, setHasOlderMessages] = useState(false)
  const [loading, setLoading] = useState(true)
  const [loadingMessages, setLoadingMessages] = useState(false)
  const [loadingOlder, setLoadingOlder] = useState(false)
  const [sending, setSending] = useState(false)
  const [deletingConversationId, setDeletingConversationId] = useState('')
  const [search, setSearch] = useState('')
  const [draft, setDraft] = useState('')
  const [pageError, setPageError] = useState('')
  const [actionError, setActionError] = useState('')
  const [actionNotice, setActionNotice] = useState('')

  const selectedConversation = useMemo(
    () => conversations.find((conversation) => conversation.id === selectedConversationId) ?? null,
    [conversations, selectedConversationId],
  )
  const loadConversationMessages = useCallback(async (conversationId: string) => {
    setLoadingMessages(true)
    setActionError('')
    try {
      const result = await api.staffCommunicationMessages(token, conversationId)
      setMessages(result.messages)
      setHasOlderMessages(result.has_more)
      await api.markStaffConversationRead(token, conversationId)
      setConversations((current) => current.map((conversation) => (
        conversation.id === conversationId ? { ...conversation, unread_count: 0 } : conversation
      )))
      window.dispatchEvent(new Event('staff-communication-refresh-unread'))
    } catch (error: unknown) {
      setActionError(error instanceof Error ? error.message : 'Conversation messages could not be loaded.')
    } finally {
      setLoadingMessages(false)
    }
  }, [token])

  useEffect(() => {
    let active = true
    const load = async () => {
      setLoading(true)
      setPageError('')
      try {
        const loadedSettings = await api.staffCommunicationSettings(token)
        if (!active) return
        setSettings(loadedSettings)
        const [loadedPreferences, loadedPresence, loadedDirectory, loadedConversations, loadedAdminConversations] = await Promise.all([
          api.staffCommunicationPreferences(token),
          api.staffCommunicationPresence(token),
          loadedSettings.messaging_enabled
            ? api.staffCommunicationDirectory(token)
            : Promise.resolve([]),
          loadedSettings.messaging_enabled
            ? api.staffCommunicationConversations(token)
            : Promise.resolve([]),
          loadedSettings.can_manage
            ? api.staffCommunicationAdminConversations(token)
            : Promise.resolve([]),
        ])
        if (!active) return
        setPreferences(loadedPreferences)
        setPresence(loadedPresence)
        setDirectory(loadedDirectory)
        setConversations(loadedConversations)
        setAdminConversations(loadedAdminConversations)
        if (!selectedConversationId && loadedConversations.length > 0) {
          setSelectedConversationId(loadedConversations[0].id)
        }
      } catch (error: unknown) {
        if (active) setPageError(error instanceof Error ? error.message : 'Messages could not be loaded.')
      } finally {
        if (active) setLoading(false)
      }
    }
    void load()
    return () => { active = false }
  }, [selectedConversationId, token])

  useEffect(() => {
    if (!selectedConversationId || !settings?.messaging_enabled) {
      setMessages([])
      return
    }
    void loadConversationMessages(selectedConversationId)
  }, [loadConversationMessages, selectedConversationId, settings?.messaging_enabled])

  useEffect(() => {
    if (!settings?.messaging_enabled) {
      setDirectory([])
      return
    }
    let active = true
    const timer = window.setTimeout(() => {
      void api.staffCommunicationDirectory(token, search)
        .then((result) => { if (active) setDirectory(result) })
        .catch((error: unknown) => { if (active) setActionError(error instanceof Error ? error.message : 'Staff directory could not be searched.') })
    }, 250)
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [search, settings?.messaging_enabled, token])

  useEffect(() => {
    const handleRealtimeEvent = (rawEvent: Event) => {
      if (!(rawEvent instanceof CustomEvent) || !isRecord(rawEvent.detail)) return
      const event = rawEvent.detail as StaffCommunicationRealtimeEvent
      if (event.type === 'message.created' && isRecord(event.message)) {
        const message = event.message as unknown as StaffCommunicationMessage
        if (message.conversation_id === selectedConversationId) {
          setMessages((current) => current.some((item) => item.id === message.id)
            ? current
            : [...current, message])
          if (!message.is_mine) {
            void api.markStaffConversationRead(token, selectedConversationId)
              .then(() => window.dispatchEvent(new Event('staff-communication-refresh-unread')))
              .catch((error: unknown) => setActionError(error instanceof Error ? error.message : 'Message read status could not be updated.'))
          }
        }
        void api.staffCommunicationConversations(token)
          .then(setConversations)
          .catch((error: unknown) => setActionError(error instanceof Error ? error.message : 'Conversation list could not be refreshed.'))
        if (settings?.can_manage) {
          void api.staffCommunicationAdminConversations(token)
            .then(setAdminConversations)
            .catch((error: unknown) => setActionError(error instanceof Error ? error.message : 'Admin conversation list could not be refreshed.'))
        }
      }
      if (event.type === 'conversation.deleted' && typeof event.conversation_id === 'string') {
        setConversations((current) => current.filter((item) => item.id !== event.conversation_id))
        setAdminConversations((current) => current.filter((item) => item.id !== event.conversation_id))
        if (selectedConversationId === event.conversation_id) {
          setSelectedConversationId('')
          setMessages([])
        }
        window.dispatchEvent(new Event('staff-communication-refresh-unread'))
      }
      if (event.type === 'message.delivered') {
        const messageId = event.message_id
        const deliveredAt = event.delivered_at
        if (typeof messageId === 'number' && typeof deliveredAt === 'string') {
          setMessages((current) => current.map((message) => message.id === messageId
            ? { ...message, delivered_at: deliveredAt }
            : message))
        }
      }
      if (event.type === 'message.read' && typeof event.conversation_id === 'string') {
        const readAt = typeof event.read_at === 'string' ? new Date(event.read_at).getTime() : Number.POSITIVE_INFINITY
        setMessages((current) => current.map((message) => (
          message.conversation_id === event.conversation_id
            && message.is_mine
            && new Date(message.created_at).getTime() <= readAt
            ? { ...message, read_at: typeof event.read_at === 'string' ? event.read_at : message.read_at }
            : message
        )))
      }
      if (event.type === 'presence.updated' && typeof event.user_id === 'number') {
        const status = typeof event.status === 'string' ? event.status : 'offline'
        setDirectory((current) => current.map((user) => user.id === event.user_id
          ? { ...user, status: status as StaffCommunicationUser['status'], is_online: event.is_online === true || status !== 'offline' }
          : user))
      }
    }
    window.addEventListener(STAFF_COMMUNICATION_EVENT, handleRealtimeEvent)
    return () => window.removeEventListener(STAFF_COMMUNICATION_EVENT, handleRealtimeEvent)
  }, [selectedConversationId, settings?.can_manage, token])

  const startConversation = async (user: StaffCommunicationUser) => {
    setActionError('')
    try {
      const conversation = await api.startStaffConversation(token, user.id)
      setConversations((current) => [
        { ...conversation, last_message: null, unread_count: 0 },
        ...current.filter((item) => item.id !== conversation.id),
      ])
      setSelectedConversationId(conversation.id)
    } catch (error: unknown) {
      setActionError(error instanceof Error ? error.message : 'Could not open this conversation.')
    }
  }

  const sendMessage = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!selectedConversationId || !draft.trim() || sending) return
    setSending(true)
    setActionError('')
    try {
      const message = await api.sendStaffMessage(token, selectedConversationId, draft.trim())
      setMessages((current) => current.some((item) => item.id === message.id) ? current : [...current, message])
      setDraft('')
      void api.staffCommunicationConversations(token).then(setConversations)
      if (settings?.can_manage) {
        void api.staffCommunicationAdminConversations(token)
          .then(setAdminConversations)
          .catch((error: unknown) => setActionError(error instanceof Error ? error.message : 'Admin conversation list could not be refreshed.'))
      }
    } catch (error: unknown) {
      setActionError(error instanceof Error ? error.message : 'Message could not be sent.')
    } finally {
      setSending(false)
    }
  }

  const deleteConversation = async (conversation: StaffCommunicationAdminConversation) => {
    const participants = conversation.participants.map((participant) => participant.name).join(' and ')
    if (!window.confirm(
      `Permanently delete the conversation between ${participants}? All ${conversation.message_count} messages will be deleted for both staff members.`,
    )) return

    setDeletingConversationId(conversation.id)
    setActionError('')
    setActionNotice('')
    try {
      await api.deleteStaffCommunicationConversation(token, conversation.id)
      setAdminConversations((current) => current.filter((item) => item.id !== conversation.id))
      setConversations((current) => current.filter((item) => item.id !== conversation.id))
      if (selectedConversationId === conversation.id) {
        setSelectedConversationId('')
        setMessages([])
      }
      setActionNotice(`Conversation between ${participants} deleted.`)
      window.dispatchEvent(new Event('staff-communication-refresh-unread'))
    } catch (error: unknown) {
      setActionError(error instanceof Error ? error.message : 'Conversation could not be deleted.')
    } finally {
      setDeletingConversationId('')
    }
  }

  const loadOlderMessages = async () => {
    const before = messages[0]?.id
    if (!selectedConversationId || !before || loadingOlder) return
    setLoadingOlder(true)
    try {
      const page = await api.staffCommunicationMessages(token, selectedConversationId, { before })
      setMessages((current) => [...page.messages, ...current])
      setHasOlderMessages(page.has_more)
    } catch (error: unknown) {
      setActionError(error instanceof Error ? error.message : 'Older messages could not be loaded.')
    } finally {
      setLoadingOlder(false)
    }
  }

  const updatePresence = async (value: StaffCommunicationPresence['status']) => {
    try {
      setPresence(await api.updateStaffCommunicationPresence(token, value))
    } catch (error: unknown) {
      setActionError(error instanceof Error ? error.message : 'Availability could not be updated.')
    }
  }

  const updatePreference = async (field: keyof StaffCommunicationPreferences, value: boolean) => {
    if (!preferences) return
    const next = { ...preferences, [field]: value }
    setPreferences(next)
    try {
    const saved = await api.updateStaffCommunicationPreferences(token, { [field]: value })
    setPreferences(saved)
    window.dispatchEvent(new CustomEvent('staff-communication-preferences-updated', { detail: saved }))
    } catch (error: unknown) {
      setPreferences(preferences)
      setActionError(error instanceof Error ? error.message : 'Notification preferences could not be saved.')
    }
  }

  if (loading) return <LoadingState label="Loading messages…" />
  if (pageError) return <ErrorState message={pageError} />
  if (!settings) return <ErrorState message="Communication settings are unavailable." />

  return (
    <section className="messages-calls-page">
      <PageHeading
        eyebrow="STAFF COMMUNICATIONS"
        title="Messages"
        description="Private one-to-one messages for active staff accounts."
      />

      <div className={`communication-connection ${connectionState}`} role="status">
        <span className="communication-connection-dot" />
        <span>{connectionState === 'connected' ? 'Realtime connected' : connectionState === 'unavailable' ? 'Realtime unavailable' : connectionState === 'offline' ? 'Offline' : 'Connecting to realtime…'}</span>
        {connectionError && <small>{connectionError}</small>}
      </div>

      {!settings.messaging_enabled && (
        <div className="communication-disabled-note">
          <Settings2 size={17} /> Messaging is disabled. Ask an administrator to enable it in Settings.
        </div>
      )}

      <div className="communication-toolbar">
        <label className="communication-presence-control">
          <span>Availability</span>
          <select value={presence?.status ?? 'available'} onChange={(event) => void updatePresence(event.target.value as StaffCommunicationPresence['status'])}>
            <option value="available">Available</option>
            <option value="away">Away</option>
            <option value="busy">Busy</option>
            <option value="do_not_disturb">Do not disturb</option>
          </select>
          <ChevronDown size={14} />
        </label>
        {preferences && (
          <div className="communication-preferences">
            <label><input type="checkbox" checked={preferences.notify_messages} onChange={(event) => void updatePreference('notify_messages', event.target.checked)} /> Unread message badge</label>
          </div>
        )}
      </div>

      <div className="communication-workspace">
        <aside className="communication-sidebar">
          <div className="communication-search">
            <Search size={16} />
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Find staff" aria-label="Search staff directory" />
          </div>
          <section className="communication-list-section">
            <div className="communication-list-heading"><h2>Conversations</h2><span>{conversations.length}</span></div>
            {!settings.messaging_enabled ? (
              <p className="communication-list-note">Messaging is currently disabled.</p>
            ) : conversations.length ? (
              <div className="communication-conversation-list">
                {conversations.map((conversation) => (
                  <button
                    className={`communication-conversation ${selectedConversationId === conversation.id ? 'selected' : ''}`}
                    key={conversation.id}
                    type="button"
                    onClick={() => setSelectedConversationId(conversation.id)}
                  >
                    <StaffAvatar user={conversation.user} />
                    <span className="communication-conversation-copy">
                      <strong>{conversation.user.name}</strong>
                      <small>@{conversation.user.username}</small>
                      <small>{conversation.last_message?.content ?? (conversation.user.department || 'Start a conversation')}</small>
                    </span>
                    {conversation.unread_count > 0 && <span className="communication-unread">{conversation.unread_count > 99 ? '99+' : conversation.unread_count}</span>}
                  </button>
                ))}
              </div>
            ) : (
              <p className="communication-list-note">No conversations yet. Choose a colleague below to start one.</p>
            )}
          </section>

          {settings.can_manage && (
            <section className="communication-list-section communication-admin-section">
              <div className="communication-list-heading">
                <h2>Manage staff chats</h2>
                <span>{adminConversations.length}</span>
              </div>
              {adminConversations.length ? (
                <div className="communication-admin-list">
                  {adminConversations.map((conversation) => {
                    const participantNames = conversation.participants.map((participant) => participant.name).join(' · ')
                    return (
                      <article className="communication-admin-conversation" key={conversation.id}>
                        <div className="communication-admin-conversation-copy">
                          <strong>{participantNames || 'Staff conversation'}</strong>
                          <small>{conversation.participants.map((participant) => `@${participant.username}`).join(' · ')}</small>
                          <small>{conversation.message_count} messages · {formatDateTime(conversation.updated_at)}</small>
                        </div>
                        <button
                          className="communication-admin-delete"
                          type="button"
                          aria-label={`Delete conversation between ${participantNames}`}
                          title="Delete conversation"
                          disabled={deletingConversationId === conversation.id}
                          onClick={() => void deleteConversation(conversation)}
                        >
                          {deletingConversationId === conversation.id
                            ? <LoaderCircle className="spin" size={16} />
                            : <Trash2 size={16} />}
                        </button>
                      </article>
                    )
                  })}
                </div>
              ) : (
                <p className="communication-list-note">No staff conversations with messages to manage.</p>
              )}
            </section>
          )}

          <section className="communication-list-section">
            <div className="communication-list-heading"><h2>Staff directory</h2><span>{directory.length}</span></div>
            <div className="communication-directory-list">
              {directory.map((user) => (
                <article className="communication-directory-row" key={user.id}>
                  <StaffAvatar user={user} />
                  <span className="communication-directory-copy">
                    <strong>{user.name}</strong>
                    <small>@{user.username}</small>
                    <small>{user.department || user.position || user.status}</small>
                    <em className={user.is_online ? 'online' : ''}>{user.is_online ? user.status.replaceAll('_', ' ') : 'Offline'}</em>
                  </span>
                  <div className="communication-directory-actions">
                    {settings.messaging_enabled && <button type="button" aria-label={`Message ${user.name}`} title="Message" onClick={() => void startConversation(user)}><MessageSquare size={16} /></button>}
                  </div>
                </article>
              ))}
              {directory.length === 0 && <p className="communication-list-note">No other active staff accounts found.</p>}
            </div>
          </section>
        </aside>

        <section className="communication-thread">
          {selectedConversation && settings.messaging_enabled ? (
            <>
              <header className="communication-thread-header">
                <StaffAvatar user={selectedConversation.user} />
                <div><strong>{selectedConversation.user.name}</strong><small>@{selectedConversation.user.username}</small><small>{selectedConversation.user.department || selectedConversation.user.position || 'Staff member'} · {selectedConversation.user.is_online ? selectedConversation.user.status.replaceAll('_', ' ') : 'Offline'}</small></div>
              </header>
              <div className="communication-message-list">
                {hasOlderMessages && (
                  <button className="communication-load-older" type="button" disabled={loadingOlder} onClick={() => void loadOlderMessages()}>
                    {loadingOlder ? <LoaderCircle className="spin" size={15} /> : <ArrowDown size={15} />} Load older messages
                  </button>
                )}
                {loadingMessages ? <LoadingState label="Loading messages…" /> : messages.length ? messages.map((message) => (
                  <article className={`communication-message ${message.is_mine ? 'mine' : ''}`} key={message.id}>
                    <div className="communication-message-bubble">
                      {!message.is_mine && <strong>{message.sender_name}</strong>}
                      <p>{message.content}</p>
                      <footer>
                        <time>{formatDateTime(message.created_at)}</time>
                        {message.is_mine && (message.read_at ? <CheckCheck size={14} aria-label="Read" /> : message.delivered_at ? <CheckCheck size={14} aria-label="Delivered" /> : <Check size={14} aria-label="Sent" />)}
                      </footer>
                    </div>
                  </article>
                )                ) : <EmptyState title="Start the conversation" description="Send a private message to this staff member." />}
              </div>
              <form className="communication-composer" onSubmit={(event) => void sendMessage(event)}>
                <textarea value={draft} maxLength={4000} rows={2} placeholder="Write a message…" onChange={(event) => setDraft(event.target.value)} disabled={sending} />
                <button type="submit" className="communication-button primary" disabled={!draft.trim() || sending}>
                  {sending ? <LoaderCircle className="spin" size={16} /> : <Send size={16} />} Send
                </button>
              </form>
            </>
          ) : settings.messaging_enabled ? (
            <EmptyState title="Your conversations" description="Select a conversation or find a colleague in the staff directory." />
          ) : (
            <EmptyState title="Messaging is disabled" description="Ask an administrator to enable staff messaging." />
          )}
        </section>
      </div>

      {actionError && <ErrorState message={actionError} />}
      {actionNotice && <p className="communication-inline-success" role="status">{actionNotice}</p>}
      {connectionError && connectionState !== 'connected' && <p className="communication-inline-error">{connectionError}</p>}
    </section>
  )
}

function StaffAvatar({ user }: { user: StaffCommunicationUser }) {
  return (
    <span className={`communication-avatar ${user.is_online ? 'online' : ''}`} aria-hidden="true">
      {user.name.trim().slice(0, 1).toUpperCase() || <UsersRound size={16} />}
    </span>
  )
}
