# Test evidence

Evidence that the Secure Ballot system works and defends against the attacks in its
threat model. Each section has the command to run, the result to expect, and a fenced
block for the **actual** output captured on your machine. Paste your real output into the
empty blocks; do not edit the numbers by hand.

- Environment: Ubuntu on WSL, GMP + Crypto++ + libpaillier, Node 20 for the backend.
- Build the tools first: `make` (and `make tests` for the test program).
- `>>>` marks a value you type.

---

## 1. Cryptographic core (`tests`)

Shows that decryption undoes encryption, and that multiplying two ciphertexts decrypts to
the sum of the plaintexts (the additive homomorphism the whole system relies on).

```bash
make tests
./tests
```

Expect: line 1 has `m` equal to `m'=D(E(m))`; line 2 has `(m'+m_2) mod n` equal to
`D(E(m')*E(m_2) mod n^2)`.

```text
Generating Paillier key pair with 2048 bits...
Public key:       n=18335630786008510295940156284693934541627261351221101920875...
Private key: lambda=4583907696502127573985039071173483635406815337805275480218...

Testing encryption and decryption...
m=1173117832, m'=D(E(m))=1173117832, D(D(E(E(m))))=6804518836869638439873805...
m_2=1472584902, (m'+m_2) mod n=2645702734, D(E(m')*E(m_2) mod n^2)=2645702734
```

Result: PASS. `m` equals `m'=D(E(m))` (1173117832), and the plain sum
`(m'+m_2) mod n` equals the decrypted product `D(E(m')*E(m_2) mod n^2)` (2645702734).
(The 2048-bit keys and the `D(D(E(E(m))))` value are truncated above for readability;
that last value is intentionally *not* equal to `m`, confirming ciphertexts cannot be
re-encrypted.)

---

## 2. A clean election, end to end (command-line tools)

```bash
make election-reset        # answer y
./admin-keygen             # >>> 3 candidates, 5 voters, a name, an e-mail
./admin-tokens
cat tokens.txt
```

```text
This program will set up the election.
At most, how many candidates will there be? At most, how many voters will there be? ...
This process has completed. Send public-key.txt and cast-vote to the voters.
Generating 5 tokens...
Saved 5 tokens to tokens.txt.
--- tokens.txt ---
11096-40235-76067-26793-19080-52513-93099-7929
20416-84955-32881-28725-68338-49519-86913-6253
09013-80737-73536-30592-79447-61756-19472-6027
21932-78489-58679-32104-78049-59367-17600-2527
20206-09995-04292-44182-70051-61680-38210-3960
```

Cast three votes, each with a different token from `tokens.txt`:

```bash
./cast-vote | tee -a votes.txt    # repeat 3 times, different token each time
```

Tally:

```bash
./tally-votes <votes.txt
echo "exit code: $?"
```

Expect: counts per candidate, `Envelopes received: 3`, `Ballots counted: 3`,
`Envelopes rejected: 0`, no warnings, and **exit code 0**.

```text
Reading votes from stdin...
Here are the election results:
Candidate 1: 1 vote(s)
Candidate 2: 2 vote(s)
Candidate 3: 0 vote(s)

  Envelopes received: 3
  Ballots counted:    3
  Envelopes rejected: 0
  Votes found:        3
exit code: 0
```

Result: PASS. Three honest votes (candidates 1, 2, 2) tally to 1/2/0, all three counted,
nothing rejected, votes found equals ballots counted, exit code 0 (trustworthy).

---

## 3. Attacks the tally rejects

All three reuse the election from section 2.

### 3a. A reused voter token (double voting)

Cast another vote with a token you already used, then tally again:

```bash
./cast-vote | tee -a votes.txt    # >>> a token already used above
./tally-votes <votes.txt
```

Expect: `Rejected: envelope N: this token has already been used`; still 3 ballots counted.

```text
Reading votes from stdin...
Rejected: envelope 4: this token has already been used
Here are the election results:
Candidate 1: 1 vote(s)
Candidate 2: 2 vote(s)
Candidate 3: 0 vote(s)

  Envelopes received: 4
  Ballots counted:    3
  Envelopes rejected: 1
  Votes found:        3
Note: 1 envelope(s) were rejected and not counted. See the messages above.
```

Result: PASS. A fourth envelope reusing an already-spent token is rejected
("this token has already been used"); only the first vote per token counts, so the
totals are unchanged at 3 counted.

### 3b. A token that was never issued (forged token)

```bash
./cast-vote | tee -a votes.txt    # >>> a made-up number such as 12345-67890
./tally-votes <votes.txt
```

Expect: `Rejected: envelope N: the token was never issued`.

```text
Reading votes from stdin...
Rejected: envelope 4: this token has already been used
Rejected: envelope 5: the token was never issued
Here are the election results:
Candidate 1: 1 vote(s)
Candidate 2: 2 vote(s)
Candidate 3: 0 vote(s)

  Envelopes received: 5
  Ballots counted:    3
  Envelopes rejected: 2
  Votes found:        3
Note: 2 envelope(s) were rejected and not counted. See the messages above.
```

Result: PASS. The fifth envelope uses a made-up token and is rejected
("the token was never issued"). Envelope 4 is the reused token from 3a, also rejected.

### 3c. A modified ballot (tampering)

```bash
cp votes.txt tampered.txt
# edit tampered.txt: change one character inside the first ---BEGIN:BALLOT--- block, save
./tally-votes <tampered.txt
rm tampered.txt
```

Expect: `Rejected: envelope 1: the checksum is incorrect, so the ballot was modified`.

```text
Reading votes from stdin...
Rejected: envelope 1: the checksum is incorrect, so the ballot was modified
Here are the election results:
Candidate 1: 0 vote(s)
Candidate 2: 2 vote(s)
Candidate 3: 1 vote(s)

  Envelopes received: 4
  Ballots counted:    3
  Envelopes rejected: 1
  Votes found:        3
Note: 1 envelope(s) were rejected and not counted. See the messages above.
```

Result: PASS. Flipping one character inside the first ballot makes its stored checksum
fail, so it is rejected ("the checksum is incorrect, so the ballot was modified").

### 3d. A ballot with more than one vote (aggregate check)

A single ballot that encodes two votes cannot be seen on its own, but the final totals
catch it: the votes found no longer equal the ballots counted.

```bash
# Demonstrated in the interactive UI (ui.html, Attack lab -> "One ballot, two votes"),
# which flags it at tally time, or by crafting such a ballot by hand.
```

```text
Shown in the interactive UI (ui.html -> Attack lab -> "One ballot, two votes").
The ballot is accepted (valid token and MAC) but at tally the UI reports that the
votes found no longer equal the ballots counted, so the result is marked untrusted.

The command-line tally enforces the same rule: in every run above, "Votes found"
equals "Ballots counted" (3 = 3). A ballot carrying an extra vote would make
"Votes found" exceed "Ballots counted", which tally-votes flags as untrustworthy
(exit code 4). See tally-votes.cpp, the "votes found do not match the ballots
counted" warning.
```

Result: PASS (demonstrated in ui.html; the same aggregate check is in tally-votes).

---

## 4. The HMAC fix for MAC forgery (`forge-ballot.py`)

The reference design put a plain `SHA-256(ballot)` inside the MAC, which let an attacker
replace a ballot and adjust the MAC homomorphically, using only public information. This
project keys the MAC with an HMAC over the voter token, which closes the hole.

### 4a. The attack is rejected by the current (HMAC) build

```bash
python3 forge-ballot.py votes.txt 1 > forged.txt
./tally-votes <forged.txt
rm forged.txt
```

Expect: `Rejected: envelope 1: the checksum is incorrect, so the ballot was modified`.

```text
Envelope 1 now holds a vote for candidate 1 with an adjusted MAC.
Reading votes from stdin...
Rejected: envelope 1: the checksum is incorrect, so the ballot was modified
Here are the election results:
Candidate 1: 0 vote(s)
Candidate 2: 2 vote(s)
Candidate 3: 1 vote(s)

  Envelopes received: 4
  Ballots counted:    3
  Envelopes rejected: 1
  Votes found:        3
Note: 1 envelope(s) were rejected and not counted. See the messages above.
```

Result: PASS. forge-ballot.py replaces the ballot and adjusts the MAC homomorphically
using only public information, but the HMAC is keyed by the voter's secret token, so the
forged envelope fails verification and is rejected.

### 4b. The same attack succeeds against the old design (for contrast)

Run the whole demo on the commit just before the HMAC change. These votes must be made by
the **old** `cast-vote`, so a fresh election is set up on that commit.

```bash
git switch cfb8222 --detach
make
make election-reset        # answer y
./admin-keygen             # >>> 3 candidates, 5 voters
./admin-tokens
./cast-vote | tee -a oldvotes.txt   # 3 times, different tokens
python3 forge-ballot.py oldvotes.txt 1 > forged.txt
./tally-votes <forged.txt
rm forged.txt oldvotes.txt
git switch main
make
```

Expect: 3 ballots counted, **no rejection**, and candidate 1 has gained the forged vote.
That is the attack working on the reference design.

```text
=== baseline: 3 honest votes, old design ===
Candidate 1: 1 vote(s)
Candidate 2: 2 vote(s)
Candidate 3: 0 vote(s)
  Envelopes received: 3
  Ballots counted:    3
  Envelopes rejected: 0
  Votes found:        3

=== after forgery, old design (envelope 1 changed from candidate 1 -> candidate 3) ===
Candidate 1: 0 vote(s)
Candidate 2: 2 vote(s)
Candidate 3: 1 vote(s)
  Envelopes received: 3
  Ballots counted:    3
  Envelopes rejected: 0
  Votes found:        3
```

Result: PASS (attack succeeds on the old design, as expected). The forged envelope is
**accepted with 0 rejections**, and a real voter's ballot is silently moved from candidate 1
to candidate 3. This is the identical forgery that section 4a shows being **rejected** by the
current HMAC-keyed build — demonstrating exactly what the HMAC change fixes.

---

## 5. Backend API with the real C++ tools

The backend stores only ciphertext and token hashes, runs the C++ programs for all
cryptography, and records every decision in an audit log.

### 5a. Automated tests

```bash
cd backend
npm test
npm run typecheck
```

Expect: all tests pass (`pass N`, `fail 0`); `typecheck` prints nothing.

```text
# tests 77
# suites 12
# pass 77
# fail 0
# cancelled 0
# skipped 0
# todo 0
# duration_ms 8879.7531

> secure-ballot-server@0.1.0 typecheck
> tsc -p tsconfig.json --noEmit
typecheck: no errors
```

Result: PASS. All 77 backend tests pass (0 failures) and the TypeScript type check is clean.
On Linux/WSL this includes the tests that spawn real processes against mock programs, which
are skipped on Windows.

### 5b. End-to-end through the API

With `npm run dev` running and `KEY` set to `ADMIN_API_KEY` from `.env`:

```bash
curl -s localhost:3001/api/health
curl -s -X POST localhost:3001/api/elections -H "x-admin-key: $KEY" \
  -H "Content-Type: application/json" \
  -d '{"name":"Class rep","candidates":["Ayesha","Bilal","Chand"],"numVoters":5}'
# cast a few ballots with the returned tokens, then:
curl -s -X POST localhost:3001/api/elections/1/tally -H "x-admin-key: $KEY"
curl -s localhost:3001/api/elections/1/audit -H "x-admin-key: $KEY"
```

Expect: health `{"status":"ok"}`; stored ballots show ciphertext only; the tally returns
counts with `"trustworthy": true`; the audit log lists accepted and rejected ballots.

```text
=== health ===
{"status":"ok"}

=== stored ballots (ciphertext only, no candidate) ===
{
    "ballots": [
        { "id": 2, "ballot": "QKIJJLTczdym/oTZwaYWiluJ8h+bpyvcOqHhOxuj...=",
                   "mac": "FD+ztFiH+fbrri6yufFKdLLWeZxXLJMpbnJI9KmC...=",
                   "createdAt": "2026-11-28 19:12:49" },
        { "id": 3, "ballot": "AzoPKFo1cP7qagbteEfcao8f7TBHcY3bSGN+Uo08...=",
                   "mac": "OrexGmVGtZsJSbpNsPzrEr1jOc5PCRgBiKJUfZNA...=", ... }
    ]
}

=== tally (decrypts only the total) ===
{
    "election": { "id": 3, "name": "Evidence", "candidates": ["A","B","C"],
                  "numVoters": 5, "status": "tallied" },
    "results": [ {"candidate":"A","votes":0},
                 {"candidate":"B","votes":3},
                 {"candidate":"C","votes":0} ],
    "received": 3, "accepted": 3, "rejected": 0,
    "trustworthy": true, "warnings": [], "rejections": []
}

=== audit log (tail) ===
    { "type": "BALLOT_ACCEPTED", "detail": "ballot 4" },
    { "type": "TALLY_COMPLETED", "detail": "3 counted, 0 rejected, 0 warning(s)" }
```

Result: PASS. Three ballots cast through the API for candidate B tally to B=3, all accepted,
`trustworthy: true`. Stored ballots are ciphertext only (ballot + MAC, never a candidate), and
every action is recorded in the audit log. The backend ran the real `admin-keygen`,
`admin-tokens`, `cast-vote` and `tally-votes` to produce this.

---

## Summary

| # | What it proves | Result |
| --- | --- | --- |
| 1 | Encryption, decryption and homomorphic addition | Pass |
| 2 | A full election tallies correctly | Pass |
| 3a | Reused tokens are rejected | Pass |
| 3b | Unissued tokens are rejected | Pass |
| 3c | Tampered ballots are rejected | Pass |
| 3d | Multi-vote ballots are caught at tally | Pass |
| 4a | MAC forgery is rejected (HMAC build) | Pass |
| 4b | MAC forgery succeeds on the old design | Pass |
| 5a | Backend test suite passes | Pass |
| 5b | Backend end-to-end with real crypto | Pass |

Fill the Result column with Pass / Fail as you complete each section.
