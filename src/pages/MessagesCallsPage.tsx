import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import {
  ArrowDown,
  Check,
  CheckCheck,
  ChevronDown,
  LoaderCircle,
  MessageSquare,
  Mic,
  MicOff,
  Phone,
  PhoneCall,
  PhoneIncoming,
  PhoneOff,
  Search,
  Send,
  Settings2,
  UsersRound,
} from 'lucide-react'
import type { Room as LiveKitRoom } from 'livekit-client'
import { api } from '../api'
import type {
  StaffCommunicationCall,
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
  userId: number | null
  connectionState: string
  connectionError: string
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function formatCallDuration(startedAt: string | null, now: number): string {
  if (!startedAt) return '00:00'
  const totalSeconds = Math.max(0, Math.floor((now - new Date(startedAt).getTime()) / 1000))
  const minutes = Math.floor(totalSeconds / 60).toString().padStart(2, '0')
  const seconds = (totalSeconds % 60).toString().padStart(2, '0')
  return `${minutes}:${seconds}`
}

export function MessagesCallsPage({
  token,
  userId,
  connectionState,
  connectionError,
}: MessagesCallsPageProps) {
  const [settings, setSettings] = useState<StaffCommunicationSettings | null>(null)
  const [preferences, setPreferences] = useState<StaffCommunicationPreferences | null>(null)
  const [presence, setPresence] = useState<StaffCommunicationPresence | null>(null)
  const [directory, setDirectory] = useState<StaffCommunicationUser[]>([])
  const [conversations, setConversations] = useState<StaffCommunicationConversation[]>([])
  const [calls, setCalls] = useState<StaffCommunicationCall[]>([])
  const [selectedConversationId, setSelectedConversationId] = useState('')
  const [messages, setMessages] = useState<StaffCommunicationMessage[]>([])
  const [hasOlderMessages, setHasOlderMessages] = useState(false)
  const [loading, setLoading] = useState(true)
  const [loadingMessages, setLoadingMessages] = useState(false)
  const [loadingOlder, setLoadingOlder] = useState(false)
  const [sending, setSending] = useState(false)
  const [search, setSearch] = useState('')
  const [draft, setDraft] = useState('')
  const [pageError, setPageError] = useState('')
  const [actionError, setActionError] = useState('')
  const [incomingCall, setIncomingCall] = useState<StaffCommunicationCall | null>(null)
  const [activeCallId, setActiveCallId] = useState('')
  const [callConnecting, setCallConnecting] = useState(false)
  const [callConnected, setCallConnected] = useState(false)
  const [callMuted, setCallMuted] = useState(false)
  const [callNow, setCallNow] = useState(Date.now())
  const roomRef = useRef<LiveKitRoom | null>(null)
  const audioContainerRef = useRef<HTMLDivElement | null>(null)
  const joiningCallRef = useRef('')

  const selectedConversation = useMemo(
    () => conversations.find((conversation) => conversation.id === selectedConversationId) ?? null,
    [conversations, selectedConversationId],
  )
  const selectedCall = calls.find((call) => call.id === activeCallId) ?? null
  const incomingForUser = incomingCall
    ?? calls.find((call) => call.status === 'ringing' && call.recipient.id === userId)
    ?? null
  const showIncomingAlert = incomingForUser && preferences?.notify_calls !== false

  const refreshCalls = useCallback(async () => {
    const loadedCalls = await api.staffCommunicationCalls(token)
    setCalls(loadedCalls)
    return loadedCalls
  }, [token])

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

  const joinCall = useCallback(async (callId: string) => {
    if (roomRef.current || joiningCallRef.current === callId) return
    joiningCallRef.current = callId
    setActiveCallId(callId)
    setCallConnecting(true)
    setActionError('')
    try {
      const access = await api.staffCallToken(token, callId)
      const { Room, RoomEvent, Track } = await import('livekit-client')
      const room = new Room({ adaptiveStream: true, dynacast: true })
      room.on(RoomEvent.TrackSubscribed, (track) => {
        if (track.kind !== Track.Kind.Audio) return
        const element = track.attach()
        element.autoplay = true
        element.setAttribute('playsinline', '')
        audioContainerRef.current?.appendChild(element)
      })
      room.on(RoomEvent.TrackUnsubscribed, (track) => {
        for (const element of track.detach()) element.remove()
      })
      room.on(RoomEvent.Disconnected, () => {
        if (roomRef.current === room) {
          roomRef.current = null
          setCallConnected(false)
          setCallMuted(false)
          setActiveCallId('')
          void api.updateStaffCall(token, callId, 'fail')
            .then(() => refreshCalls())
            .catch((error: unknown) => setActionError(error instanceof Error ? error.message : 'Disconnected call status could not be updated.'))
        }
      })
      roomRef.current = room
      await room.connect(access.url, access.token)
      await room.localParticipant.setMicrophoneEnabled(true)
      setCallConnected(true)
      setCallMuted(false)
    } catch (error: unknown) {
      const failedRoom = roomRef.current
      roomRef.current = null
      failedRoom?.disconnect()
      setCallConnected(false)
      setActionError(error instanceof Error ? error.message : 'Could not join the voice call.')
      try {
        await api.updateStaffCall(token, callId, 'fail')
        await refreshCalls()
        setActiveCallId('')
      } catch (updateError: unknown) {
        setActionError(updateError instanceof Error ? updateError.message : 'Call failed and its status could not be updated.')
      }
    } finally {
      setCallConnecting(false)
      joiningCallRef.current = ''
    }
  }, [refreshCalls, token])

  useEffect(() => {
    let active = true
    const load = async () => {
      setLoading(true)
      setPageError('')
      try {
        const loadedSettings = await api.staffCommunicationSettings(token)
        if (!active) return
        setSettings(loadedSettings)
        const [loadedPreferences, loadedPresence, loadedCalls, loadedDirectory, loadedConversations] = await Promise.all([
          api.staffCommunicationPreferences(token),
          api.staffCommunicationPresence(token),
          api.staffCommunicationCalls(token),
          loadedSettings.messaging_enabled || loadedSettings.voice_available
            ? api.staffCommunicationDirectory(token)
            : Promise.resolve([]),
          loadedSettings.messaging_enabled
            ? api.staffCommunicationConversations(token)
            : Promise.resolve([]),
        ])
        if (!active) return
        setPreferences(loadedPreferences)
        setPresence(loadedPresence)
        setCalls(loadedCalls)
        setDirectory(loadedDirectory)
        setConversations(loadedConversations)
        const pending = loadedCalls.find((call) => call.status === 'ringing' && call.recipient.id === userId)
        if (pending) setIncomingCall(pending)
        const existingCall = loadedCalls.find((call) => call.status === 'accepted')
        if (existingCall) void joinCall(existingCall.id)
        if (!selectedConversationId && loadedConversations.length > 0) {
          setSelectedConversationId(loadedConversations[0].id)
        }
      } catch (error: unknown) {
        if (active) setPageError(error instanceof Error ? error.message : 'Messages & Calls could not be loaded.')
      } finally {
        if (active) setLoading(false)
      }
    }
    void load()
    return () => { active = false }
  }, [joinCall, selectedConversationId, token, userId])

  useEffect(() => {
    if (!selectedConversationId || !settings?.messaging_enabled) {
      setMessages([])
      return
    }
    void loadConversationMessages(selectedConversationId)
  }, [loadConversationMessages, selectedConversationId, settings?.messaging_enabled])

  useEffect(() => {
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
  }, [search, token])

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
          if (message.sender_id !== userId) {
            void api.markStaffConversationRead(token, selectedConversationId)
              .then(() => window.dispatchEvent(new Event('staff-communication-refresh-unread')))
              .catch((error: unknown) => setActionError(error instanceof Error ? error.message : 'Message read status could not be updated.'))
          }
        }
        void api.staffCommunicationConversations(token)
          .then(setConversations)
          .catch((error: unknown) => setActionError(error instanceof Error ? error.message : 'Conversation list could not be refreshed.'))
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
      if (event.type === 'call.invited' && isRecord(event.call)) {
        const call = event.call as unknown as StaffCommunicationCall
        setIncomingCall(call)
        setCalls((current) => [call, ...current.filter((item) => item.id !== call.id)])
      }
      if (event.type === 'call.updated' && isRecord(event.call)) {
        const call = event.call as unknown as StaffCommunicationCall
        setCalls((current) => [call, ...current.filter((item) => item.id !== call.id)])
        if (call.status === 'accepted') void joinCall(call.id)
        if (call.status !== 'ringing') {
          setIncomingCall((current) => current?.id === call.id ? null : current)
        }
        if (['declined', 'missed', 'cancelled', 'ended', 'failed'].includes(call.status)) {
          roomRef.current?.disconnect()
          roomRef.current = null
          setCallConnected(false)
          setActiveCallId('')
        }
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
  }, [joinCall, selectedConversationId, token, userId])

  useEffect(() => {
    if (!selectedCall?.accepted_at) return
    const interval = window.setInterval(() => setCallNow(Date.now()), 1000)
    return () => window.clearInterval(interval)
  }, [selectedCall?.accepted_at])

  useEffect(() => {
    const ringing = calls.find((call) => call.status === 'ringing')
    if (!ringing) return
    const elapsed = Date.now() - new Date(ringing.created_at).getTime()
    const timer = window.setTimeout(() => {
      void refreshCalls().catch((error: unknown) => setActionError(error instanceof Error ? error.message : 'Call status could not be refreshed.'))
    }, Math.max(0, 45000 - elapsed))
    return () => window.clearTimeout(timer)
  }, [calls, refreshCalls])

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
    } catch (error: unknown) {
      setActionError(error instanceof Error ? error.message : 'Message could not be sent.')
    } finally {
      setSending(false)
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

  const startCall = async (user: StaffCommunicationUser) => {
    setActionError('')
    if (!settings?.voice_available) {
      setActionError('Voice calls are unavailable until an administrator enables and tests LiveKit.')
      return
    }
    try {
      const conversation = settings.messaging_enabled
        ? await api.startStaffConversation(token, user.id)
        : null
      const call = await api.startStaffCall(token, user.id)
      setCalls((current) => [call, ...current.filter((item) => item.id !== call.id)])
      setActiveCallId(call.id)
      if (conversation) {
        setSelectedConversationId(conversation.id)
      }
    } catch (error: unknown) {
      setActionError(error instanceof Error ? error.message : 'Call could not be started.')
    }
  }

  const actOnCall = async (call: StaffCommunicationCall, action: 'accept' | 'decline' | 'cancel' | 'end') => {
    setActionError('')
    try {
      const updated = await api.updateStaffCall(token, call.id, action)
      setCalls((current) => [updated, ...current.filter((item) => item.id !== updated.id)])
      if (action === 'accept') {
        setIncomingCall(null)
        await joinCall(call.id)
      } else {
        const endedRoom = roomRef.current
        roomRef.current = null
        endedRoom?.disconnect()
        setCallConnected(false)
        setActiveCallId('')
        setIncomingCall(null)
      }
      window.dispatchEvent(new Event('staff-communication-refresh-unread'))
    } catch (error: unknown) {
      setActionError(error instanceof Error ? error.message : `Call could not be ${action}ed.`)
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

  const toggleMicrophone = async () => {
    const room = roomRef.current
    if (!room) return
    try {
      await room.localParticipant.setMicrophoneEnabled(callMuted)
      setCallMuted(!callMuted)
    } catch (error: unknown) {
      setActionError(error instanceof Error ? error.message : 'Microphone access could not be changed.')
    }
  }

  useEffect(() => () => {
    const activeRoom = roomRef.current
    const callId = activeCallId
    roomRef.current = null
    activeRoom?.disconnect()
    if (activeRoom && callId) {
      void api.updateStaffCall(token, callId, 'end')
        .catch((error: unknown) => console.error('Could not end the call after leaving Messages & Calls.', error))
    }
  }, [activeCallId, token])

  if (loading) return <LoadingState label="Loading Messages & Calls…" />
  if (pageError) return <ErrorState message={pageError} />
  if (!settings) return <ErrorState message="Communication settings are unavailable." />

  return (
    <section className="messages-calls-page">
      <PageHeading
        eyebrow="STAFF COMMUNICATIONS"
        title="Messages & Calls"
        description="Private one-to-one messages and voice calls for linked staff accounts."
      />

      <div className={`communication-connection ${connectionState}`} role="status">
        <span className="communication-connection-dot" />
        <span>{connectionState === 'connected' ? 'Realtime connected' : connectionState === 'unavailable' ? 'Realtime unavailable' : connectionState === 'offline' ? 'Offline' : 'Connecting to realtime…'}</span>
        {connectionError && <small>{connectionError}</small>}
      </div>

      {!settings.messaging_enabled && !settings.voice_available && (
        <div className="communication-disabled-note">
          <Settings2 size={17} /> Messaging and voice are disabled. Ask an administrator to enable them in Settings.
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
            <label><input type="checkbox" checked={preferences.notify_calls} onChange={(event) => void updatePreference('notify_calls', event.target.checked)} /> Incoming call alerts</label>
          </div>
        )}
      </div>

      {showIncomingAlert && incomingForUser && (
        <div className="communication-incoming-call" role="alert">
          <span className="communication-call-icon"><PhoneIncoming size={19} /></span>
          <div><strong>Incoming call from {incomingForUser.other_user.name}</strong><small>{incomingForUser.other_user.department || 'Staff member'} · voice call</small></div>
          <button type="button" className="communication-button primary" onClick={() => void actOnCall(incomingForUser, 'accept')}><Phone size={16} /> Accept</button>
          <button type="button" className="communication-button subtle" onClick={() => void actOnCall(incomingForUser, 'decline')}><PhoneOff size={16} /> Decline</button>
        </div>
      )}

      {selectedCall && (
        <div className="communication-active-call" role="status">
          <span className="communication-call-icon"><PhoneCall size={19} /></span>
          <div className="communication-active-call-copy">
            <strong>{callConnected ? `In call with ${selectedCall.other_user.name}` : callConnecting ? 'Connecting call…' : `Calling ${selectedCall.other_user.name}`}</strong>
            <small>{selectedCall.accepted_at ? formatCallDuration(selectedCall.accepted_at, callNow) : 'Ringing'}</small>
          </div>
          {callConnecting && <LoaderCircle className="spin" size={17} />}
          <button type="button" className="communication-button subtle" disabled={!callConnected} onClick={() => void toggleMicrophone()} aria-label={callMuted ? 'Unmute microphone' : 'Mute microphone'}>
            {callMuted ? <MicOff size={17} /> : <Mic size={17} />} {callMuted ? 'Unmute' : 'Mute'}
          </button>
          <button type="button" className="communication-button danger" onClick={() => void actOnCall(selectedCall, selectedCall.status === 'ringing' && selectedCall.caller.id === userId ? 'cancel' : 'end')}>
            <PhoneOff size={16} /> End call
          </button>
        </div>
      )}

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
                    <button type="button" aria-label={`Call ${user.name}`} title="Call" disabled={!settings.voice_available} onClick={() => void startCall(user)}><Phone size={16} /></button>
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
                <button type="button" className="communication-icon-button" disabled={!settings.voice_available} title="Start voice call" onClick={() => void startCall(selectedConversation.user)}><PhoneCall size={18} /></button>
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
                <div ref={audioContainerRef} className="communication-audio-container" />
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
            <EmptyState title="Voice calls" description="Select a colleague in the directory to start a voice call." />
          )}
        </section>
      </div>

      <section className="communication-call-history">
        <div className="communication-list-heading"><h2>Recent calls</h2><span>{calls.length}</span></div>
        {calls.length ? calls.slice(0, 8).map((call) => (
          <article className="communication-call-row" key={call.id}>
            <span className={`communication-call-history-icon ${call.status}`}><PhoneCall size={16} /></span>
            <div><strong>{call.other_user.name}</strong><small>{call.status.replaceAll('_', ' ')} · {formatDateTime(call.created_at)}</small></div>
            {call.status === 'ringing' && call.caller.id === userId && (
              <button type="button" className="communication-button subtle" onClick={() => void actOnCall(call, 'cancel')}><PhoneOff size={15} /> Cancel</button>
            )}
            {call.status === 'ringing' && call.recipient.id === userId && (
              <>
                <button type="button" className="communication-button primary" onClick={() => void actOnCall(call, 'accept')}><Phone size={15} /> Accept</button>
                <button type="button" className="communication-button subtle" onClick={() => void actOnCall(call, 'decline')}><PhoneOff size={15} /> Decline</button>
              </>
            )}
          </article>
        )) : <p className="communication-list-note">No calls yet.</p>}
      </section>

      {actionError && <ErrorState message={actionError} />}
      {connectionError && connectionState !== 'connected' && <p className="communication-inline-error">{connectionError}</p>}
      <div className="communication-screen-reader" aria-live="polite">
        {callConnected ? 'Voice call connected.' : callConnecting ? 'Connecting voice call.' : ''}
      </div>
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
