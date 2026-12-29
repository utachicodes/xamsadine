import { ConvexError } from 'convex/values';
import { useCallback } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import type { TeachingErrorCode, TeachingErrorData } from '../../../convex/teaching/errors';
import type { Operator, ReportReason, Subject, TeachingLanguage } from '../../../convex/teaching/model';

// French and English only: Arabic and Wolof readers get the English fallback
// until a human translator has written these strings.
export type Text = { en: string; fr: string };

export const SUBJECT_LABELS: Record<Subject, Text> = {
  quran: { en: 'Quran', fr: 'Coran' },
  tajwid: { en: 'Tajwid', fr: 'Tajwid' },
  arabic: { en: 'Arabic language', fr: 'Langue arabe' },
  fiqh: { en: 'Fiqh', fr: 'Fiqh' },
  hadith: { en: 'Hadith', fr: 'Hadith' },
  tawhid: { en: 'Tawhid', fr: 'Tawhid' },
  sira: { en: 'Sira', fr: 'Sira' },
  other: { en: 'Other', fr: 'Autre' },
};

export const LANGUAGE_LABELS: Record<TeachingLanguage, Text> = {
  wolof: { en: 'Wolof', fr: 'Wolof' },
  french: { en: 'French', fr: 'Français' },
  arabic: { en: 'Arabic', fr: 'Arabe' },
  pulaar: { en: 'Pulaar', fr: 'Pulaar' },
  serer: { en: 'Serer', fr: 'Sérère' },
  mandinka: { en: 'Mandinka', fr: 'Mandingue' },
  english: { en: 'English', fr: 'Anglais' },
};

export const OPERATOR_LABELS: Record<Operator, Text> = {
  wave: { en: 'Wave', fr: 'Wave' },
  orange_money: { en: 'Orange Money', fr: 'Orange Money' },
  other: { en: 'Other mobile money', fr: 'Autre mobile money' },
};

export const REASON_LABELS: Record<ReportReason, Text> = {
  child_safety: { en: 'A child’s safety', fr: 'La sécurité d’un enfant' },
  conduct: { en: 'Behaviour of the teacher', fr: 'Le comportement de l’enseignant' },
  content: { en: 'What is being taught', fr: 'Le contenu enseigné' },
  fraud: { en: 'Fraud or false identity', fr: 'Fraude ou fausse identité' },
  payment_problem: { en: 'Payment or refund', fr: 'Paiement ou remboursement' },
  other: { en: 'Something else', fr: 'Autre chose' },
};

export const STATUS_LABELS: Record<string, Text> = {
  pending: { en: 'Under review', fr: 'En cours d’examen' },
  approved: { en: 'Approved', fr: 'Approuvé' },
  rejected: { en: 'Not accepted', fr: 'Non retenu' },
  suspended: { en: 'Suspended', fr: 'Suspendu' },
  draft: { en: 'Draft', fr: 'Brouillon' },
  published: { en: 'Published', fr: 'Publié' },
  archived: { en: 'Closed to new learners', fr: 'Fermé aux nouvelles inscriptions' },
  awaiting_payment: { en: 'Awaiting payment', fr: 'En attente de paiement' },
  awaiting_submission: { en: 'To pay', fr: 'À payer' },
  submitted: { en: 'Payment being checked', fr: 'Paiement en cours de vérification' },
  confirmed: { en: 'Confirmed', fr: 'Confirmé' },
  refunded: { en: 'Refunded', fr: 'Remboursé' },
  payment_rejected: { en: 'Payment not found', fr: 'Paiement introuvable' },
  cancelled: { en: 'Cancelled', fr: 'Annulé' },
};

const ERRORS: Record<TeachingErrorCode, Text> = {
  sign_in_required: { en: 'Please sign in to continue.', fr: 'Connectez-vous pour continuer.' },
  forbidden: { en: 'You are not allowed to do that.', fr: 'Vous n’avez pas le droit de faire cela.' },
  not_found: { en: 'This no longer exists.', fr: 'Cet élément n’existe plus.' },
  invalid_input: { en: 'Please check this field', fr: 'Vérifiez ce champ' },
  not_approved_scholar: { en: 'Only approved scholars can do this.', fr: 'Réservé aux enseignants approuvés.' },
  application_exists: { en: 'You have already applied.', fr: 'Vous avez déjà postulé.' },
  adult_required: { en: 'You must be 18 or older.', fr: 'Vous devez avoir 18 ans ou plus.' },
  guardian_consent_required: {
    en: 'A parent or guardian must give consent.',
    fr: 'L’accord d’un parent ou tuteur est nécessaire.',
  },
  child_not_allowed: { en: 'This course is for adults only.', fr: 'Ce cours est réservé aux adultes.' },
  already_enrolled: { en: 'This learner is already enrolled.', fr: 'Cet apprenant est déjà inscrit.' },
  course_full: { en: 'This course is full.', fr: 'Ce cours est complet.' },
  course_unavailable: { en: 'This course is not available.', fr: 'Ce cours n’est pas disponible.' },
  own_course: { en: 'This is your own course.', fr: 'C’est votre propre cours.' },
  payments_not_open: {
    en: 'Paid enrolment is not open yet.',
    fr: 'Les inscriptions payantes ne sont pas encore ouvertes.',
  },
  invalid_state: {
    en: 'This has changed or is locked. Reload the page.',
    fr: 'Cet élément a changé ou est verrouillé. Rechargez la page.',
  },
  amount_mismatch: { en: 'The amount received does not match.', fr: 'Le montant reçu ne correspond pas.' },
  duplicate_reference: { en: 'This receipt number was already used.', fr: 'Ce numéro de reçu a déjà été utilisé.' },
  self_review: { en: 'Another admin must handle this one.', fr: 'Un autre administrateur doit traiter ce dossier.' },
  no_upcoming_session: {
    en: 'Add at least one future session first.',
    fr: 'Ajoutez d’abord au moins une séance à venir.',
  },
  exceeds_balance: { en: 'That is more than what is owed.', fr: 'Ce montant dépasse le solde dû.' },
  already_reported: { en: 'You already reported this.', fr: 'Vous avez déjà fait un signalement.' },
  limit_reached: { en: 'Limit reached.', fr: 'Limite atteinte.' },
  slot_overlap: { en: 'You already have a session at that time.', fr: 'Vous avez déjà une séance à ce moment-là.' },
  calls_not_configured: { en: 'Calls are not set up yet.', fr: 'Les appels ne sont pas encore configurés.' },
  calls_unavailable: {
    en: 'The call service is not responding. Try again in a moment.',
    fr: 'Le service d’appel ne répond pas. Réessayez dans un instant.',
  },
  call_not_open: { en: 'This call is not open at the moment.', fr: 'Cet appel n’est pas ouvert pour le moment.' },
  call_waiting_for_teacher: { en: 'The teacher has not arrived yet.', fr: 'L’enseignant n’est pas encore arrivé.' },
  call_ended: { en: 'The teacher has ended this call.', fr: 'L’enseignant a terminé cet appel.' },
  call_removed: { en: 'You no longer have access to this call.', fr: 'Vous n’avez plus accès à cet appel.' },
};

export function useText() {
  const { language } = useLanguage();
  return useCallback((text: Text) => (language === 'fr' ? text.fr : text.en), [language]);
}

export function useFormat() {
  const { language } = useLanguage();
  const locale = language === 'fr' ? 'fr-FR' : 'en-GB';
  return {
    money: (amount: number) => `${new Intl.NumberFormat(locale).format(amount)} FCFA`,
    percent: (bps: number) => `${new Intl.NumberFormat(locale).format(bps / 100)} %`,
    date: (ms: number) =>
      new Date(ms).toLocaleString(locale, {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
        timeZoneName: 'short',
      }),
  };
}

export function errorText(error: unknown): Text {
  if (error instanceof ConvexError) {
    const data = error.data as Partial<TeachingErrorData> & { kind?: string };
    if (data?.kind === 'RateLimited') {
      return { en: 'Too many attempts. Try again later.', fr: 'Trop d’essais. Réessayez plus tard.' };
    }
    const known = data?.code ? ERRORS[data.code] : undefined;
    if (known) {
      const field = data.field ? ` (${data.field})` : '';
      return { en: known.en + field, fr: known.fr + field };
    }
  }
  return { en: 'Something went wrong. Please try again.', fr: 'Une erreur est survenue. Réessayez.' };
}
