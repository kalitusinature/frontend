import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { CalendarDays, Check, Clock3, Eye, EyeOff, ListTodo, MessageSquareText, ShieldCheck } from 'lucide-react'
import { api } from '../api'
import type { StaffTask, StaffTasksWorkspace } from '../purchasingTypes'
import { EmptyState, ErrorState, LoadingState, PageHeading } from '../components/ui'
import { formatUGX, todayDateInput } from '../utils'
import './StaffTasksPage.css'

const taskDate = (value: string) => {
  const date = new Date(`${value}T12:00:00`)
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
}

const taskStatusLabel: Record<StaffTask['status'], string> = {
  assigned: 'Assigned',
  submitted: 'Awaiting review',
  rejected: 'Needs more work',
  confirmed: 'Confirmed',
}

export function StaffTasksPage({
  token,
  notify,
  initialTaskId,
}: {
  token: string
  notify: (message: string) => void
  initialTaskId: number | null
}) {
  const [workspace, setWorkspace] = useState<StaffTasksWorkspace | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [refreshKey, setRefreshKey] = useState(0)
  const [filter, setFilter] = useState<'all' | 'open' | 'review'>('all')
  const [completionComments, setCompletionComments] = useState<Record<number, string>>({})
  const [reviewComments, setReviewComments] = useState<Record<number, string>>({})
  const [form, setForm] = useState({
    title: '',
    description: '',
    employee_id: '',
    due_date: todayDateInput('Africa/Kampala'),
    allotted_hours: '1',
    visible_to_employees: true,
  })

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    api.staffTasks(token)
      .then((result) => {
        if (active) setWorkspace(result)
      })
      .catch((requestError: unknown) => {
        if (active) setError(
          requestError instanceof Error ? requestError.message : 'Could not load staff tasks.',
        )
      })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [token, refreshKey])

  useEffect(() => {
    if (!initialTaskId || loading || !workspace?.tasks.some((task) => task.id === initialTaskId)) return
    document.getElementById(`staff-task-${initialTaskId}`)?.scrollIntoView({
      behavior: 'smooth',
      block: 'center',
    })
  }, [initialTaskId, loading, workspace])

  const refresh = () => setRefreshKey((value) => value + 1)

  const createTask = async (event: FormEvent) => {
    event.preventDefault()
    setSubmitting(true)
    setError('')
    try {
      const task = await api.createStaffTask(token, {
        ...form,
        employee_id: Number(form.employee_id),
      })
      notify(`Task assigned to ${task.employee_name}.`)
      setForm((current) => ({
        ...current,
        title: '',
        description: '',
        allotted_hours: '1',
      }))
      refresh()
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not assign this task.')
    } finally {
      setSubmitting(false)
    }
  }

  const actOnTask = async (
    task: StaffTask,
    action: 'complete' | 'confirm' | 'reject' | 'approve-deduction',
  ) => {
    const comment = action === 'complete'
      ? completionComments[task.id] ?? ''
      : reviewComments[task.id] ?? ''
    setSubmitting(true)
    setError('')
    try {
      await api.staffTaskAction(token, task.id, action, comment)
      const messages = {
        complete: 'Task submitted for manager review.',
        confirm: 'Task completion confirmed.',
        reject: 'Task returned to the employee with feedback.',
        'approve-deduction': 'Task deduction approved for payroll review.',
      }
      notify(messages[action])
      setCompletionComments((current) => ({ ...current, [task.id]: '' }))
      setReviewComments((current) => ({ ...current, [task.id]: '' }))
      refresh()
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not update this task.')
    } finally {
      setSubmitting(false)
    }
  }

  const tasks = workspace?.tasks.filter((task) => {
    if (filter === 'open') return task.status !== 'confirmed'
    if (filter === 'review') return task.can_review || task.payroll_review_candidate
    return true
  }) ?? []

  return (
    <div className="staff-tasks-page">
      <PageHeading
        eyebrow="TEAM WORKSPACE"
        title="Staff Tasks"
        description="Assign work, share feedback, and review completed tasks."
      />

      {error && <ErrorState message={error} retry={refresh} />}
      {loading && <LoadingState label="Loading staff tasks…" />}

      {!loading && workspace && (
        <>
          <section className="staff-task-metrics" aria-label="Task summary">
            <TaskMetric label="Open tasks" value={workspace.summary.open} icon={<ListTodo size={17} />} />
            <TaskMetric label="Awaiting review" value={workspace.summary.awaiting_review} icon={<ShieldCheck size={17} />} />
            <TaskMetric label="Payroll review" value={workspace.summary.payroll_review} icon={<Clock3 size={17} />} />
          </section>

          {workspace.can_manage && (
            <section className="staff-task-panel">
              <div className="staff-task-panel-heading">
                <div>
                  <span className="staff-task-eyebrow">ASSIGN WORK</span>
                  <h2>Create a task</h2>
                  <p>Set the expected time and due date. Hidden tasks remain visible to the assignee and management.</p>
                </div>
              </div>
              <form className="staff-task-form" onSubmit={(event) => void createTask(event)}>
                <label>
                  Task title
                  <input
                    required
                    maxLength={160}
                    value={form.title}
                    onChange={(event) => setForm({ ...form, title: event.target.value })}
                    placeholder="e.g. Prepare the garden dining area"
                  />
                </label>
                <label>
                  Assign to
                  <select
                    required
                    value={form.employee_id}
                    onChange={(event) => setForm({ ...form, employee_id: event.target.value })}
                  >
                    <option value="">Select an employee</option>
                    {workspace.employees.map((employee) => (
                      <option key={employee.id} value={employee.id}>{employee.name}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Due date
                  <input
                    required
                    type="date"
                    value={form.due_date}
                    onChange={(event) => setForm({ ...form, due_date: event.target.value })}
                  />
                </label>
                <label>
                  Allotted hours
                  <input
                    required
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={form.allotted_hours}
                    onChange={(event) => setForm({ ...form, allotted_hours: event.target.value })}
                  />
                </label>
                <label className="staff-task-description">
                  Instructions
                  <textarea
                    rows={3}
                    value={form.description}
                    onChange={(event) => setForm({ ...form, description: event.target.value })}
                    placeholder="Describe the expected outcome and any useful details."
                  />
                </label>
                <label className="staff-task-visibility">
                  <input
                    type="checkbox"
                    checked={form.visible_to_employees}
                    onChange={(event) => setForm({ ...form, visible_to_employees: event.target.checked })}
                  />
                  <span><Eye size={15} /> Visible to employees</span>
                </label>
                <button className="button button-primary" type="submit" disabled={submitting || !workspace.employees.length}>
                  {submitting ? 'Saving…' : 'Assign task'}
                </button>
              </form>
            </section>
          )}

          <section className="staff-task-panel">
            <div className="staff-task-list-heading">
              <div>
                <span className="staff-task-eyebrow">{workspace.can_manage ? 'TEAM TASKS' : 'YOUR TASKS'}</span>
                <h2>Task board</h2>
              </div>
              <div className="staff-task-filters" role="group" aria-label="Filter tasks">
                {([
                  ['all', 'All tasks'],
                  ['open', 'Open'],
                  ['review', 'Needs review'],
                ] as const).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={filter === id}
                    onClick={() => setFilter(id)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {tasks.length === 0 ? (
              <EmptyState
                title="No tasks in this view"
                description={workspace.can_manage
                  ? 'Create a task or change the filter to see other work.'
                  : 'New tasks assigned to you will appear here.'}
              />
            ) : (
              <div className="staff-task-list">
                {tasks.map((task) => (
                  <article
                    className={`staff-task-card${initialTaskId === task.id ? ' staff-task-card-highlight' : ''}`}
                    id={`staff-task-${task.id}`}
                    key={task.id}
                  >
                    <div className="staff-task-card-top">
                      <div>
                        <span className={`staff-task-status staff-task-status-${task.status}`}>
                          {taskStatusLabel[task.status]}
                        </span>
                        <h3>{task.title}</h3>
                      </div>
                      <div className="staff-task-card-icons">
                        {task.visible_to_employees
                          ? <Eye size={16} aria-label="Visible to employees" />
                          : <EyeOff size={16} aria-label="Assignee and management only" />}
                      </div>
                    </div>
                    {task.description && <p className="staff-task-description-copy">{task.description}</p>}
                    <div className="staff-task-meta">
                      <span><CalendarDays size={14} /> Due {taskDate(task.due_date)}</span>
                      <span><Clock3 size={14} /> {task.allotted_hours} allotted hours</span>
                      <span>
                        {task.can_complete
                          ? 'Assigned to you'
                          : `Assigned to ${task.employee_name}`}
                      </span>
                    </div>
                    {task.completion_comment && (
                      <div className="staff-task-comment">
                        <strong>Employee note</strong>
                        <p>{task.completion_comment}</p>
                      </div>
                    )}
                    {task.review_comment && (
                      <div className="staff-task-comment staff-task-review-comment">
                        <strong><MessageSquareText size={14} /> Manager feedback</strong>
                        <p>{task.review_comment}</p>
                      </div>
                    )}
                    {task.payroll_review_candidate && (
                      <div className="staff-task-payroll-review">
                        <strong>Payroll review required</strong>
                        <span>
                          {task.deduction_approved
                            ? 'A superadmin approved the allotted hours for payroll.'
                            : 'This task is overdue or was returned for more work.'}
                        </span>
                        {task.deduction_amount_ugx && (
                          <span>Estimated deduction: {formatUGX(Number(task.deduction_amount_ugx))}</span>
                        )}
                      </div>
                    )}
                    {task.deduction_approved
                      && task.status !== 'confirmed'
                      && !task.payroll_applied && (
                      <div className="staff-task-payroll-review">
                        <strong>Superadmin approved for payroll</strong>
                        {task.deduction_amount_ugx && (
                          <span>Estimated deduction: {formatUGX(Number(task.deduction_amount_ugx))}</span>
                        )}
                      </div>
                    )}
                    {task.payroll_applied && (
                      <div className="staff-task-applied"><Check size={14} /> Included in posted payroll</div>
                    )}
                    {task.can_complete && (
                      <div className="staff-task-action-area">
                        <label>
                          Completion note (optional)
                          <textarea
                            rows={2}
                            value={completionComments[task.id] ?? ''}
                            onChange={(event) => setCompletionComments({
                              ...completionComments,
                              [task.id]: event.target.value,
                            })}
                            placeholder="Add a note for your manager."
                          />
                        </label>
                        <button
                          className="button button-primary"
                          type="button"
                          disabled={submitting}
                          onClick={() => void actOnTask(task, 'complete')}
                        >
                          Submit for review
                        </button>
                      </div>
                    )}
                    {task.can_review && (
                      <div className="staff-task-action-area">
                        <label>
                          Feedback (optional)
                          <textarea
                            rows={2}
                            value={reviewComments[task.id] ?? ''}
                            onChange={(event) => setReviewComments({
                              ...reviewComments,
                              [task.id]: event.target.value,
                            })}
                            placeholder="For example: Well done, or explain what needs improvement."
                          />
                        </label>
                        <div className="staff-task-action-buttons">
                          <button
                            className="button button-primary"
                            type="button"
                            disabled={submitting}
                            onClick={() => void actOnTask(task, 'confirm')}
                          >
                            <Check size={15} /> Confirm complete
                          </button>
                          <button
                            className="button button-outline"
                            type="button"
                            disabled={submitting}
                            onClick={() => void actOnTask(task, 'reject')}
                          >
                            Return with feedback
                          </button>
                        </div>
                      </div>
                    )}
                    {task.can_approve_deduction && (
                      <button
                        className="button button-outline staff-task-deduction-button"
                        type="button"
                        disabled={submitting}
                        onClick={() => void actOnTask(task, 'approve-deduction')}
                      >
                        Approve task deduction
                      </button>
                    )}
                  </article>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  )
}

function TaskMetric({
  label,
  value,
  icon,
}: {
  label: string
  value: number
  icon: ReactNode
}) {
  return (
    <article className="staff-task-metric">
      <span>{icon}</span>
      <div><small>{label}</small><strong>{value}</strong></div>
    </article>
  )
}
