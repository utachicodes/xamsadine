# Scholar teaching portal (first version)

Scholars spend their days teaching and have little time left to earn a living
for their families. This lets them teach live courses online for a fee.

## What it does

| Who | Where | What |
|-----|-------|------|
| Visitor | `/live-courses` | Browses courses and scholar profiles. |
| Learner or parent | course page, `/my-courses` | Enrols, pays by mobile money, declares the receipt number, joins once confirmed. |
| Anyone signed in | `/consultations` | Books a private one-to-one slot, with an optional note only the scholar can read in the app. |
| Participants | `/call/:sessionId` | The call itself. |
| Scholar | `/teach` | Applies; once approved opens consultation slots, creates courses and sessions, publishes, runs calls, sees learners and earnings. |
| Admin | `/admin/teaching` | Vets scholars, sets the fee and receiving accounts, confirms, rejects and refunds payments, records payouts, suspends, handles reports. |

Code: `convex/teaching/` (server), `src/pages/teaching/`,
`src/pages/admin/ManageTeaching.tsx`. Tests: `src/test/teaching*.test.ts`.

## Rules the server enforces

- Only an approved scholar can create or publish a course, and only their own.
- Publishing and enrolling need at least one future session.
- Sessions take place in the app (see Calls). There are no external links.
- A teacher cannot have two sessions at the same time, of either kind.
- Price and platform fee are copied onto each enrolment. Later changes do not
  alter it. The fee defaults to 0 and is capped at 30 %.
- An unpaid enrolment holds a seat for 48 hours.
- Payouts cannot exceed what the scholar is owed.
- Admins cannot approve their own application, settle their own purchase or
  course, or pay themselves.
- Vetting, payments, payouts, settings and suspensions are written to
  `teachingAudit`, which no function edits or deletes.

## Calls

`convex/teaching/calls.ts` decides who may enter; `livekit.ts` talks to the media
server; `src/components/call/` is the screen.

- `calls.join` checks the caller, then signs a token for **one** room that is
  valid for two minutes. Room names are random and never shown.
- Only the teacher, or an account with a **confirmed** place, gets one: the
  teacher from 30 minutes before, learners from 10 minutes before, both until 30
  minutes after the planned end. Admins cannot listen in.
- Learners wait until the teacher has opened the call.
- One place is one connection. A second device replaces the first, so a place
  cannot be shared.
- Media is encrypted in the browser with a key per session. The media server
  only relays it. The key is stored in our database (`callRooms`), so this
  protects against the media provider, not against someone with full access to
  our backend.
- In a class only the teacher can use a camera or share a screen. In a
  consultation both sides can use a camera; everything works with audio alone.
- The teacher can mute, remove (for the rest of the session) and end.
- Refund, cancellation, suspension and removal disconnect people from a running
  call. `calls.enforce` repeats for 11 minutes, because a disconnected browser
  can hold a refreshed token for ten.
- Nothing is recorded, and there is no chat or file transfer in calls.

## Consultations

A slot is a one-place `courses` row of kind `consultation` with one session, so
booking, payment, refund and payout are the same code as for courses.

- Paid slots close 12 hours ahead, because a person checks each payment. Free
  slots close 15 minutes ahead.
- An unpaid booking holds the slot for two hours.
- When a scholar withdraws a slot, free and unpaid bookings end. Paid ones stay
  and are flagged to admins as a refund to make.
- Adults only.

## Payments

`convex/teaching/payments/provider.ts` is the provider boundary. An enrolment is
marked paid only by `settlePayment`. No client-callable function accepts a
payment status.

The first provider is manual. The learner sends money to an account the admin
configured and types the transaction number. That queues the payment; it
confirms nothing. An admin checks the money arrived, types the amount received,
and confirms. A transaction number can settle only once. Until an account is
configured, paid enrolment is closed. Refunds and payouts are sent by hand
outside the app and then recorded.

### Adding a gateway later

A NabooPay integration (Wave and Orange Money, for subscriptions) was removed in
commit `6e78f57`. Nothing of it is reused here. A gateway provider must:

- call `settlePayment` only from an `internalMutation` behind a webhook;
- verify the signature over the **raw** request body (the removed code signed a
  re-serialised copy);
- reject a webhook without a fresh timestamp (the removed code only warned);
- be idempotent per order, and check the amount and currency;
- add its id to the `coursePayments.provider` union.

`settlePayment` takes the admin who decided. A webhook path will need that
argument to become optional or to carry a system actor.

## Safety

- Applicants and self-enrolling learners declare they are 18 or older.
- A child is enrolled only by a guardian who consents, only on a course whose
  scholar opened it to children. We store first name and birth year, nothing
  else. The scholar sees first name and approximate age.
- There is no private messaging.
- Any signed-in user can report a course or scholar. Admins can suspend either.
- Teaching pages carry `ph-no-capture` so analytics does not record them.

## Needs the founder's decision

Do not open paid enrolment before the first four are settled.

1. **Who vets scholars, and against what.** Today any admin can approve, with a
   required note. Suggested: a small council of respected teachers, two
   references actually contacted, identity seen, and a written rule for
   removal. Decide whether qualification documents must be uploaded.
2. **Law on holding money.** In this design learners pay the platform, which
   later pays scholars. Ask counsel whether that needs authorisation or a
   licensed partner under BCEAO
   [Instruction 001-01-2024](https://www.bceao.int/fr/reglementations/instruction-ndeg001-01-2024-du-23-janvier-2024-relative-aux-services-de-paiement)
   on payment services, and what tax applies to the fee and to scholars' income.
3. **Personal data and children.** Senegal's law 2008-12 and the Commission des
   Données Personnelles (CDP): declaration, retention and deletion periods,
   parental consent. Privacy policy, terms and the pricing page need new text.
4. **Refunds and cancellations.** What happens when a scholar cancels sessions,
   stops teaching or is suspended, or a learner changes their mind.
5. **Payment provider.** Stay manual for a pilot, or integrate a gateway or a
   mobile money merchant API directly. Which receiving accounts, and whose name.
6. **Platform fee.** It is 0 until changed.
7. **Payout rhythm** (weekly, per course, after the last session?). Paying after
   teaching protects learners.
8. **Children at launch.** Whether to allow them at all, how age is checked, and
   whether a second adult or recording rule is required.
9. **Media server**: LiveKit Cloud or self-hosted (see `DEPLOYMENT.md`), and
   in which country calls are relayed.
10. **Translations.** Wolof and Arabic need a human translator. The French copy
    needs a proofread.

## Known limits

- Age is self-declared and accounts have no email verification.
- No app can stop a participant from recording their own screen.
- If the teacher's connection drops, learners stay in the call together until
  the teacher returns, ends it or the time is up.
- A consultation cannot be moved to another time; withdraw it and open a new one.
- Notifications need the person to have enabled push. There is no email.
- No photos, documents, recordings, ratings or certificates.
- Admin lists show the latest 100 to 200 rows; the catalogue the latest 100
  published courses.

## Launch checklist

1. Deploy the Convex backend (new tables only, nothing existing changes) and set
   the three `LIVEKIT_*` variables. Test one real call between two mobile networks.
2. In `/admin/teaching`, set the fee and the receiving accounts.
3. Make sure at least two people have admin accounts, so that one can handle the
   other's applications and purchases.
4. Re-copy `convex/_generated/` into `xamsadine-mobile` in a separate PR.
5. Run one real payment of a small amount end to end, including a refund.
