// Who may watch the cameras: sign-in state plus the member row in Supabase.

export const INVITATION_KEY = 'huna-camera-invitation'
export const RETURN_HASH_KEY = 'huna-auth-return-hash'
export const INVITATION_PARAM = 'convite'

const MESSAGES = {
  not_configured: 'O acesso às câmaras ainda não está configurado.',
  network_error: 'Sem ligação. Verifica a internet e tenta novamente.',
  otp_expired: 'O código expirou ou não está correto. Pede um novo código.',
  invalid_credentials: 'O código não está correto.',
  over_email_send_rate_limit: 'Foram pedidos demasiados códigos. Aguarda um pouco e tenta novamente.',
  over_request_rate_limit: 'Demasiadas tentativas. Aguarda um pouco e tenta novamente.',
  email_address_invalid: 'Este email não é válido.',
  validation_failed: 'Este email não é válido.',
  missing_verifier: 'A entrada com Google não foi concluída. Tenta novamente.',
  bad_code_verifier: 'A entrada com Google não foi concluída. Tenta novamente.',
  flow_state_not_found: 'A entrada com Google expirou. Tenta novamente.',
  flow_state_expired: 'A entrada com Google expirou. Tenta novamente.',
  access_denied: 'A entrada com Google foi cancelada.',
  email_not_verified: 'Confirma o teu email antes de continuar.',
  name_required: 'Indica o primeiro e o último nome.',
  not_signed_in: 'A sessão terminou. Entra novamente.',
  invalid_email: 'Este email não é válido.',
  already_member: 'Esta pessoa já tem acesso às câmaras.',
  too_many_invitations: 'Atingiste o limite de 20 convites por dia.',
  not_allowed: 'Não tens permissão para esta ação.',
  invalid_details: 'Verifica as respostas e tenta novamente.',
  not_pending: 'Este pedido já não está pendente. Atualiza a página.',
  already_requested: 'Já foi enviado um pedido de informações nas últimas 24 horas.',
  request_in_progress: 'Houve uma tentativa de envio há instantes. Aguarda 2 minutos e tenta novamente.',
  send_failed: 'Não foi possível enviar o email. Aguarda 2 minutos e tenta novamente.',
  sent_not_recorded: 'O email foi enviado, mas não ficou registado. Não é preciso pedir outra vez.'
}

export function errorMessage (error) {
  const code = error && (error.code || error.message)
  return MESSAGES[code] || MESSAGES[error && error.message] || 'Ocorreu um erro. Tenta novamente.'
}

export function normalizeEmail (value) {
  return String(value || '').trim().toLowerCase()
}

export function isValidEmail (value) {
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(normalizeEmail(value))
}

// Google gives a full name and, usually, the parts; the person can correct them.
export function namesFromUser (user) {
  const meta = (user && user.user_metadata) || {}
  const given = String(meta.given_name || meta.first_name || '').trim()
  const family = String(meta.family_name || meta.last_name || '').trim()
  if (given || family) return { firstName: given, lastName: family }
  const parts = String(meta.full_name || meta.name || '').trim().split(/\s+/).filter(Boolean)
  return { firstName: parts[0] || '', lastName: parts.slice(1).join(' ') }
}

function userIdFromToken (token) {
  try {
    const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    return JSON.parse(atob(payload)).sub || null
  } catch (error) {
    return null
  }
}

export function sessionUserId (session) {
  return (session && session.user && session.user.id) || (session && userIdFromToken(session.access_token)) || null
}

export async function register (client, { firstName, lastName }, invitation) {
  const result = await client.rpc('register_member', {
    p_first_name: firstName,
    p_last_name: lastName,
    p_invitation: invitation || null
  })
  return { member: result.member, invitationResult: result.invitation }
}

// state: signed-out | profile (needs names) | pending | active | revoked
export async function resolveAccess (client, invitation) {
  const session = await client.getSession()
  if (!session) return { state: 'signed-out' }
  const user = session.user || null
  const id = sessionUserId(session)
  const rows = await client.select('members', 'select=*&id=eq.' + encodeURIComponent(id))
  let member = rows && rows[0]
  if (!member) return { state: 'profile', user }
  let invitationResult = 'none'
  if (member.status === 'pending' && invitation) {
    const result = await register(client, { firstName: member.first_name, lastName: member.last_name }, invitation)
    member = result.member
    invitationResult = result.invitationResult
  }
  const result = { state: member.status, member, user, invitationResult }
  if (member.status === 'pending') {
    try {
      const details = await client.select('member_details', 'select=*&member_id=eq.' + encodeURIComponent(id))
      result.details = (details && details[0]) || null
    } catch (error) {
      // The request itself is fine; only the optional questions are unavailable.
      result.detailsFailed = true
    }
  }
  return result
}

export function invitationLink (origin, token) {
  return origin + '/caparica?' + INVITATION_PARAM + '=' + encodeURIComponent(token)
}

export function invitationState (invitation, now = Date.now()) {
  if (invitation.accepted_at) return 'accepted'
  if (invitation.revoked_at) return 'cancelled'
  if (new Date(invitation.expires_at).getTime() <= now) return 'expired'
  return 'open'
}
