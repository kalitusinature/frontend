import { useEffect, useState, type FormEvent } from 'react'
import { Pencil, Plus, Tags, Trash2 } from 'lucide-react'
import { ApiError, api } from '../api'
import type { Category, CategoryInput } from '../types'
import {
  EmptyState,
  ErrorState,
  FormActions,
  FormField,
  LoadingState,
  Modal,
  PageHeading,
} from '../components/ui'

const blankCategory = (): CategoryInput => ({
  name: '',
  description: '',
  sort_order: 0,
  is_active: true,
})

export function CategoriesPage({
  token,
  notify,
}: {
  token: string
  notify: (message: string) => void
}) {
  const [refreshKey, setRefreshKey] = useState(0)
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<Category | null>(null)
  const [draft, setDraft] = useState<CategoryInput>(blankCategory())
  const [saving, setSaving] = useState(false)
  const [deletingId, setDeletingId] = useState<number | null>(null)
  const [formError, setFormError] = useState('')
  const [deleteError, setDeleteError] = useState('')
  const [result, setResult] = useState<{
    key: string
    categories?: Category[]
    error?: string
  } | null>(null)
  const requestKey = `${token}`
  const categories = result?.key === requestKey ? result.categories ?? [] : []
  const loading = result?.key !== requestKey
  const error = result?.key === requestKey ? result.error ?? '' : ''

  useEffect(() => {
    let active = true
    api.categories(token)
      .then((result) => {
        if (active) setResult({ key: requestKey, categories: result })
      })
      .catch((requestError: unknown) => {
        if (active) {
          setResult({
            key: requestKey,
            error: requestError instanceof Error ? requestError.message : 'Could not load categories.',
          })
        }
      })
    return () => {
      active = false
    }
  }, [token, requestKey, refreshKey])

  const openNew = () => {
    setEditing(null)
    setDraft(blankCategory())
    setFormError('')
    setModalOpen(true)
  }

  const openEdit = (category: Category) => {
    setEditing(category)
    setDraft({
      name: category.name,
      description: category.description,
      sort_order: category.sort_order,
      is_active: category.is_active,
    })
    setFormError('')
    setModalOpen(true)
  }

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSaving(true)
    setFormError('')
    try {
      await api.saveCategory(token, draft, editing?.id)
      setModalOpen(false)
      setRefreshKey((value) => value + 1)
      notify(editing ? 'Category updated.' : 'Category created.')
    } catch (requestError) {
      setFormError(
        requestError instanceof ApiError
          ? requestError.message
          : 'Could not save this category.',
      )
    } finally {
      setSaving(false)
    }
  }

  const deleteCategory = async (category: Category) => {
    if (!window.confirm(
      `Permanently delete "${category.name}"? Categories can only be deleted when they contain no menu items.`,
    )) return
    setDeletingId(category.id)
    setDeleteError('')
    try {
      await api.deleteCategory(token, category.id)
      setRefreshKey((value) => value + 1)
      notify(`Category "${category.name}" deleted.`)
    } catch (requestError) {
      setDeleteError(
        requestError instanceof Error ? requestError.message : 'Could not delete this category.',
      )
    } finally {
      setDeletingId(null)
    }
  }

  return (
    <>
      <div className="compact-action-heading">
        <PageHeading
          eyebrow="MENU STRUCTURE"
          title="Categories"
          description="Organise the menu into clear sections for your guests."
          action={
            <button className="button button-primary" onClick={openNew}>
              <Plus size={17} /> Add category
            </button>
          }
        />
      </div>
      {deleteError && <div className="form-error" role="alert">{deleteError}</div>}
      {error && <ErrorState message={error} retry={() => setRefreshKey((value) => value + 1)} />}
      {loading ? (
        <>
          <LoadingState label="Loading menu categories…" />
        </>
      ) : categories.length ? (
        <div className="menu-category-grid">
          {categories.map((category) => (
            <article className={`panel menu-category-card ${!category.is_active ? 'is-muted' : ''}`} key={category.id}>
              <div className="menu-category-card-top">
                <span className="menu-category-icon"><Tags size={18} /></span>
                <span className="menu-category-kind">MENU SECTION</span>
                <div className="menu-category-card-actions">
                  <button className="icon-button" aria-label={`Edit ${category.name}`} onClick={() => openEdit(category)}>
                    <Pencil size={16} />
                  </button>
                  <button
                    className="icon-button button-danger"
                    aria-label={`Delete ${category.name}`}
                    title="Delete category"
                    disabled={deletingId === category.id}
                    onClick={() => void deleteCategory(category)}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
              <div className="menu-category-card-copy">
                <h2>{category.name}</h2>
                <p className={category.description ? '' : 'is-empty'}>
                  {category.description || 'No description added.'}
                </p>
              </div>
              <div className="menu-category-card-bottom">
                <code>/{category.slug}</code>
                <span className={`menu-category-visibility ${category.is_active ? 'is-visible' : 'is-hidden'}`}>
                  <span /> {category.is_active ? 'Visible' : 'Hidden'}
                </span>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="panel">
          <EmptyState title="Start with a category" description="Create sections such as breakfast, mains, or drinks." />
        </div>
      )}

      {modalOpen && (
        <Modal
          title={editing ? 'Edit category' : 'Create a category'}
          subtitle="Categories organise the Odoo storefront menu."
          onClose={() => setModalOpen(false)}
        >
          <form className="editor-form" onSubmit={save}>
            <FormField label="Category name">
              <input
                autoFocus
                required
                maxLength={80}
                value={draft.name}
                onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                placeholder="e.g. Breakfast"
              />
            </FormField>
            <FormField label="Description">
              <textarea
                rows={3}
                maxLength={240}
                value={draft.description}
                onChange={(event) => setDraft({ ...draft, description: event.target.value })}
                placeholder="Optional description"
              />
            </FormField>
            <div className="form-grid">
              <FormField label="Display order">
                <input
                  type="number"
                  min="0"
                  value={draft.sort_order}
                  onChange={(event) => setDraft({ ...draft, sort_order: Number(event.target.value) })}
                />
              </FormField>
              <label className="toggle-row standalone-toggle">
                <input
                  type="checkbox"
                  checked={draft.is_active}
                  onChange={(event) => setDraft({ ...draft, is_active: event.target.checked })}
                />
                <span><strong>Visible on menu</strong><small>Active categories appear publicly</small></span>
              </label>
            </div>
            {formError && <div className="form-error" role="alert">{formError}</div>}
            <FormActions onCancel={() => setModalOpen(false)} saving={saving} submitLabel={editing ? 'Save changes' : 'Create category'} />
          </form>
        </Modal>
      )}
    </>
  )
}
