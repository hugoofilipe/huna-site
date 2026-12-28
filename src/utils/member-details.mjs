// Details a pending person may give about themselves (table member_details).
// The limits match supabase/migrations/20261227000000_member_details.sql.

const REQUEST_INTERVAL_MS = 24 * 60 * 60 * 1000

export const SOURCES = [
  { value: 'friend_family', label: 'Amigo ou familiar' },
  { value: 'instagram', label: 'Instagram' },
  { value: 'google', label: 'Pesquisa no Google' },
  { value: 'beach', label: 'Na praia na Caparica' },
  { value: 'surf_school_shop', label: 'Escola ou loja de surf' },
  { value: 'other', label: 'Outro' }
]

export const RELATIONS = [
  { value: 'lives_nearby', label: 'Moro na zona' },
  { value: 'regular', label: 'Venho regularmente' },
  { value: 'occasional', label: 'Venho de vez em quando' },
  { value: 'works_there', label: 'Trabalho na Caparica' },
  { value: 'not_yet', label: 'Ainda não conheço' }
]

export const PURPOSES = [
  { value: 'surf', label: 'Surf' },
  { value: 'bodyboard', label: 'Bodyboard' },
  { value: 'kite_windsurf', label: 'Kitesurf ou windsurf' },
  { value: 'fishing', label: 'Pesca' },
  { value: 'beach_walk', label: 'Praia e passeio' },
  { value: 'work', label: 'Trabalho' },
  { value: 'other', label: 'Outro' }
]

export function normalizeInstagram (value) {
  return String(value || '').trim().toLowerCase()
    .replace(/^(https?:\/\/)?((www|m)\.)?instagram\.com\//, '')
    .replace(/[/?#].*$/, '')
    .replace(/^@/, '')
}

export function normalizePhone (value) {
  const phone = String(value || '').replace(/\s/g, '').replace(/^00/, '+')
  return /^\d{9}$/.test(phone) ? '+351' + phone : phone
}

export function detailsForm (details) {
  const saved = details || {}
  return {
    instagram: saved.instagram ? '@' + saved.instagram : '',
    phone: saved.phone || '',
    source: saved.source || null,
    sourceOther: saved.source_other || '',
    referredBy: saved.referred_by || '',
    relation: saved.caparica_relation || null,
    purposes: (saved.purposes || []).slice(),
    purposeOther: saved.purpose_other || '',
    notes: saved.notes || ''
  }
}

// Messages by field; an empty object means the form can be sent.
export function detailsErrors (form) {
  const errors = {}
  const instagram = normalizeInstagram(form.instagram)
  const phone = normalizePhone(form.phone)
  if (instagram && !/^[a-z0-9._]{1,30}$/.test(instagram)) errors.instagram = 'Indica só o nome de utilizador, por exemplo @huna.'
  if (phone && !/^\+?\d{7,15}$/.test(phone)) errors.phone = 'Este número não é válido.'
  if (!form.source) errors.source = 'Escolhe uma opção.'
  if (form.source === 'other' && !form.sourceOther.trim()) errors.sourceOther = 'Escreve a tua resposta.'
  if (!form.relation) errors.relation = 'Escolhe uma opção.'
  if (!form.purposes.length) errors.purposes = 'Escolhe pelo menos uma opção.'
  if (form.purposes.includes('other') && !form.purposeOther.trim()) errors.purposeOther = 'Escreve a tua resposta.'
  return errors
}

export function detailsArgs (form) {
  return {
    p_source: form.source,
    p_caparica_relation: form.relation,
    p_purposes: form.purposes,
    p_source_other: form.source === 'other' ? form.sourceOther.trim() : null,
    p_purpose_other: form.purposes.includes('other') ? form.purposeOther.trim() : null,
    p_referred_by: form.referredBy.trim() || null,
    p_instagram: normalizeInstagram(form.instagram) || null,
    p_phone: normalizePhone(form.phone) || null,
    p_notes: form.notes.trim() || null
  }
}

export function hasAnswers (details) {
  return !!(details && details.answered_at)
}

// An admin asked and the person has not answered since.
export function awaitingAnswer (details) {
  if (!details || !details.requested_at) return false
  return !details.answers_updated_at || new Date(details.answers_updated_at) < new Date(details.requested_at)
}

export function canRequestInfo (details, now = Date.now()) {
  return !details || !details.requested_at || now - new Date(details.requested_at).getTime() >= REQUEST_INTERVAL_MS
}

function choiceLabel (options, value, other) {
  if (value === 'other' && other) return 'Outro: ' + other
  const option = options.find(item => item.value === value)
  return option ? option.label : value
}

// The given answers, in form order, for the members page.
export function answerList (details) {
  if (!hasAnswers(details)) return []
  const purposes = PURPOSES.filter(option => details.purposes.includes(option.value))
  return [
    { label: 'Instagram', value: details.instagram && '@' + details.instagram },
    { label: 'Telemóvel', value: details.phone },
    { label: 'Como conheceu a Huna', value: choiceLabel(SOURCES, details.source, details.source_other) },
    { label: 'Quem falou de nós', value: details.referred_by },
    { label: 'Relação com a Caparica', value: choiceLabel(RELATIONS, details.caparica_relation) },
    { label: 'Para que quer ver as câmaras', value: purposes.map(option => choiceLabel(PURPOSES, option.value, details.purpose_other)).join(', ') },
    { label: 'Outras informações', value: details.notes }
  ].filter(answer => answer.value)
}
