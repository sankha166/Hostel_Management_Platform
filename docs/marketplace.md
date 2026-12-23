# Marketplace operating plan

[Project overview](../README.md) · [Technical blueprint](architecture.md)

**Pilot hypothesis** · Students will book remotely when they can compare the total cost, confirm actual availability and understand exactly which claims were verified. Owners will keep inventory accurate if the same system handles move-ins, monthly dues and checkout.

## Start with one campus area

Select a cluster with enough student demand, willing owners and fully digital verification coverage. A Kolkata campus area is one candidate. Validate demand with search and wishlist activity before committing marketing spend. Focus on student hostels with straightforward operator authority. Delay categories that require unsupported checks.

```mermaid
flowchart TD
    Recruit[Invite nearby owners] --> Verify[Complete remote verification]
    Verify --> Supply[Publish priced beds]
    Supply --> Compare[Students compare total costs]
    Compare --> Reserve[Reserve and accept terms]
    Reserve --> Move[Confirm move-in]
    Move --> Rent[Manage rent and service issues]
    Rent --> Exit[Checkout and settle deposit]
    Exit --> Review[Collect verified-stay feedback]
    Review --> Compare
    Exit --> Supply
```

## Product and operating responsibilities

| Stage | Student experience | Owner experience | Platform responsibility |
| --- | --- | --- | --- |
| Registration | See what each badge means | Authorize retrieval, submit missing evidence and track progress | Resolve rules, validate sources, explain failures, renew checks and suspend expired claims |
| Discovery | Compare distance, sharing, meals, amenities, rules, accessibility and price | Publish room types, photos, bed counts, restrictions and charges | Rank eligible listings by fit, price and freshness. Label paid placements separately |
| Booking | See dates, amount due now, recurring charges, refund terms and agreement | Choose instant or request-based booking and maintain availability | Lock inventory, version quotes, record acceptance and prevent duplicate charges |
| Move-in | Confirm possession digitally or report a discrepancy | Confirm arrival and handover condition | Match both confirmations, issue receipts and release eligible payout instructions |
| Residence | Track dues, messages, meals and complaints | Manage tenants, repairs and receipts | Deliver reminders, track response times and preserve complaint history |
| Departure | Inspect deductions, track refunds and review the stay | Record checkout and document deductions | Release inventory, reconcile amounts and limit reviews to completed stays |

**Trust labels** should describe dated checks such as “Operator identity checked” and “Property authorization checked”. Display last inventory update separately. A document check cannot certify room quality. Hide stale availability from instant booking until the owner refreshes it.

**Price example** · A ₹6,000 monthly room with ₹1,500 mandatory meals, ₹5,000 refundable deposit and ₹500 one-time setup costs ₹13,000 at move-in if the first month is due immediately. Recurring monthly cost is ₹7,500. Show metered utilities separately with their calculation method. Sort by required monthly spend and show the cash needed today.

## Revenue and settlement

Start with free discovery and listing. Test one owner-paid fee earned after a confirmed move-in. This aligns the first sale with a result the owner can measure. Later test an optional subscription for multi-property reporting and bulk rent workflows. Keep verification outcomes independent of payment.

Illustrative unit economics for the room above, using hypothetical inputs only.

| Per confirmed move-in | Amount |
| --- | ---: |
| Owner fee at 5% of first month's base rent | ₹300 |
| Allocated verification cost | −₹40 |
| Payment processing cost | −₹90 |
| Support and expected refund costs | −₹50 |
| Contribution before acquisition and fixed costs | **₹120** |

At ₹150 acquisition cost this example loses ₹30 before fixed costs. Measure actual costs on the full amount processed, including any refundable amounts. Allocate failed checks across successful move-ins. Exclude deposits and owner rent from platform fee revenue. Recalculate before scaling.

Use a payment partner that supports the intended marketplace settlement flow. Agree on supported regions, payout timing, fee collection, refunds, taxation and deposit custody before charging. For the pilot, keep deposit handling with the owner if the provider cannot support it. Clearly disclose the recipient and record an acknowledgment. Do not advertise platform deposit protection in that mode.

## Exceptions and accountability

| Trigger | Automated action | Accountable team and resolution |
| --- | --- | --- |
| Unreadable document or missing evidence | Explain the exact field and offer online resubmission | Product monitors repeat failures and improves prompts |
| Issuer outage | Keep the listing private, retry and notify the owner | Engineering restores the integration and replays queued checks |
| Duplicate claim or appeal | Pause affected claims and accept digital counter-evidence | Trust team resolves contested facts remotely and reruns checks. No approval shortcut |
| Stale inventory or owner cancellation | Stop further instant sales and offer replacements | Support tracks rebooking or refund through completion |
| Student cancellation | Show refund calculation from accepted terms before confirmation | Payments team reconciles provider results and exceptions |
| Room materially differs at arrival | Accept evidence, open a case and pause unsettled payout where supported | Support contacts both parties, prioritizes relocation and records the decision |
| Disputed deposit deduction | Present itemized evidence and separate disputed amounts | Support tracks the responsible holder and reports the outcome to both parties |

Routine registration requires no employee action or platform visit. Remote disputes and incident response remain staffed. Give operators a case timeline and redacted evidence by default. Record the reason for every privileged action.

## Launch gates

Suggested pilot criteria are planning targets. Revisit them with actual traffic and costs.

| Phase | Deliverable | Exit condition |
| --- | --- | --- |
| 1 · Policy and baseline | Product and local advisers define eligible categories, evidence sources, retention, agreements, cancellation and settlement rules | Every mandatory check has an approved remote path and a tested failure case |
| 2 · Supply | Engineering runs checks alongside current review before enabling automatic publication | No invalid case publishes in the test suite. Resolve every disagreement before rollout. Recruit 10 eligible properties with current inventory |
| 3 · Demand | Campus outreach, comparison pages and closed booking cohort | Demonstrate concurrent last-bed protection, cancellation, payout reconciliation and refund recovery in sandbox |
| 4 · Live pilot | Gradually enable paid bookings for eligible listings | Review the first 30 move-ins. Require zero double bookings, no unexplained payment differences and positive contribution after acquisition before expansion |

**Weekly scorecard** · Count confirmed move-ins by campus and acquisition channel. Track registration completion as published eligible properties divided by eligible starts. Track full automation as cases resolved without staff divided by submitted cases, including failures in the denominator. Report approval rate separately so blanket rejection cannot look successful.

Instrument `registration_started`, `verification_decided`, `listing_published`, `search_completed`, `property_viewed`, `hold_created`, `payment_confirmed`, `move_in_confirmed`, `complaint_opened` and `refund_completed`. Use pseudonymous IDs, timestamps and reason codes. Never include uploaded evidence. Monitor zero-result searches, median verification time, stale beds, cancellations, refund age and complaints per 100 stays.

**Decisions before live launch** · Select the pilot catchment, supported issuers, payment partner, deposit holder, owner fee, cancellation windows and dispute response commitments. Publish those terms before accepting bookings.
