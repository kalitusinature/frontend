import { useEffect, useMemo, useState, type FormEvent } from 'react'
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

const blankCategory = (parent: number | null = null): CategoryInput => ({
  name: '',
  slug: '',
  description: '',
  parent,
  sort_order: 0,
  is_visible: true,
})

const slugify = (value: string) =>
  value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')

export function CategoriesPage({
  token,
  notify,
  onViewItems,
}: {
  token: string
  notify: (message: string) => void
  onViewItems?: (categoryId: number) => void
}) {
  const [refreshKey, setRefreshKey] = useState(0)
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<Category | null>(null)
  const [draft, setDraft] = useState<CategoryInput>(blankCategory())
  const [slugManuallyEdited, setSlugManuallyEdited] = useState(false)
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
  const topLevelCategories = useMemo(
    () => categories.filter((category) => category.parent === null),
    [categories],
  )

  useEffect(() => {
    let active = true
    api.categories(token)
      .then((rows) => {
        if (active) setResult({ key: requestKey, categories: rows })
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

  const openNew = (parent: number | null = null) => {
    setEditing(null)
    setDraft(blankCategory(parent))
    setSlugManuallyEdited(false)
    setFormError('')
    setModalOpen(true)
  }

  const openEdit = (category: Category) => {
    setEditing(category)
    setDraft({
      name: category.name,
      slug: category.slug,
      description: category.description,
      parent: category.parent,
      sort_order: category.sort_order,
      is_visible: category.is_visible,
    })
    setSlugManuallyEdited(false)
    setFormError('')
    setModalOpen(true)
  }

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSaving(true)
    setFormError('')
    try {
      await api.saveCategory(token, {
        ...draft,
        slug: slugify(draft.slug),
      }, editing?.id)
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
    const subcategoryCount = categories.filter((row) => row.parent === category.id).length
    const suffix = subcategoryCount
      ? ` This will also remove its ${subcategoryCount} subcategor${subcategoryCount === 1 ? 'y' : 'ies'}.`
      : ''
    if (!window.confirm(
      `Delete "${category.name}"? Menu items will not be deleted.${suffix} Items using it as their primary category must be moved first.`,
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
            <button type="button" className="button button-primary" onClick={() => openNew()}>
              <Plus size={17} /> Add category
            </button>
          }
        />
      </div>
      {deleteError && <div className="form-error" role="alert">{deleteError}</div>}
      {error && <ErrorState message={error} retry={() => setRefreshKey((value) => value + 1)} />}
      {loading ? (
        <LoadingState label="Loading menu categories…" />
      ) : topLevelCategories.length ? (
        <div className="menu-category-grid">
          {topLevelCategories.map((category) => {
            const subcategories = categories.filter((row) => row.parent === category.id)
            return (
              <article
                className={`panel menu-category-card ${!category.is_visible ? 'is-muted' : ''}`}
                key={category.id}
              >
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
                  <div className="menu-category-title-row">
                    <h2>{category.name}</h2>
                    <span className="menu-category-count">
                      {category.total_item_count ?? category.item_count ?? 0} items
                    </span>
                  </div>
                  <p className={category.description ? '' : 'is-empty'}>
                    {category.description || 'No description added.'}
                  </p>
                </div>
                <section className="menu-category-subcategories" aria-label={`${category.name} subcategories`}>
                  <div className="menu-category-subcategories-heading">
                    <span>Subcategories</span>
                    <button type="button" onClick={() => openNew(category.id)}>
                      <Plus size={13} /> Add subcategory
                    </button>
                  </div>
                  {subcategories.length ? (
                    <div className="menu-subcategory-list">
                      {subcategories.map((subcategory) => (
                        <div
                          className={`menu-subcategory-chip${subcategory.is_visible ? '' : ' is-hidden'}`}
                          key={subcategory.id}
                        >
                          <button
                            type="button"
                            className="menu-subcategory-view"
                            onClick={() => onViewItems?.(subcategory.id)}
                            title={`View menu items in ${subcategory.name}`}
                          >
                            {subcategory.name}
                          </button>
                          <span className="menu-subcategory-count">
                            {subcategory.item_count ?? 0}
                          </span>
                          {!subcategory.is_visible && <span className="menu-subcategory-hidden">Hidden</span>}
                          <button
                            type="button"
                            className="menu-subcategory-action"
                            aria-label={`Edit ${subcategory.name}`}
                            onClick={() => openEdit(subcategory)}
                          >
                            <Pencil size={12} />
                          </button>
                          <button
                            type="button"
                            className="menu-subcategory-action is-danger"
                            aria-label={`Delete ${subcategory.name}`}
                            disabled={deletingId === subcategory.id}
                            onClick={() => void deleteCategory(subcategory)}
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="menu-category-subcategories-empty">No subcategories yet.</p>
                  )}
                </section>
                <div className="menu-category-card-bottom">
                  <code>{category.path || `/${category.slug}`}</code>
                  <span className={`menu-category-visibility ${category.is_visible ? 'is-visible' : 'is-hidden'}`}>
                    <span /> {category.is_visible ? 'Visible' : 'Hidden'}
                  </span>
                </div>
              </article>
            )
          })}
        </div>
      ) : (
        <div className="panel">
          <EmptyState title="Start with a category" description="Create sections such as breakfast, mains, or drinks." />
        </div>
      )}

      {modalOpen && (
        <Modal
          title={editing ? 'Edit category' : draft.parent ? 'Create a subcategory' : 'Create a category'}
          subtitle="Categories organise the menu into clear sections."
          onClose={() => {
            if (!saving) setModalOpen(false)
          }}
        >
          <form className="editor-form" onSubmit={save}>
            <FormField label="Category name">
              <input
                autoFocus
                required
                maxLength={80}
                value={draft.name}
                onChange={(event) => {
                  const name = event.target.value
                  setDraft((current) => ({
                    ...current,
                    name,
                    slug: slugManuallyEdited ? current.slug : slugify(name),
                  }))
                }}
                placeholder="e.g. Breakfast"
              />
            </FormField>
            <FormField label="Category type / parent category">
              <select
                value={draft.parent ?? ''}
                onChange={(event) => setDraft({
                  ...draft,
                  parent: event.target.value ? Number(event.target.value) : null,
                })}
              >
                <option value="">Main category (no parent)</option>
                {topLevelCategories
                  .filter((category) => category.id !== editing?.id)
                  .map((category) => (
                    <option key={category.id} value={category.id}>{category.name}</option>
                  ))}
              </select>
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
            <FormField label="URL slug">
              <input
                required
                maxLength={90}
                value={draft.slug}
                onChange={(event) => {
                  setSlugManuallyEdited(true)
                  setDraft({ ...draft, slug: event.target.value })
                }}
                placeholder="e.g. lunch-meal"
              />
              <small className="menu-category-path-preview">
                {topLevelCategories.find((category) => category.id === draft.parent)?.slug
                  ? `/${topLevelCategories.find((category) => category.id === draft.parent)?.slug}`
                  : ''}
                /{slugify(draft.slug || draft.name)}
              </small>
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
                  checked={draft.is_visible}
                  onChange={(event) => setDraft({ ...draft, is_visible: event.target.checked })}
                />
                <span><strong>Visible on menu</strong><small>Hidden categories stay in admin only</small></span>
              </label>
            </div>
            {formError && <div className="form-error" role="alert">{formError}</div>}
            <FormActions
              onCancel={() => setModalOpen(false)}
              saving={saving}
              submitLabel={editing ? 'Save changes' : 'Create category'}
            />
          </form>
        </Modal>
      )}
    </>
  )
}
