import { useEffect, useState } from 'react'
import { ApiError, api, staffCommunicationSocketUrl } from './api'
import type { StaffCommunicationCall, StaffCommunicationPreferences } from './types'

export const STAFF_COMMUNICATION_EVENT = 'staff-communication-event'

export interface StaffCommunicationRealtimeEvent {
  type: string
  [key: string]: unknown
}

type ConnectionState = 'offline' | 'connecting' | 'connected' | 'reconnecting' | 'unavailable'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isCall(value: unknown): value is StaffCommunicationCall {
  if (!isRecord(value)) return false
  return typeof value.id === 'string'
    && typeof value.status === 'string'
    && isRecord(value.other_user)
}

export function useStaffCommunicationRealtime(token: string) {
  const [connectionState, setConnectionState] = useState<ConnectionState>('offline')
  const [connectionError, setConnectionError] = useState('')
  const [userId, setUserId] = useState<number | null>(null)
  const [unreadCount, setUnreadCount] = useState(0)
  const [incomingCall, setIncomingCall] = useState<StaffCommunicationCall | null>(null)
  const [preferences, setPreferences] = useState<StaffCommunicationPreferences | null>(null)

  useEffect(() => {
    if (!token) {
      setConnectionState('offline')
      setConnectionError('')
      setUserId(null)
      setUnreadCount(0)
      setIncomingCall(null)
      setPreferences(null)
      return
    }

    let active = true
    let socket: WebSocket | null = null
    let heartbeatId = 0
    let reconnectId = 0
    let retryDelay = 1000
    let notifyCalls = true

    void api.staffCommunicationPreferences(token)
      .then((value) => {
        if (!active) return
        notifyCalls = value.notify_calls
        setPreferences(value)
      })
      .catch((error: unknown) => {
        if (active) setConnectionError(error instanceof Error ? error.message : 'Notification preferences could not be loaded.')
      })

    const refreshUnread = () => {
      void api.staffCommunicationUnread(token)
        .then((result) => {
          if (active) setUnreadCount(result.unread_count)
        })
        .catch((error: unknown) => {
          if (active && !(error instanceof ApiError && error.status === 403)) {
            setConnectionError(error instanceof Error ? error.message : 'Unread messages could not be refreshed.')
          }
        })
    }

    const scheduleReconnect = () => {
      if (!active) return
      setConnectionState('reconnecting')
      reconnectId = window.setTimeout(() => {
        void connect()
      }, retryDelay)
      retryDelay = Math.min(retryDelay * 2, 30000)
    }

    const connect = async () => {
      setConnectionState('connecting')
      setConnectionError('')
      try {
        const ticket = await api.staffCommunicationSocketTicket(token)
        if (!active) return
        setUserId(ticket.user_id)
        socket = new WebSocket(staffCommunicationSocketUrl(ticket.ticket))
        const activeSocket = socket

        activeSocket.onopen = () => {
          if (!active) return
          retryDelay = 1000
          setConnectionState('connected')
          refreshUnread()
          heartbeatId = window.setInterval(() => {
            if (activeSocket.readyState === WebSocket.OPEN) {
              activeSocket.send(JSON.stringify({ type: 'heartbeat' }))
            }
          }, 25000)
        }

        activeSocket.onmessage = (messageEvent) => {
          let event: unknown
          try {
            event = JSON.parse(String(messageEvent.data)) as unknown
          } catch {
            setConnectionError('A realtime update could not be read.')
            return
          }
          if (!isRecord(event) || typeof event.type !== 'string') return
          const typedEvent = event as StaffCommunicationRealtimeEvent
          window.dispatchEvent(new CustomEvent(STAFF_COMMUNICATION_EVENT, { detail: typedEvent }))
          if (typedEvent.type === 'message.created' || typedEvent.type === 'message.read') {
            refreshUnread()
          }
          const call = typedEvent.call
          if (typedEvent.type === 'call.invited' && isCall(call) && notifyCalls) {
            setIncomingCall(call)
          }
          if (typedEvent.type === 'call.updated' && isCall(call)) {
            setIncomingCall((current) => (
              current?.id === call.id && call.status !== 'ringing'
                ? null
                : current
            ))
          }
        }

        activeSocket.onerror = () => {
          if (active) setConnectionError('Realtime connection interrupted; reconnecting.')
        }

        activeSocket.onclose = () => {
          window.clearInterval(heartbeatId)
          if (active && socket === activeSocket) scheduleReconnect()
        }
      } catch (error: unknown) {
        if (!active) return
        const message = error instanceof Error ? error.message : 'Realtime connection failed.'
        setConnectionError(message)
        if (error instanceof ApiError && [401, 403].includes(error.status)) {
          setConnectionState('unavailable')
          return
        }
        scheduleReconnect()
      }
    }

    const refreshListener = () => refreshUnread()
    const preferenceListener = (rawEvent: Event) => {
      if (!(rawEvent instanceof CustomEvent) || !isRecord(rawEvent.detail)) return
      const next = rawEvent.detail
      if (typeof next.notify_calls !== 'boolean' || typeof next.notify_messages !== 'boolean') return
      notifyCalls = next.notify_calls
      setPreferences({
        notify_calls: next.notify_calls,
        notify_messages: next.notify_messages,
      })
      if (!notifyCalls) setIncomingCall(null)
    }
    window.addEventListener('staff-communication-refresh-unread', refreshListener)
    window.addEventListener('staff-communication-preferences-updated', preferenceListener)
    void connect()
    return () => {
      active = false
      window.removeEventListener('staff-communication-refresh-unread', refreshListener)
      window.removeEventListener('staff-communication-preferences-updated', preferenceListener)
      window.clearInterval(heartbeatId)
      window.clearTimeout(reconnectId)
      socket?.close()
    }
  }, [token])

  return {
    connectionState,
    connectionError,
    incomingCall,
    userId,
    unreadCount: preferences?.notify_messages === false ? 0 : unreadCount,
    preferences,
    dismissIncomingCall: () => setIncomingCall(null),
  }
}
