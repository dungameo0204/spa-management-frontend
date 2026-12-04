import { dateOnly } from '../utils/format'

const managers = ['MANAGER']
const everyone = ['MANAGER', 'STAFF']
export const permissions = {
  'branches.manage': managers, 'roles.manage': managers, 'products.view': everyone,
  'products.manage': everyone, 'reports.view': managers, 'users.manage': managers,
  'treatments.create': managers, 'staffs.manage': everyone, 'customers.manage': everyone,
  'appointments.manage': everyone, 'invoices.manage': everyone, 'inventory.manage': everyone,
  'imports.manage': managers, 'expenses.manage': managers, 'wallet.manage': everyone, 'debts.manage': everyone,
  'treatments.execute': everyone, 'bookings.view': everyone, 'bookings.manage': everyone, 'commissions.view': managers, 'consultants.view': managers,
}
export function canAccess(user, permission) { return Boolean(user && permissions[permission]?.includes(user.system_role)) }
export function canFollowUpTreatmentHistory(user, history) {
  return Boolean(history?.id && !history.deleted_at && (user?.system_role === 'MANAGER' ||
    (user?.system_role === 'STAFF' && user.branch_id != null && history.branch_id != null && Number(user.branch_id) === Number(history.branch_id))))
}
export function resolveBranch(user, selected) {
  if (selected === undefined || selected === null) {
    return { branchId: user?.system_role === 'STAFF' && user.branch_id != null ? Number(user.branch_id) : null, locked: false }
  }
  return { branchId: selected ? Number(selected) : null, locked: false }
}
// Only a hint; the backend uses its own clock and creation date to authorize writes.
export function canEditSameDay(record, now = new Date()) {
  const date = record?.created_at
  const day = dateOnly(date)
  return Boolean(day && day === dateOnly(now))
}
export function canUndoTreatmentExecution(user, history) {
  if (!history) return false
  if (user?.system_role === 'MANAGER') return true
  return Boolean(user?.system_role === 'STAFF' && user.branch_id != null && history.branch_id != null && Number(user.branch_id) === Number(history.branch_id))
}