import { useCallback, useEffect, useId, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import {
  Building2,
  Bell,
  Check,
  ChevronDown,
  Clock3,
  KeyRound,
  LoaderCircle,
  MessageSquare,
  Plus,
  Save,
  Settings2,
  Shield,
  Smartphone,
  Trash2,
  UsersRound,
  X,
} from 'lucide-react'
import { api } from '../api'
import type {
  PageAccessOption,
  SettingsAuditEntry,
  SettingsCapabilities,
  StaffCommunicationSettings,
  StaffRole,
  StaffUser,
  SystemConfiguration,
  SystemConfigurationResponse,
  TemporaryPasswordResponse,
} from '../types'
import type {
  FinanceAccount,
  PurchasingSettings,
} from '../purchasingTypes'
import { formatDateTime } from '../utils'
import { ErrorState, LoadingState, Modal, PageHeading } from '../components/ui'
import { NotificationSettingsPanel } from '../components/NotificationCenter'
import { DeveloperSecurityPanel } from './DeveloperSecurityPanel'
import {
  fetchAndroidRelease,
  getAndroidAppVersion,
  getLastAndroidUpdateCheck,
  hasAndroidUpdate,
  isAndroidUpdateMandatory,
  openAndroidUpdater,
  saveLastAndroidUpdateCheck,
  type AndroidReleaseInfo,
} from '../androidUpdates'
import './SettingsPage.css'

type SettingsTab = 'business' | 'general' | 'users' | 'accounting' | 'communications' | 'notifications' | 'security' | 'about'

const settingsTabs: Array<{
  id: SettingsTab
  label: string
  icon: typeof Building2
}> = [
  { id: 'business', label: 'Business information', icon: Building2 },
  { id: 'general', label: 'General preferences', icon: Settings2 },
  { id: 'users', label: 'Users & permissions', icon: UsersRound },
  { id: 'accounting', label: 'Accounting settings', icon: Shield },
  { id: 'communications', label: 'Messages', icon: MessageSquare },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'security', label: 'Privileged access', icon: KeyRound },
  { id: 'about', label: 'About', icon: Smartphone },
]

const businessFields: Array<{
  key: keyof SystemConfiguration
  label: string
  type?: string
  wide?: boolean
}> = [
  { key: 'business_name', label: 'Legal business name' },
  { key: 'trading_name', label: 'Trading name' },
  { key: 'business_phone', label: 'Business phone', type: 'tel' },
  { key: 'business_email', label: 'Business email', type: 'email' },
  { key: 'website', label: 'Website', type: 'url' },
  { key: 'authorized_representative', label: 'Authorized representative' },
  { key: 'registration_number', label: 'Registration number' },
  { key: 'tax_identification_number', label: 'Tax identification number' },
  { key: 'business_address', label: 'Street address', wide: true },
  { key: 'city', label: 'City' },
  { key: 'district', label: 'District' },
  { key: 'country', label: 'Country' },
  { key: 'business_description', label: 'Business description', wide: true },
]

const monthNames = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

const accountingMappings: Array<{
  key: keyof Omit<PurchasingSettings, 'approval_threshold_ugx'>
  label: string
  accountType: FinanceAccount['account_type']
  optional?: boolean
}> = [
  { key: 'inventory_account', label: 'Inventory asset', accountType: 'asset' },
  { key: 'grni_account', label: 'Goods received not invoiced', accountType: 'liability' },
  { key: 'payable_account', label: 'Accounts payable', accountType: 'liability' },
  { key: 'cash_account', label: 'Cash', accountType: 'asset' },
  { key: 'bank_account', label: 'Bank', accountType: 'asset' },
  { key: 'expense_account', label: 'Purchasing expense', accountType: 'expense' },
  { key: 'tax_asset_account', label: 'Recoverable tax', accountType: 'asset' },
  { key: 'sales_revenue_account', label: 'Sales revenue', accountType: 'income', optional: true },
  { key: 'accounts_receivable_account', label: 'Accounts receivable', accountType: 'asset', optional: true },
  { key: 'sales_tax_liability_account', label: 'Sales tax liability', accountType: 'liability', optional: true },
  { key: 'cogs_account', label: 'Cost of goods sold', accountType: 'expense', optional: true },
]

interface SettingsPageProps {
  token: string
  notify: (message: string) => void
  onConfigurationChange: (configuration: SystemConfiguration) => void
}

function getErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback
}

function SettingsPage({
  token,
  notify,
  onConfigurationChange,
}: SettingsPageProps) {
  const [activeTab, setActiveTab] = useState<SettingsTab>('business')
  const androidApp = useMemo(() => getAndroidAppVersion(), [])
  const [androidRelease, setAndroidRelease] = useState<AndroidReleaseInfo | null>(null)
  const [androidUpdateLoading, setAndroidUpdateLoading] = useState(false)
  const [androidUpdateError, setAndroidUpdateError] = useState('')
  const [androidLastChecked, setAndroidLastChecked] = useState(() => {
    const saved = getLastAndroidUpdateCheck()
    if (saved) return saved
    const timestamp = Number(
      new URLSearchParams(window.location.search).get('kalitusiUpdateLastCheck'),
    )
    return Number.isFinite(timestamp) && timestamp > 0
      ? new Date(timestamp).toISOString()
      : ''
  })
  const [configuration, setConfiguration] = useState<SystemConfiguration | null>(null)
  const [capabilities, setCapabilities] = useState<SettingsCapabilities | null>(null)
  const [users, setUsers] = useState<StaffUser[]>([])
  const [roles, setRoles] = useState<StaffRole[]>([])
  const [pageAccessOptions, setPageAccessOptions] = useState<PageAccessOption[]>([])
  const [accounting, setAccounting] = useState<PurchasingSettings | null>(null)
  const [communicationSettings, setCommunicationSettings] = useState<StaffCommunicationSettings | null>(null)
  const [accounts, setAccounts] = useState<FinanceAccount[]>([])
  const [auditEntries, setAuditEntries] = useState<SettingsAuditEntry[]>([])
  const [roleDrafts, setRoleDrafts] = useState<Record<number, string[]>>({})
  const [rolePageDrafts, setRolePageDrafts] = useState<Record<number, string[]>>({})
  const [createdRoleDialog, setCreatedRoleDialog] = useState<StaffRole | null>(null)
  const [createdRolePages, setCreatedRolePages] = useState<string[]>([])
  const [newRoleAccessSetup, setNewRoleAccessSetup] = useState(false)
  const [roleDialogError, setRoleDialogError] = useState('')
  const [logoFile, setLogoFile] = useState<File | null>(null)
  const [removeLogo, setRemoveLogo] = useState(false)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [loadWarnings, setLoadWarnings] = useState<Record<string, string>>({})
  const [newUser, setNewUser] = useState({
    username: '',
    email: '',
    first_name: '',
    last_name: '',
    roles: [] as string[],
  })
  const [newRoleName, setNewRoleName] = useState('')
  const [temporaryPassword, setTemporaryPassword] = useState('')
  const [deleteConfirmation, setDeleteConfirmation] = useState<StaffUser | null>(null)
  const [deleteError, setDeleteError] = useState('')
  const logoPreviewUrl = useMemo(
    () => logoFile ? URL.createObjectURL(logoFile) : '',
    [logoFile],
  )
  const availableSettingsTabs = useMemo(
    () => settingsTabs.filter(({ id }) => (
      (id !== 'about' || androidApp !== null)
      && (id !== 'security' || capabilities?.can_manage_users === true)
    )),
    [androidApp, capabilities?.can_manage_users],
  )

  const refreshAndroidRelease = useCallback(async () => {
    if (!androidApp) return
    setAndroidUpdateLoading(true)
    setAndroidUpdateError('')
    try {
      const release = await fetchAndroidRelease()
      setAndroidRelease(release)
      const checkedAt = new Date().toISOString()
      setAndroidLastChecked(checkedAt)
      saveLastAndroidUpdateCheck(checkedAt)
    } catch (cause: unknown) {
      setAndroidUpdateError(getErrorMessage(cause, 'Update information could not be loaded.'))
    } finally {
      setAndroidUpdateLoading(false)
    }
  }, [androidApp])

  useEffect(() => {
    if (!androidApp) return
    const timer = window.setTimeout(() => {
      void refreshAndroidRelease()
    }, 0)
    return () => window.clearTimeout(timer)
  }, [androidApp, refreshAndroidRelease])

  useEffect(() => {
    return () => {
      if (logoPreviewUrl) URL.revokeObjectURL(logoPreviewUrl)
    }
  }, [logoPreviewUrl])

  useEffect(() => {
    let active = true
    const load = async () => {
      try {
        const response = await api.systemSettings(token)
        if (!active) return
        setConfiguration(response.configuration)
        setCapabilities(response.capabilities)
        onConfigurationChange(response.configuration)

        const warnings: Record<string, string> = {}
        const [userData, accountingData, accountData, auditData, communicationData] = await Promise.all([
          response.capabilities.can_manage_users
            ? Promise.all([api.staffUsers(token), api.staffRolePageAccess(token)])
                .then(([loadedUsers, roleAccess]) => ({ loadedUsers, roleAccess }))
                .catch((cause: unknown) => {
                  warnings.users = getErrorMessage(cause, 'User management could not be loaded.')
                  return null
                })
            : Promise.resolve(null),
          response.capabilities.can_manage_accounting
            ? api.purchasingSettings(token).catch((cause: unknown) => {
                warnings.accounting = getErrorMessage(cause, 'Accounting settings could not be loaded.')
                return null
              })
            : Promise.resolve(null),
          response.capabilities.can_manage_accounting
            ? api.financeAccounts(token).catch((cause: unknown) => {
                warnings.accounts = getErrorMessage(cause, 'Finance accounts could not be loaded.')
                return null
              })
            : Promise.resolve(null),
          response.capabilities.can_manage_business
            ? api.systemSettingsAudit(token).catch((cause: unknown) => {
                warnings.audit = getErrorMessage(cause, 'Settings audit history could not be loaded.')
                return null
              })
            : Promise.resolve(null),
          response.capabilities.can_manage_business
            ? api.staffCommunicationSettings(token).catch((cause: unknown) => {
                warnings.communications = getErrorMessage(cause, 'Communication settings could not be loaded.')
                return null
              })
            : Promise.resolve(null),
        ])

        if (!active) return
        if (userData) {
          setUsers(userData.loadedUsers)
          setRoles(userData.roleAccess.roles)
          setPageAccessOptions(userData.roleAccess.pages)
          setRoleDrafts(
            Object.fromEntries(
              userData.loadedUsers.map((user) => [user.id, user.roles]),
            ),
          )
          setRolePageDrafts(
            Object.fromEntries(
              userData.roleAccess.roles.map((role) => [role.id, role.pages ?? []]),
            ),
          )
        }
        setAccounting(accountingData)
        setCommunicationSettings(communicationData)
        setAccounts(accountData ?? [])
        setAuditEntries(auditData ?? [])
        setLoadWarnings(warnings)
      } catch (cause: unknown) {
        if (active) setError(getErrorMessage(cause, 'Settings could not be loaded.'))
      } finally {
        if (active) setLoading(false)
      }
    }

    void load()
    return () => {
      active = false
    }
  }, [onConfigurationChange, token])

  const roleNames = useMemo(() => roles.map((role) => role.name), [roles])

  const updateConfiguration = <K extends keyof SystemConfiguration>(
    key: K,
    value: SystemConfiguration[K],
  ) => {
    setConfiguration((current) => current ? { ...current, [key]: value } : current)
  }

  const commitConfiguration = (response: SystemConfigurationResponse) => {
    setConfiguration(response.configuration)
    onConfigurationChange(response.configuration)
  }

  const saveBusiness = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!configuration) return
    setBusy(true)
    try {
      const form = new FormData()
      for (const field of businessFields) {
        form.append(field.key, String(configuration[field.key] ?? ''))
      }
      if (logoFile) form.append('image_file', logoFile)
      if (removeLogo) form.append('remove_logo', 'true')
      const response = await api.saveSystemSettings(token, form)
      commitConfiguration(response)
      setLogoFile(null)
      setRemoveLogo(false)
      notify('Business information saved.')
    } catch (cause: unknown) {
      notify(`Business information could not be saved. ${getErrorMessage(cause, 'Try again.')}`)
    } finally {
      setBusy(false)
    }
  }

  const saveGeneral = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!configuration) return
    setBusy(true)
    try {
      const response = await api.saveSystemSettings(token, {
        default_currency: configuration.default_currency,
        date_format: configuration.date_format,
        time_format: configuration.time_format,
        time_zone: configuration.time_zone,
        financial_year_start_month: configuration.financial_year_start_month,
        number_locale: configuration.number_locale,
      })
      commitConfiguration(response)
      notify('General preferences saved.')
    } catch (cause: unknown) {
      notify(`General preferences could not be saved. ${getErrorMessage(cause, 'Try again.')}`)
    } finally {
      setBusy(false)
    }
  }

  const saveAccounting = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!accounting) return
    setBusy(true)
    try {
      const saved = await api.savePurchasingSettings(token, accounting)
      setAccounting(saved)
      notify('Accounting settings saved.')
    } catch (cause: unknown) {
      notify(`Accounting settings could not be saved. ${getErrorMessage(cause, 'Try again.')}`)
    } finally {
      setBusy(false)
    }
  }

  const saveCommunicationSettings = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!communicationSettings) return
    setBusy(true)
    try {
      const saved = await api.saveStaffCommunicationSettings(token, {
        messaging_enabled: communicationSettings.messaging_enabled,
      })
      setCommunicationSettings(saved)
      notify('Messaging settings saved.')
    } catch (cause: unknown) {
      notify(`Messaging settings could not be saved. ${getErrorMessage(cause, 'Try again.')}`)
    } finally {
      setBusy(false)
    }
  }

  const createUser = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setBusy(true)
    try {
      const result = await api.createStaffUser(token, newUser)
      setUsers((current) => [...current, result.staff].sort((a, b) => a.username.localeCompare(b.username)))
      setRoleDrafts((current) => ({ ...current, [result.staff.id]: result.staff.roles }))
      setTemporaryPassword(result.temporary_password)
      setNewUser({ username: '', email: '', first_name: '', last_name: '', roles: [] })
      notify('Staff account created. Copy the temporary password before closing this page.')
    } catch (cause: unknown) {
      notify(`Staff account could not be created. ${getErrorMessage(cause, 'Try again.')}`)
    } finally {
      setBusy(false)
    }
  }

  const updateUser = async (
    user: StaffUser,
    updates: { is_active?: boolean; roles?: string[] },
  ) => {
    setBusy(true)
    try {
      const updated = await api.updateStaffUser(token, user.id, updates)
      setUsers((current) => current.map((entry) => entry.id === updated.id ? updated : entry))
      setRoleDrafts((current) => ({ ...current, [updated.id]: updated.roles }))
      notify('Staff account updated.')
    } catch (cause: unknown) {
      notify(`Staff account could not be updated. ${getErrorMessage(cause, 'Try again.')}`)
      setRoleDrafts((current) => ({ ...current, [user.id]: user.roles }))
    } finally {
      setBusy(false)
    }
  }

  const createRole = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setBusy(true)
    try {
      const created = await api.createStaffRole(token, { name: newRoleName })
      setRoles((current) => [...current, created].sort((a, b) => a.name.localeCompare(b.name)))
      setRolePageDrafts((current) => ({ ...current, [created.id]: [] }))
      setNewRoleName('')
      setCreatedRolePages([])
      setRoleDialogError('')
      setNewRoleAccessSetup(true)
      setCreatedRoleDialog(created)
      notify(`Role ${created.name} created. Choose its page access.`)
    } catch (cause: unknown) {
      notify(`Role could not be created. ${getErrorMessage(cause, 'Try again.')}`)
    } finally {
      setBusy(false)
    }
  }

  const openRolePageAccess = (role: StaffRole) => {
    const savedPages = rolePageDrafts[role.id] ?? role.pages ?? []
    setCreatedRolePages(
      savedPages.filter((pageId) => pageAccessOptions.some((page) => page.id === pageId)),
    )
    setRoleDialogError('')
    setNewRoleAccessSetup(false)
    setCreatedRoleDialog(role)
  }

  const saveRolePageAccess = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!createdRoleDialog) return
    setBusy(true)
    setRoleDialogError('')
    try {
      const supportedPages = new Set(pageAccessOptions.map((page) => page.id))
      const updated = await api.updateStaffRolePageAccess(
        token,
        createdRoleDialog.id,
        createdRolePages.filter((pageId) => supportedPages.has(pageId)),
      )
      setRoles((current) => current.map((entry) => entry.id === updated.id ? updated : entry))
      setRolePageDrafts((current) => ({ ...current, [updated.id]: updated.pages ?? [] }))
      setCreatedRoleDialog(null)
      setNewRoleAccessSetup(false)
      notify(`Page access saved for ${updated.name}.`)
    } catch (cause: unknown) {
      setRoleDialogError(getErrorMessage(cause, 'Page access could not be saved.'))
    } finally {
      setBusy(false)
    }
  }

  const closeCreatedRoleDialog = () => {
    setCreatedRoleDialog(null)
    setNewRoleAccessSetup(false)
    setRoleDialogError('')
  }

  const resetPassword = async (user: StaffUser) => {
    setBusy(true)
    try {
      const result: TemporaryPasswordResponse = await api.resetStaffUserPassword(token, user.id)
      setUsers((current) => current.map((entry) => entry.id === result.staff.id ? result.staff : entry))
      setTemporaryPassword(result.temporary_password)
      notify('A temporary password was generated. Copy it before closing this page.')
    } catch (cause: unknown) {
      notify(`Password could not be reset. ${getErrorMessage(cause, 'Try again.')}`)
    } finally {
      setBusy(false)
    }
  }

  const deleteStaffUser = async () => {
    if (!deleteConfirmation) return
    const user = deleteConfirmation
    setBusy(true)
    setDeleteError('')
    try {
      await api.deleteStaffUser(token, user.id)
      setUsers((current) => current.filter((entry) => entry.id !== user.id))
      setRoleDrafts((current) => {
        const next = { ...current }
        delete next[user.id]
        return next
      })
      setDeleteConfirmation(null)
      notify(`Staff account ${user.username} deleted.`)
    } catch (cause: unknown) {
      setDeleteError(getErrorMessage(cause, 'The staff account could not be deleted.'))
    } finally {
      setBusy(false)
    }
  }

  const copyTemporaryPassword = async () => {
    try {
      await navigator.clipboard.writeText(temporaryPassword)
      notify('Temporary password copied.')
    } catch (cause: unknown) {
      notify(`Password could not be copied. ${getErrorMessage(cause, 'Copy it manually.')}`)
    }
  }

  const onLogoSelected = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null
    setLogoFile(file)
    setRemoveLogo(false)
  }

  if (loading) return <LoadingState label="Loading system settings…" />
  if (error || !configuration || !capabilities) {
    return <ErrorState message={error || 'System settings are unavailable.'} />
  }

  const currentTab = availableSettingsTabs.find((tab) => tab.id === activeTab) ?? availableSettingsTabs[0]
  const TabIcon = currentTab.icon
  const androidUpdateAvailable = Boolean(
    androidApp && androidRelease && hasAndroidUpdate(androidApp, androidRelease),
  )
  const androidUpdateMandatory = Boolean(
    androidApp && androidRelease && isAndroidUpdateMandatory(androidApp, androidRelease),
  )

  return (
    <section className="settings-page">
      <PageHeading
        eyebrow="SYSTEM ADMINISTRATION"
        title="Settings"
        description="Manage business identity, shared preferences, access and accounting mappings."
      />

      <nav className="settings-tabs" aria-label="Settings categories">
        {availableSettingsTabs.map(({ id, label, icon: Icon }) => {
          const restricted =
            (id === 'business' && !capabilities.can_manage_business)
            || (id === 'users' && !capabilities.can_manage_users)
            || (id === 'accounting' && !capabilities.can_manage_accounting)
            || (id === 'communications' && !capabilities.can_manage_business)
          return (
            <button
              className={activeTab === id ? 'settings-tab active' : 'settings-tab'}
              type="button"
              key={id}
              onClick={() => setActiveTab(id)}
              aria-current={activeTab === id ? 'page' : undefined}
            >
              <Icon size={17} />
              <span>{label}</span>
              {restricted && <span className="settings-tab-lock">Restricted</span>}
            </button>
          )
        })}
      </nav>

      <div className="settings-workspace">
        <div className="settings-section-heading">
          <span className="settings-section-icon"><TabIcon size={20} /></span>
          <div>
            <p className="settings-eyebrow">CONFIGURATION</p>
            <h2>{currentTab.label}</h2>
          </div>
          {configuration.updated_at && (
            <span className="settings-updated">
              <Clock3 size={14} /> Updated {formatDateTime(configuration.updated_at)}
            </span>
          )}
        </div>

        {activeTab === 'business' && (
          <>
            {!capabilities.can_manage_business && (
              <PermissionMessage message="Only a superuser can change business identity and logo. These details are shown read-only." />
            )}
            <form className="settings-form" onSubmit={saveBusiness}>
              <fieldset
                className="settings-fieldset"
                disabled={!capabilities.can_manage_business}
              >
              <div className="settings-logo-row">
                <div className="settings-logo-preview">
                  {logoPreviewUrl
                    ? <img src={logoPreviewUrl} alt="Selected business logo preview" />
                    : configuration.business_logo_url
                      ? <img src={configuration.business_logo_url} alt="Business logo" />
                      : <Building2 size={26} />}
                </div>
                <div className="settings-logo-copy">
                  <strong>Business logo</strong>
                  <span>PNG, JPEG or WebP. Maximum 10 MB.</span>
                  <div className="settings-inline-actions">
                    <label className="settings-button secondary">
                      Choose image
                      <input type="file" accept="image/png,image/jpeg,image/webp" onChange={onLogoSelected} />
                    </label>
                    {(configuration.business_logo_url || logoFile) && (
                      <button
                        type="button"
                        className="settings-text-button"
                        onClick={() => {
                          setLogoFile(null)
                          setRemoveLogo(true)
                        }}
                      >
                        Remove logo
                      </button>
                    )}
                  </div>
                </div>
              </div>
              <div className="settings-form-grid">
                {businessFields.map(({ key, label, type, wide }) => (
                  <label className={wide ? 'settings-field wide' : 'settings-field'} key={key}>
                    <span>{label}</span>
                    {key === 'business_address' || key === 'business_description' ? (
                      <textarea
                        rows={key === 'business_description' ? 3 : 2}
                        value={String(configuration[key] ?? '')}
                        onChange={(event) => updateConfiguration(key, event.target.value)}
                      />
                    ) : (
                      <input
                        type={type ?? 'text'}
                        value={String(configuration[key] ?? '')}
                        onChange={(event) => updateConfiguration(key, event.target.value)}
                      />
                    )}
                  </label>
                ))}
              </div>
              <div className="settings-form-footer">
                <span>Business details appear on supported receipts and invoices.</span>
                <button
                  className="settings-button primary"
                  type="submit"
                  disabled={busy || !capabilities.can_manage_business}
                >
                  {busy ? <LoaderCircle className="spin" size={16} /> : <Save size={16} />}
                  Save business information
                </button>
              </div>
              </fieldset>
            </form>
          </>
        )}

        {activeTab === 'general' && (
          <form className="settings-form" onSubmit={saveGeneral}>
            {!capabilities.can_manage_business && (
              <PermissionMessage message="Only a superuser can update shared system preferences. Current values are shown read-only." />
            )}
            <fieldset
              className="settings-fieldset"
              disabled={!capabilities.can_manage_business}
            >
            <div className="settings-form-grid">
              <div className="settings-field settings-readonly-field">
                <span>Default language</span>
                <strong>English</strong>
                <small>Additional application languages are not available.</small>
              </div>
              <label className="settings-field">
                <span>Default currency</span>
                <select value="UGX" disabled aria-describedby="currency-note">
                  <option value="UGX">UGX — Ugandan shilling</option>
                </select>
                <small id="currency-note">Other currencies require exchange-rate support, which is not enabled.</small>
              </label>
              <label className="settings-field">
                <span>Date format</span>
                <select
                  value={configuration.date_format}
                  onChange={(event) => updateConfiguration('date_format', event.target.value as SystemConfiguration['date_format'])}
                >
                  <option value="DMY">DD/MM/YYYY</option>
                  <option value="MDY">MM/DD/YYYY</option>
                  <option value="YMD">YYYY-MM-DD</option>
                </select>
              </label>
              <label className="settings-field">
                <span>Time format</span>
                <select
                  value={configuration.time_format}
                  onChange={(event) => updateConfiguration('time_format', event.target.value as SystemConfiguration['time_format'])}
                >
                  <option value="24h">24-hour</option>
                  <option value="12h">12-hour</option>
                </select>
              </label>
              <label className="settings-field">
                <span>Time zone</span>
                <select
                  value={configuration.time_zone}
                  onChange={(event) => updateConfiguration('time_zone', event.target.value)}
                >
                  <option value="Africa/Kampala">Africa/Kampala (EAT)</option>
                  <option value="Africa/Nairobi">Africa/Nairobi (EAT)</option>
                  <option value="UTC">UTC</option>
                  <option value="Europe/London">Europe/London</option>
                </select>
              </label>
              <label className="settings-field">
                <span>Financial year starts</span>
                <select
                  value={configuration.financial_year_start_month}
                  onChange={(event) => updateConfiguration('financial_year_start_month', Number(event.target.value))}
                >
                  {monthNames.map((month, index) => (
                    <option value={index + 1} key={month}>{month}</option>
                  ))}
                </select>
              </label>
              <label className="settings-field">
                <span>Number format</span>
                <select
                  value={configuration.number_locale}
                  onChange={(event) => updateConfiguration('number_locale', event.target.value)}
                >
                  <option value="en-UG">English (Uganda)</option>
                  <option value="en-US">English (United States)</option>
                </select>
              </label>
            </div>
            <div className="settings-notice">
              <Settings2 size={17} />
              <span>Currency conversion is not enabled. Existing financial records remain denominated in UGX.</span>
            </div>
            <div className="settings-form-footer">
              <span>
                {capabilities.can_manage_business
                  ? 'Time zone updates are applied to server-side request dates as well as display formatting.'
                  : 'Time zone and date preferences are set centrally by a superuser.'}
              </span>
              <button
                className="settings-button primary"
                type="submit"
                disabled={busy || !capabilities.can_manage_business}
              >
                {busy ? <LoaderCircle className="spin" size={16} /> : <Save size={16} />}
                Save preferences
              </button>
            </div>
            </fieldset>
          </form>
        )}

        {activeTab === 'users' && (
          capabilities.can_manage_users ? (
            <div className="settings-stack">
              {loadWarnings.users && <InlineWarning message={loadWarnings.users} />}
              <form className="settings-card settings-user-create" onSubmit={createUser}>
                <div className="settings-card-heading">
                  <div><h3>Create staff account</h3><p>A one-time password is generated; the new user must change it at first sign-in.</p></div>
                  <KeyRound size={20} />
                </div>
                <div className="settings-form-grid compact">
                  <label className="settings-field"><span>Username</span><input required value={newUser.username} onChange={(event) => setNewUser({ ...newUser, username: event.target.value })} /></label>
                  <label className="settings-field"><span>Email</span><input type="email" value={newUser.email} onChange={(event) => setNewUser({ ...newUser, email: event.target.value })} /></label>
                  <label className="settings-field"><span>First name</span><input value={newUser.first_name} onChange={(event) => setNewUser({ ...newUser, first_name: event.target.value })} /></label>
                  <label className="settings-field"><span>Last name</span><input value={newUser.last_name} onChange={(event) => setNewUser({ ...newUser, last_name: event.target.value })} /></label>
                  <label className="settings-field wide">
                    <span>Roles</span>
                    <RolePicker
                      availableRoles={roleNames}
                      selectedRoles={newUser.roles}
                      ariaLabel="Assign roles to new staff account"
                      onChange={(roles) => setNewUser({ ...newUser, roles })}
                    />
                  </label>
                </div>
                <div className="settings-form-footer">
                  <span>Assigned roles control the pages available to each staff account.</span>
                  <button className="settings-button primary" type="submit" disabled={busy}>
                    <UsersRound size={16} /> Create account
                  </button>
                </div>
              </form>

              {temporaryPassword && (
                <div className="settings-password-reveal" role="status">
                  <div><strong>Temporary password</strong><span>Share this securely. It is only shown here once.</span></div>
                  <code>{temporaryPassword}</code>
                  <button type="button" className="settings-button secondary" onClick={() => void copyTemporaryPassword()}>Copy</button>
                  <button type="button" className="settings-text-button" onClick={() => setTemporaryPassword('')}>Dismiss</button>
                </div>
              )}

              <div className="settings-card">
                <div className="settings-card-heading">
                  <div><h3>Staff accounts</h3><p>Assign existing roles, activate or deactivate accounts, and reset passwords.</p></div>
                  <UsersRound size={20} />
                </div>
                <div className="settings-table-wrap">
                  <table className="settings-table">
                    <thead><tr><th>Account</th><th>Status</th><th>Roles</th><th>Last sign-in</th><th>Actions</th></tr></thead>
                    <tbody>
                      {users.map((user) => (
                        <tr key={user.id}>
                          <td><strong>{user.first_name || user.username} {user.last_name}</strong><small>{user.username} · {user.email || 'No email'}</small></td>
                          <td><span className={user.is_active ? 'settings-status active' : 'settings-status'}>{user.is_active ? 'Active' : 'Inactive'}</span></td>
                          <td>
                            <RolePicker
                              availableRoles={roleNames}
                              selectedRoles={roleDrafts[user.id] ?? user.roles}
                              ariaLabel={`Roles for ${user.username}`}
                              disabled={user.is_superuser}
                              onChange={(nextRoles) => setRoleDrafts((current) => ({
                                ...current,
                                [user.id]: nextRoles,
                              }))}
                            />
                            <button
                              type="button"
                              className="settings-text-button"
                              disabled={busy || user.is_superuser || JSON.stringify(roleDrafts[user.id] ?? user.roles) === JSON.stringify(user.roles)}
                              onClick={() => void updateUser(user, { roles: roleDrafts[user.id] ?? [] })}
                            >Save roles</button>
                          </td>
                          <td>{user.last_login ? formatDateTime(user.last_login) : 'Never'}</td>
                          <td>
                            <div className="settings-table-actions">
                              <button type="button" className="settings-button secondary small" disabled={busy || user.is_superuser} onClick={() => void updateUser(user, { is_active: !user.is_active })}>{user.is_active ? 'Deactivate' : 'Activate'}</button>
                              <button type="button" className="settings-text-button" disabled={busy || user.is_superuser} onClick={() => void resetPassword(user)}>Reset password</button>
                              {!user.is_superuser && (
                                <button
                                  type="button"
                                  className="settings-text-button settings-delete-user"
                                  disabled={busy}
                                  onClick={() => {
                                    setDeleteError('')
                                    setDeleteConfirmation(user)
                                  }}
                                >
                                  <Trash2 size={14} /> Delete
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                      {users.length === 0 && <tr><td colSpan={5} className="settings-empty">No staff accounts found.</td></tr>}
                    </tbody>
                  </table>
                </div>
              </div>
              <div className="settings-card settings-role-create-card">
                <div className="settings-role-create-copy">
                  <span className="settings-role-create-icon"><UsersRound size={20} /></span>
                  <div>
                    <h3>Create a custom role</h3>
                    <p>Add a job role such as Receptionist, then choose which pages it can access. You can assign it to staff accounts above.</p>
                  </div>
                </div>
                <form className="settings-role-create-form" onSubmit={createRole}>
                  <label className="settings-field">
                    <span>Role name</span>
                    <input
                      required
                      maxLength={150}
                      value={newRoleName}
                      onChange={(event) => setNewRoleName(event.target.value)}
                      placeholder="e.g. Receptionist"
                    />
                  </label>
                  <button className="settings-button primary" type="submit" disabled={busy || !newRoleName.trim()}>
                    <Plus size={16} /> Create role
                  </button>
                </form>
              </div>
              <div className="settings-card">
                <div className="settings-card-heading"><div><h3>Role page access</h3><p>Select a role to manage its available workspaces. Changes take effect on the next request.</p></div><Shield size={20} /></div>
                <div className="settings-role-grid">
                  {roles.map((role) => (
                    <button
                      type="button"
                      className="settings-role-card"
                      key={role.id}
                      disabled={busy}
                      onClick={() => openRolePageAccess(role)}
                    >
                      <span className="settings-role-summary-copy">
                        <strong>{role.name}</strong>
                        <span>{role.user_count} account{role.user_count === 1 ? '' : 's'} · {role.pages?.length ?? 0} page{role.pages?.length === 1 ? '' : 's'}</span>
                      </span>
                      <span className="settings-role-expand-label">Click to change settings</span>
                    </button>
                  ))}
                  {roles.length === 0 && <p className="settings-empty">No application roles are configured.</p>}
                </div>
              </div>
              {capabilities.can_manage_business && (
                <AuditHistory
                  entries={auditEntries.filter((entry) => ['users', 'role_page_access'].includes(entry.category))}
                  roles={roles}
                  pageOptions={pageAccessOptions}
                  warning={loadWarnings.audit}
                />
              )}
            </div>
          ) : (
            <PermissionMessage message="Only a superuser can view and manage staff accounts and roles." />
          )
        )}

        {activeTab === 'accounting' && (
          capabilities.can_manage_accounting ? (
            accounting ? (
              <form className="settings-form" onSubmit={saveAccounting}>
                {loadWarnings.accounting && <InlineWarning message={loadWarnings.accounting} />}
                {loadWarnings.accounts && <InlineWarning message={loadWarnings.accounts} />}
                <div className="settings-notice">
                  <Check size={17} />
                  <span>Uses the existing purchasing accounting settings and active-account/type validation. No duplicate configuration is created.</span>
                </div>
                <label className="settings-field settings-threshold">
                  <span>Purchase approval threshold (UGX)</span>
                  <input type="number" min="0" step="1" value={accounting.approval_threshold_ugx} onChange={(event) => setAccounting({ ...accounting, approval_threshold_ugx: event.target.value })} />
                </label>
                <div className="settings-form-grid">
                  {accountingMappings.map(({ key, label, accountType, optional }) => (
                    <label className="settings-field" key={key}>
                      <span>{label}</span>
                      <select
                        required={!optional}
                        value={accounting[key] ?? ''}
                        onChange={(event) => setAccounting({
                          ...accounting,
                          [key]: event.target.value ? Number(event.target.value) : null,
                        })}
                      >
                        {optional && <option value="">Not configured</option>}
                        {accounts.filter((account) => account.account_type === accountType).map((account) => (
                          <option value={account.id} key={account.id}>{account.code} — {account.name}</option>
                        ))}
                      </select>
                    </label>
                  ))}
                </div>
                <div className="settings-form-footer">
                  <span>Account choices are limited to active accounts of the required type.</span>
                  <button className="settings-button primary" type="submit" disabled={busy || accounts.length === 0}>
                    {busy ? <LoaderCircle className="spin" size={16} /> : <Save size={16} />}
                    Save accounting settings
                  </button>
                </div>
              </form>
            ) : (
              <InlineWarning message={loadWarnings.accounting ?? 'Accounting settings are not available to this account.'} />
            )
          ) : (
            <PermissionMessage message="Accounting mappings are available to purchasing managers and purchasing accountants. Only those roles can edit them." />
          )
        )}

        {activeTab === 'communications' && (
          capabilities.can_manage_business ? (
            communicationSettings ? (
              <form className="settings-form" onSubmit={(event) => void saveCommunicationSettings(event)}>
                {loadWarnings.communications && <InlineWarning message={loadWarnings.communications} />}
                <div className="settings-card settings-communications-card">
                  <div className="settings-card-heading">
                    <div><h3>Staff messaging</h3><p>Enable or pause direct staff conversations and realtime delivery.</p></div>
                    <MessageSquare size={20} />
                  </div>
                  <label className="settings-communication-toggle">
                    <input
                      type="checkbox"
                      checked={communicationSettings.messaging_enabled}
                      onChange={(event) => setCommunicationSettings({
                        ...communicationSettings,
                        messaging_enabled: event.target.checked,
                      })}
                    />
                    <span><strong>Enable staff messaging</strong><small>Messages remain stored in the application database.</small></span>
                  </label>
                </div>

                <div className="settings-form-footer">
                  <span>Messages are stored in the application database and delivered in realtime.</span>
                  <button className="settings-button primary" type="submit" disabled={busy}>
                    {busy ? <LoaderCircle className="spin" size={16} /> : <Save size={16} />}
                    Save communication settings
                  </button>
                </div>
              </form>
            ) : (
              <InlineWarning message={loadWarnings.communications ?? 'Communication settings are unavailable.'} />
            )
          ) : (
            <PermissionMessage message="Only a superuser can manage staff messaging." />
          )
        )}

        {activeTab === 'notifications' && (
          <NotificationSettingsPanel token={token} />
        )}

        {activeTab === 'security' && capabilities.can_manage_users && (
          <DeveloperSecurityPanel token={token} />
        )}

        {activeTab === 'about' && androidApp && (
          <section className="settings-stack">
            <article className="settings-card android-about-card">
              <div className="settings-card-heading">
                <div>
                  <h3>Kalitusi Admin for Android</h3>
                  <p>App version and direct-download updates.</p>
                </div>
                <Smartphone size={20} />
              </div>
              <dl className="android-about-details">
                <div>
                  <dt>Installed version</dt>
                  <dd>{androidApp.versionName} (build {androidApp.versionCode})</dd>
                </div>
                <div>
                  <dt>Latest published version</dt>
                  <dd>
                    {androidRelease
                      ? `${androidRelease.versionName} (build ${androidRelease.versionCode})`
                      : androidUpdateLoading ? 'Checking…' : 'Unavailable'}
                  </dd>
                </div>
                <div>
                  <dt>Update status</dt>
                  <dd>
                    {!androidRelease
                      ? 'Not available'
                      : !androidRelease.enabled
                        ? 'Update announcement disabled'
                        : androidUpdateAvailable
                          ? androidUpdateMandatory
                            ? 'Required update available'
                            : 'Update available'
                          : 'Up to date'}
                  </dd>
                </div>
                <div>
                  <dt>Last update check</dt>
                  <dd>{androidLastChecked ? formatDateTime(androidLastChecked) : 'Not checked yet'}</dd>
                </div>
                {androidRelease?.releaseNotes && (
                  <div className="android-about-notes">
                    <dt>Latest release notes</dt>
                    <dd>{androidRelease.releaseNotes}</dd>
                  </div>
                )}
              </dl>
              {androidUpdateError && <InlineWarning message={androidUpdateError} />}
              <div className="settings-inline-actions">
                <button
                  type="button"
                  className="settings-button primary"
                  onClick={openAndroidUpdater}
                >
                  Check for updates
                </button>
                <button
                  type="button"
                  className="settings-button secondary"
                  disabled={androidUpdateLoading}
                  onClick={() => void refreshAndroidRelease()}
                >
                  {androidUpdateLoading ? 'Checking…' : 'Refresh release info'}
                </button>
              </div>
            </article>
          </section>
        )}

        {capabilities.can_manage_business && activeTab !== 'users' && activeTab !== 'communications' && activeTab !== 'notifications' && activeTab !== 'about' && (
          <AuditHistory
            entries={auditEntries.filter((entry) => entry.category === (activeTab === 'accounting' ? 'accounting' : activeTab))}
            roles={roles}
            pageOptions={pageAccessOptions}
            warning={loadWarnings.audit}
          />
        )}
      </div>
      {deleteConfirmation && (
        <Modal
          title={`Delete staff account "${deleteConfirmation.username}"?`}
          subtitle="This permanently removes the login account. Linked employee and payroll records are retained; accounts referenced by protected history cannot be deleted."
          onClose={() => {
            if (!busy) {
              setDeleteConfirmation(null)
              setDeleteError('')
            }
          }}
        >
          <div className="settings-delete-confirmation">
            <p>This action cannot be undone. Deactivate the account instead if you only need to revoke access temporarily.</p>
            {deleteError && <div className="form-error" role="alert">{deleteError}</div>}
            <div className="settings-delete-actions">
              <button
                type="button"
                className="settings-button secondary"
                disabled={busy}
                onClick={() => {
                  setDeleteConfirmation(null)
                  setDeleteError('')
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                className="settings-button danger"
                disabled={busy}
                onClick={() => void deleteStaffUser()}
              >
                <Trash2 size={15} /> {busy ? 'Deleting…' : 'Delete staff account'}
              </button>
            </div>
          </div>
        </Modal>
      )}
      {createdRoleDialog && (
        <Modal
          title={`Manage page access for ${createdRoleDialog.name}`}
          subtitle="Choose the workspaces this role can open. You can change these permissions later."
          className="settings-role-access-modal"
          onClose={() => {
            if (!busy) closeCreatedRoleDialog()
          }}
        >
          <form className="settings-role-access-dialog" onSubmit={saveRolePageAccess}>
            <div className="settings-page-grants settings-role-dialog-pages">
              {pageAccessOptions.map((page) => (
                <label key={page.id}>
                  <input
                    type="checkbox"
                    checked={createdRolePages.includes(page.id)}
                    disabled={busy}
                    onChange={(event) => setCreatedRolePages((current) => (
                      event.target.checked
                        ? [...current, page.id]
                        : current.filter((pageId) => pageId !== page.id)
                    ))}
                  />
                  <span>{page.label}</span>
                </label>
              ))}
            </div>
            {roleDialogError && <div className="form-error" role="alert">{roleDialogError}</div>}
            <div className="settings-delete-actions">
              <button
                type="button"
                className="settings-button secondary"
                disabled={busy}
                onClick={closeCreatedRoleDialog}
              >
                {newRoleAccessSetup ? 'Set up later' : 'Cancel'}
              </button>
              <button type="submit" className="settings-button primary" disabled={busy}>
                {busy ? <LoaderCircle className="spin" size={16} /> : <Save size={16} />}
                Save page access
              </button>
            </div>
          </form>
        </Modal>
      )}
    </section>
  )
}

function PermissionMessage({ message }: { message: string }) {
  return (
    <div className="settings-permission-message">
      <Shield size={21} />
      <div><strong>Restricted settings</strong><span>{message}</span></div>
    </div>
  )
}

function RolePicker({
  availableRoles,
  selectedRoles,
  ariaLabel,
  disabled = false,
  onChange,
}: {
  availableRoles: string[]
  selectedRoles: string[]
  ariaLabel: string
  disabled?: boolean
  onChange: (roles: string[]) => void
}) {
  const [open, setOpen] = useState(false)
  const pickerId = useId()
  const pickerRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const availableOptions = availableRoles.filter((role) => !selectedRoles.includes(role))

  useEffect(() => {
    if (!open) return
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (event.target instanceof Node && !pickerRef.current?.contains(event.target)) {
        setOpen(false)
      }
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false)
        triggerRef.current?.focus()
      }
    }
    document.addEventListener('pointerdown', closeOnOutsideClick)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [open])

  return (
    <div className="settings-role-picker" ref={pickerRef}>
      <button
        ref={triggerRef}
        type="button"
        className="settings-role-picker-trigger"
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-controls={pickerId}
        disabled={disabled}
        onClick={() => setOpen((current) => !current)}
      >
        <span>{selectedRoles.length > 0 ? 'Add another role' : 'Select roles'}</span>
        <ChevronDown size={15} aria-hidden="true" />
      </button>
      {open && (
        <div
          className="settings-role-picker-menu"
          id={pickerId}
          aria-label="Available roles"
        >
          {availableOptions.length > 0
            ? availableOptions.map((role) => (
                <button
                  type="button"
                  className="settings-role-option"
                  key={role}
                  disabled={disabled}
                  onClick={() => {
                    onChange([...selectedRoles, role])
                    setOpen(false)
                    triggerRef.current?.focus()
                  }}
                >
                  {role}
                </button>
              ))
            : <span className="settings-role-picker-empty">All available roles are assigned.</span>}
        </div>
      )}
      {selectedRoles.length > 0 && (
        <div className="settings-role-chips">
          {selectedRoles.map((role) => (
            <span className="settings-role-chip" key={role}>
              {role}
              <button
                type="button"
                aria-label={`Remove ${role}`}
                title={`Remove ${role}`}
                disabled={disabled}
                onClick={() => onChange(selectedRoles.filter((item) => item !== role))}
              >
                <X size={12} />
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  )
}

function InlineWarning({ message }: { message: string }) {
  return <div className="settings-inline-warning" role="status">{message}</div>
}

function AuditHistory({
  entries,
  roles,
  pageOptions,
  warning,
}: {
  entries: SettingsAuditEntry[]
  roles: StaffRole[]
  pageOptions: PageAccessOption[]
  warning?: string
}) {
  const auditFieldLabels: Record<string, string> = {
    business_logo_url: 'Business logo',
    created: 'Created',
    deleted: 'Deleted',
    email: 'Email',
    is_active: 'Account status',
    name: 'Name',
    pages: 'Pages',
    password_reset: 'Password',
    roles: 'Roles',
    username: 'Username',
  }
  const actionLabels: Record<string, string> = {
    account_create: 'Staff account created',
    account_update: 'Staff account updated',
    account_delete: 'Staff account deleted',
    data_management_purge: 'Records cleared',
    password_reset: 'Password reset',
    role_create: 'Role created',
    role_page_access: 'Page access updated',
  }
  const pageLabels = new Map(pageOptions.map((page) => [page.id, page.label]))
  const fieldLabel = (field: string) => auditFieldLabels[field]
    ?? field.replaceAll('_', ' ').replace(/^./, (letter) => letter.toUpperCase())
  const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value)

  const displayValue = (value: unknown, field = ''): string => {
    if (value === null || value === undefined || value === '') return 'Not set'
    if (typeof value === 'boolean') {
      return field === 'is_active'
        ? value ? 'Active' : 'Inactive'
        : value ? 'Yes' : 'No'
    }
    if (Array.isArray(value)) {
      if (value.length === 0) return field === 'pages' ? 'No pages assigned' : 'None'
      return value
        .map((item) => field === 'pages' && typeof item === 'string'
          ? pageLabels.get(item) ?? item.replaceAll('-', ' ')
          : displayValue(item))
        .join(', ')
    }
    if (isRecord(value)) {
      return Object.entries(value)
        .map(([key, item]) => `${fieldLabel(key)}: ${displayValue(item, key)}`)
        .join(' · ')
    }
    return String(value)
  }

  const displayChange = (field: string, change: { old: unknown; new: unknown }) => {
    const label = fieldLabel(field)
    if (field === 'password_reset') return 'A temporary password was generated'
    if (field === 'created' && isRecord(change.new)) {
      const details = change.new
      if (typeof details.name === 'string') return `Added the ${details.name} role`
      if (typeof details.username === 'string') {
        return `Created ${details.username}${details.roles ? ` · Roles: ${displayValue(details.roles, 'roles')}` : ''}`
      }
    }
    if (field === 'deleted' && isRecord(change.old)) {
      const details = change.old
      if (typeof details.username === 'string') return `Deleted staff account ${details.username}`
    }
    return `${label}: ${displayValue(change.old, field)} → ${displayValue(change.new, field)}`
  }

  return (
    <div className="settings-card settings-audit">
      <div className="settings-card-heading">
        <div><h3>Change history</h3><p>Recent settings and access updates, explained in plain language.</p></div>
        <Clock3 size={20} />
      </div>
      {warning && <InlineWarning message={warning} />}
      <div className="settings-audit-list">
        {entries.slice(0, 20).map((entry) => {
          const targetRole = entry.target_type === 'auth.Group'
            ? roles.find((role) => String(role.id) === entry.target_id)
            : undefined
          return (
            <article className="settings-audit-entry" key={entry.id}>
              <span className="settings-audit-dot" />
              <div>
                <strong>{entry.actor} <span>{actionLabels[entry.source] ?? fieldLabel(entry.source)}</span></strong>
                <p>
                  {targetRole && <span className="settings-audit-target">{targetRole.name}:&nbsp;</span>}
                  {Object.entries(entry.changes).map(([field, change]) => (
                    displayChange(field, change)
                  )).join(' · ') || 'No field-level changes recorded'}
                </p>
              </div>
              <time>{formatDateTime(entry.created_at)}</time>
            </article>
          )
        })}
        {entries.length === 0 && !warning && <p className="settings-empty">No recent changes recorded.</p>}
      </div>
    </div>
  )
}

export { SettingsPage }
