import { supabase } from './supabase'

// Registra en audit_log la activación/desactivación de uno o varios usuarios.
// Un fallo aquí no revierte el cambio ya aplicado: solo se informa por consola.
export async function logUserActiveChange(actorId, userIds, isActive) {
  const bulk = userIds.length > 1
  const rows = userIds.map((userId) => ({
    actor_id: actorId,
    action: isActive ? 'user_activated' : 'user_deactivated',
    target_type: 'user',
    target_id: userId,
    payload: { is_active: isActive, bulk, ...(bulk && { bulk_count: userIds.length }) },
  }))
  const { error } = await supabase.from('audit_log').insert(rows)
  if (error) console.error('Error al registrar en audit_log:', error)
}

// Registra en audit_log la asignación, cambio o retirada del bono mensual de un usuario.
// bonoId = null significa que se ha quitado el bono de ese mes.
export async function logBonoChange(actorId, userId, { month, bonoId, previousBonoId = null }) {
  const { error } = await supabase.from('audit_log').insert({
    actor_id: actorId,
    action: bonoId ? 'bono_assigned' : 'bono_removed',
    target_type: 'user',
    target_id: userId,
    payload: { month, bono_id: bonoId, previous_bono_id: previousBonoId },
  })
  if (error) console.error('Error al registrar en audit_log:', error)
}
