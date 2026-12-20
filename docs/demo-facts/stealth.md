<!-- Fact sheet for the stealth mini demo. Written by Codex (read-only) from the public repo at github.com/Anish25012, then checked by Claude on 2026-12-20: every UI string, status, number and file name the demo will show was compared with the cited source lines. Line numbers refer to the repo as of that date. -->

# Stealth — portfolio mini-demo fact sheet

## 1. What the demo should show

Use the UK erasure workflow, with Autopilot switched off so the viewer sees the approval step. New profiles normally start with Autopilot enabled. Keep the existing demo label visible throughout. (src/stealth/setup.py:37-41, src/stealth_app/templates/base.html:57-61)

1. **Prepare the letter.** Show Example Data Ltd under "Waiting for your OK". Expand "Read the letter". Stealth generates an email from the person's profile, broker contact, jurisdiction and unique case reference. (src/stealth_app/templates/approve.html:7-36, src/stealth/cases/engine.py:72-93)

2. **Reveal the request.** The UK template invokes the UK GDPR and Data Protection Act 2018. It requests erasure under Article 17, objects to processing under Article 21, requests recipient notification under Article 19, permits minimal suppression records and states a reply deadline under Articles 12(3) and 12A. (src/stealth/templates/uk/erasure.j2:5-34)

3. **Approve and send.** Click "Approve and send". The request becomes queued, then sends from the connected email account. Show "Sending soon" followed by "Letter sent" and the calculated "Reply due by" date. (src/stealth_app/dashboard.py:597-624, src/stealth_app/views.py:49-52, src/stealth_app/templates/case.html:19-26)

4. **Show the delivery method.** Google sign-in uses the Gmail API, specifically `POST messages/send`. App-password accounts use SMTP with a blind copy to the sender. (src/stealth/mail/factory.py:15-36, src/stealth/mail/gmail_api.py:131-140, src/stealth/mail/smtp_imap.py:76-77,105-115, src/stealth/cases/engine.py:174-182)

5. **Receive a reply.** Advance the date and click "Run cycle now". Show "Checking your mailbox for replies...". Gmail reads messages without moving, deleting or labelling them. IMAP uses read-only access and `BODY.PEEK`, preserving unread flags. Both include spam. (src/stealth_app/templates/overview.html:64-70, src/stealth_app/dashboard.py:569-586, src/stealth/mail/gmail_api.py:143-156, src/stealth/mail/smtp_imap.py:1-5,157-202)

6. **Classify the reply.** Stealth matches email threading or the case reference, strips quoted correspondence and scores phrases locally. A clear, proven deletion confirmation automatically changes the case to "Removed". An uncertain reply becomes "Reply to read", with "What did they say?" and "Save answer" for manual review. (src/stealth/inbox/processor.py:127-138,288-306, src/stealth/inbox/classifier.py:1-10, src/stealth_app/templates/case.html:60-93, src/stealth_app/views.py:53-56)

7. **Show the result.** Display "Example Data Ltd replied: they've deleted your data. Stealth recorded it." Then open "History" and show "Reply received" and "Stealth's reading: They've deleted your data". (src/stealth_app/dashboard.py:748-751, src/stealth_app/views.py:437-442,475-477, src/stealth/inbox/classifier.py:37-38, src/stealth_app/templates/case.html:113-132)

**Alternative ending — no reply.** Once the deadline has passed, an email case shows "Deadline passed" when automatic complaints are disabled. The user can choose "Send formal complaint". Autopilot or automatic complaints can send it during a cycle. An unresolved unread reply instead becomes "Needs you". An unanswered formal complaint eventually reaches "Ready for the ICO". (src/stealth_app/views.py:116-147, src/stealth_app/templates/case.html:143-166, src/stealth/cycle.py:44-80,114-147, src/stealth/autopilot.py:79-81)

## 2. Exact strings worth showing

**Demo badge:** "Demo: made-up data, nothing is sent" (src/stealth_app/templates/base.html:58)

**Letter excerpts**

- "Subject: Erasure request and objection under UK GDPR [Ref {{ ref }}]" (src/stealth/templates/uk/erasure.j2:1)
- "To the Data Protection Officer," (src/stealth/templates/uk/erasure.j2:3)
- "1. Erasure (Article 17). Please erase all personal data you hold about me." (src/stealth/templates/uk/erasure.j2:22)
- "Please reply to this email address, quoting reference {{ ref }}." (src/stealth/templates/uk/erasure.j2:34)

**All reply classification labels** (src/stealth/inbox/classifier.py:37-52)

| | |
|---|---|
| "They've deleted your data" | "They hold nothing about you" |
| "They want proof of identity" | "They want more details" |
| "They're taking extra time" | "They want you to use their web form" |
| "They want you to click a link to confirm" | "They've refused" |
| "They can only find people by a device ID" | "They say another company controls your data" |
| "They asked how you know them" | "Just confirming they got it" |
| "An automatic reply" | "Not sure" |

**All standard desktop status badges** (src/stealth_app/views.py:48-65)

| | |
|---|---|
| "Waiting for your OK" | "Sending soon" |
| "Web form to fill in" | "Letter sent" |
| "Reply to read" | "They asked for ID" |
| "They took extra time" | "Removed" |
| "Held nothing" | "Refused" |
| "Email didn't arrive" | "Complaint sent" |
| "Ready for the ICO" | "Reported to the ICO" |
| "Needs you" | "Skipped" |

Additional conditional badges are "Deadline passed", "Autopilot sends soon" and "Complaint going out". (src/stealth_app/views.py:120-147)

## 3. Numbers or limits the demo could mention

- **One calendar month** from sending, using London time and clamping to month-end. A UK extension adds two months. (src/stealth/core/jurisdictions.py:55-68, src/stealth/cases/deadlines.py:12-41, src/stealth/cases/engine.py:292-315)
- **ID requests** pause the deadline. Supplying ID restarts the clock. (src/stealth/cases/engine.py:489-499,515-533)
- **Default settings** allow 40 emails daily, 20 seconds between sends, 30 days before ICO readiness, and repeat requests after 60 days for people-search sites or 90 days otherwise. (src/stealth/profiles/models.py:8-15, src/stealth/cases/deadlines.py:44-56)
- **Reference format** is `STL-` followed by eight uppercase hexadecimal characters. (src/stealth/cases/engine.py:54-55)

## 4. Not supported / do not claim

- AI or LLM-powered classification. The classifier uses deterministic phrase rules. (src/stealth/inbox/classifier.py:1-10)
- Independently verified deletion. Stealth records what the broker reports. Sender-domain matching alone cannot trigger automatic removal. (src/stealth/inbox/processor.py:1-8,288-317)
- Automatic ICO submission. The user downloads and submits the complaint themselves. (src/stealth_app/templates/case.html:160-166)
- Real outbound delivery in demo mode. Its mail servers are local and addresses use `.test`. (src/stealth_app/workspace.py:148-165)

## 5. Suggested made-up sample data

| Field | Fictional value | Format source |
|---|---|---|
| Broker | Example Data Ltd | (src/stealth/demo.py:34-51) |
| Contact | `privacy@example-data.test` | (src/stealth/demo.py:37-45) |
| "Name:" | Demo Person | (src/stealth/templates/uk/erasure.j2:12) |
| "Email:" | `person@example-mail.test` | (src/stealth/templates/uk/erasure.j2:13) |
| Reference | `STL-7A3F92BC` | (src/stealth/cases/engine.py:54-55) |
| "Last letter sent" | 3 March 2027 | (src/stealth/templates/render.py:34-36) |
| "Reply due by" | 3 April 2027 | (src/stealth/cases/deadlines.py:12-31) |
| Broker reply | "Your data has been erased." | (src/stealth/demo.py:304-316) |
| Final status | "Removed" | (src/stealth_app/views.py:56) |
## Note added by Claude
"Example Data Ltd" is the made-up broker name Anish chose for the portfolio demo; it does not appear in the repo. The repo's own demo uses made-up brokers on `.test` domains (src/stealth/demo.py:34-51), so `privacy@example-data.test` follows the real format.
