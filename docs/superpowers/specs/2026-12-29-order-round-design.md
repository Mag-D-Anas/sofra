# Sofra: order round, checkout matching and payment log

Status: built on the `import-v3-source` branch.

## Decisions Anas made after the first draft

These replace anything below that disagrees.

- **Hosting:** his own Cloudflare account, with Google sign-in limited to approved emails.
- **People:** the host keeps a contact list and links each guest, so balances follow a person across orders.
- **Visibility:** guests see everyone's dishes, but not payments or other people's totals.
- **Payments:** guests enter an amount and it counts at once. There is no reference number. The host can add cash and cancel entries.
- **Overpayment:** the host chooses each time to return it or keep it as credit.
- **Reading screenshots:** Claude. Pasting a reply works with any plan. Built-in reading needs a Claude API key.
- **Scope:** last-price estimates, balances across orders and copyable reminders are included.

Differences in the build: a cancelled payment is marked and kept instead of being offset by a second entry, and the interface no longer uses a web framework.

## Why

Collecting a group's food orders, collecting the money and checking it arrived should happen in one place. Today Sofra starts only after a priced bill exists, so orders are still gathered in chat.

The group orders from different places (a restaurant's own app, Talabat, Breadfast), and prices differ between them. The price therefore comes from the checkout that was actually paid.

## The flow

1. **Open.** The host enters a restaurant, an optional deadline and payment details, then shares one link. The app used to order can be set later.
2. **Collect.** Each person joins with a name and adds lines: item, quantity, note, backup choice. They can edit until the round closes. No prices are required.
3. **Close and order.** The host closes the round, or it closes at the deadline. The host sees one combined list with names and notes, can copy it, and orders in any app. The host can reopen the round until prices are approved.
4. **Price.** The host adds the checkout by photo, by pasted result or by typing.
5. **Match.** Sofra suggests which checkout line belongs to which order lines. The host confirms.
6. **Collect money.** On approval everyone sees a final amount and how to pay.
7. **Verify.** The host records what arrived. The round is settled when nobody owes anything.

## Reading the checkout

The three existing ways stay, and all of them end at the same review screen:

| Way | Where the photo goes | Best for |
|---|---|---|
| ChatGPT, by connecting Sofra or pasting its reply | ChatGPT | App screenshots |
| Built-in AI scan, if the host sets an OpenAI key | OpenAI | App screenshots, fewest steps |
| On the phone | Stays on the phone | Simple printed receipts |

- Every way returns the same data: item name, quantity, line price, subtotal, delivery, service, tax, discount and total.
- Several screenshots of one order are allowed. Lines repeated because two screenshots overlap are flagged for the host and never removed silently.
- The existing check stays: items plus fees minus discount must equal the printed total, and the host must tick that they checked it.

## Matching rules

- Compare names after normalising Arabic and Latin spelling, digits and spacing. Use names the host confirmed before for the same restaurant.
- A suggestion is only a suggestion. Nothing is final until the host approves the whole match.
- Same quantity ordered and charged: suggest a direct match.
- Fewer charged than ordered: ask who did not receive theirs.
- More charged than ordered: ask who takes the extra.
- One ordered item on several differently priced lines: ask who had which.
- A checkout line nobody ordered: assign it to people or mark it shared.
- An ordered line missing from the checkout: mark it unavailable, or match the person's backup choice.
- Approval is blocked until every checkout line is assigned and the total agrees.
- Fees and discount use the existing split: fees equally or by food cost, discount by food cost, exact to the piastre.

## Payment log

- Each entry has a person, amount, method (cash, InstaPay or other), optional reference, time and who added it.
- A guest can report a payment with an amount and optional reference. It counts only after the host confirms it.
- The host can record any amount, including part payments, overpayments and cash received before prices are final.
- Entries are never edited or erased. A mistake is cancelled by a second entry that points to the first.
- What someone owes is their share minus their confirmed entries. A negative result shows as money to return.
- The host can correct a price after payments exist. Shares are recalculated and payments stay as they are. Everyone affected sees the change.
- A reference already used in the host's rounds shows a warning. It does not block.
- A round with payments can be archived, not permanently deleted.

## Fixes included because this work touches them

- Each person's order is saved separately, so many people ordering at once do not cause errors.
- The host can make a personal link for anyone, including people who joined by the group link and lost access.
- Personal links are replaced one at a time. Replacing one does not break the others.
- Open phones ask only whether something changed, and less often once ordering has closed.

## Goals, non-goals, anti-goals

- **Goals:** one link from order to settled; correct for any ordering app; a payment record that can be trusted later.
- **Not in this version:** last-price estimates, balances across rounds, automatic reminders, screenshots as payment proof, live prices from delivery apps.
- **Failure would be:** charging someone from a guessed price or an unconfirmed match, losing a payment record, or making guests sign in.

## Constraints

- Arabic and English, phone first, right to left supported.
- Guests need no account. The host signs in with ChatGPT, so the app stays on ChatGPT Sites. Hosting it elsewhere needs a real login first.
- Money stays in whole piastres.
- Existing bills keep opening and can still be paid. Scanning a receipt without an order round still works.
- Guests see only their own order, share and payments.

## Approaches

Prices:

- **Checkout price only.** Always right, but no cost shown while ordering.
- **Saved menu per restaurant and app.** Cost shown upfront, but several menus to maintain and they go stale.
- **Checkout price, with "last price paid" estimates later. Proposed, and taken as agreed when Anas asked for this design.** This version builds the checkout part.

Storage (my call):

- **Keep everything in the one saved record per bill.** Least change, but simultaneous orders collide and payment history can be overwritten.
- **Separate order lines and payments from the bill. Chosen.** Needs a database migration, and removes both problems.

## My calls, to check while reading

1. The round closes by itself at the deadline, and the host can reopen it.
2. Guests see only their own order, not everyone's.
3. A reused payment reference warns and does not block.
4. Rounds with payments are archived, not deleted.
5. ChatGPT is offered first for app screenshots.

## Left to the builder

Table layout, exact name-matching method, refresh timing and screen details, within the rules above.

## Done when

- Twenty people adding items at the same moment all succeed.
- An order with a missing item, an extra item and one item at two prices can be matched, and the shares add up to the checkout total exactly.
- Part, over and cash payments can be recorded, and a cancelled entry stays visible.
- A price corrected after payments changes the balances and leaves the payments untouched.
- A guest who changes phone gets back in with a new personal link.
- The existing 22 tests still pass, except where one checks a rule this design replaces.
