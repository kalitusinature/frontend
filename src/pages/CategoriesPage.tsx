import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react'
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
  createRequest,
  onCreateRequestHandled,
}: {
  token: string
  notify: (message: string) => void
  onViewItems?: (categoryId: number) => void
  createRequest?: { id: number; parentId: number | null } | null
  onCreateRequestHandled?: (id: number) => void
}) {
  const [refreshKey, setRefreshKey] = useState(0)
  const [modalOpen, setModalOpen] = useState(Boolean(createRequest))
  const [editing, setEditing] = useState<Category | null>(null)
  const [draft, setDraft] = useState<CategoryInput>(
    () => blankCategory(createRequest?.parentId ?? null),
  )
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
  const categoryOptions = useMemo(() => {
    const options: Array<{ category: Category; depth: number }> = []
    const appendChildren = (parentId: number | null, depth: number) => {
      categories
        .filter((category) => category.parent === parentId)
        .forEach((category) => {
          options.push({ category, depth })
          appendChildren(category.id, depth + 1)
        })
    }
    appendChildren(null, 0)
    return options
  }, [categories])

  const getDescendantIds = (categoryId: number) => {
    const descendants = new Set<number>()
    const pending = [categoryId]
    while (pending.length) {
      const parentId = pending.pop()
      categories
        .filter((category) => category.parent === parentId)
        .forEach((category) => {
          if (!descendants.has(category.id)) {
            descendants.add(category.id)
            pending.push(category.id)
          }
        })
    }
    descendants.delete(categoryId)
    return descendants
  }

  const categoryNamePath = (category: Category) => {
    const names = [category.name]
    let parentId = category.parent
    while (parentId !== null) {
      const parent = categories.find((row) => row.id === parentId)
      if (!parent) break
      names.unshift(parent.name)
      parentId = parent.parent
    }
    return names.join(' / ')
  }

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
      if (createRequest) onCreateRequestHandled?.(createRequest.id)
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
    const subcategoryCount = getDescendantIds(category.id).size
    const suffix = subcategoryCount
      ? ` This will also remove its ${subcategoryCount} nested categor${subcategoryCount === 1 ? 'y' : 'ies'}.`
      : ''
    if (!window.confirm(
      `Delete "${category.name}"? Products will not be deleted.${suffix} Reassign products with a primary category in this tree first. Secondary category assignments will be removed.`,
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

  const renderCategoryNode = (category: Category, depth = 0): ReactNode => {
    const children = categories.filter((row) => row.parent === category.id)
    return (
      <div className="menu-category-node" key={category.id}>
        <div
          className={`menu-category-node-row${!category.is_visible ? ' is-hidden' : ''}`}
          style={{ paddingLeft: `${Math.min(depth, 6) * 14}px` }}
        >
          <button
            type="button"
            className="menu-category-node-view"
            onClick={() => onViewItems?.(category.id)}
            title={`View products in ${categoryNamePath(category)}`}
          >
            <span>{category.name}</span>
            <small>{category.item_count ?? 0} direct</small>
            <span className="menu-category-node-visibility">
              {category.is_visible ? 'Visible' : 'Hidden'}
            </span>
          </button>
          <div className="menu-category-node-actions">
            <button
              type="button"
              className="icon-button"
              aria-label={`Add category under ${category.name}`}
              title="Add nested category"
              onClick={() => openNew(category.id)}
            >
              <Plus size={14} />
            </button>
            <button
              type="button"
              className="icon-button"
              aria-label={`Edit ${category.name}`}
              onClick={() => openEdit(category)}
            >
              <Pencil size={14} />
            </button>
            <button
              type="button"
              className="icon-button button-danger"
              aria-label={`Delete ${category.name}`}
              disabled={deletingId === category.id}
              onClick={() => void deleteCategory(category)}
            >
              <Trash2 size={14} />
            </button>
          </div>
        </div>
        {children.length > 0 && (
          <div className="menu-category-node-children">
            {children.map((child) => renderCategoryNode(child, depth + 1))}
          </div>
        )}
      </div>
    )
  }

  return (
    <>
      <div className="compact-action-heading">
        <PageHeading
          eyebrow="PRODUCT STRUCTURE"
          title="Product groups & categories"
          description="Organise menu, farm, bar, catering, and custom products in a nested category tree."
          action={
            <button type="button" className="button button-primary" onClick={() => openNew()}>
              <Plus size={17} /> Add product group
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
                  <span className="menu-category-kind">PRODUCT GROUP</span>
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
                <section className="menu-category-subcategories" aria-label={`${category.name} categories`}>
                  <div className="menu-category-subcategories-heading">
                    <span>Categories</span>
                    <button type="button" onClick={() => openNew(category.id)}>
                      <Plus size={13} /> Add category
                    </button>
                  </div>
                  {subcategories.length ? (
                    <div className="menu-category-tree-list">
                      {subcategories.map((subcategory) => renderCategoryNode(subcategory, 0))}
                    </div>
                  ) : (
                    <p className="menu-category-subcategories-empty">No categories yet.</p>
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
          <EmptyState title="Start with a product group" description="Add a group, then nest categories as deeply as your products need." />
        </div>
      )}

      {modalOpen && (
        <Modal
          title={editing ? 'Edit category' : draft.parent ? 'Create a category' : 'Create a product group'}
          subtitle="Nest categories under any group or category."
          onClose={() => {
            if (!saving) {
              setModalOpen(false)
              if (createRequest) onCreateRequestHandled?.(createRequest.id)
            }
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
            <FormField label="Parent group or category">
              <select
                value={draft.parent ?? ''}
                onChange={(event) => setDraft({
                  ...draft,
                  parent: event.target.value ? Number(event.target.value) : null,
                })}
              >
                <option value="">Top-level product group</option>
                {categoryOptions
                  .filter(({ category }) => {
                    if (!editing) return true
                    return category.id !== editing.id
                      && !getDescendantIds(editing.id).has(category.id)
                  })
                  .map(({ category, depth }) => (
                    <option key={category.id} value={category.id}>
                      {`${'— '.repeat(depth)}${category.name}`}
                    </option>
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
                {draft.parent
                  ? `${categories.find((category) => category.id === draft.parent)?.path ?? ''}/`
                  : '/'}
                {slugify(draft.slug || draft.name)}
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
              onCancel={() => {
                setModalOpen(false)
                if (createRequest) onCreateRequestHandled?.(createRequest.id)
              }}
              saving={saving}
              submitLabel={editing ? 'Save changes' : 'Create category'}
            />
          </form>
        </Modal>
      )}
    </>
  )
}
